"""Scores and wins as plain facts for the AI to put into words.

Everything is worked out here, so the AI only has to read numbers, not add them.
"""

from collections import Counter, defaultdict

from sqlalchemy.orm import Session, selectinload

from . import models, schemas
from .context import in_context
from .routers.rules import get_rules

_HAND_NAMES = {
    "triplets": "all triplets", "flush": "all one suit", "sevenPairs": "seven pairs",
    "kong": "four of a kind", "kongWin": "win after a four of a kind", "flower": "flower",
    "singleWait": "single-tile wait",
}
MAX_SESSIONS = 40


_CHINESE_NAMES = {
    "triplets": "对对胡", "flush": "清一色", "sevenPairs": "七对", "kong": "杠", "kongWin": "杠上开花",
    "flower": "花牌", "singleWait": "大吊车",
}


def hand_name(hand: dict, language: schemas.Language = "en") -> str:
    """The name given in the house rules, else the usual one, else as it was typed."""
    usual = _HAND_NAMES if language == "en" else _CHINESE_NAMES
    return (hand.get("translations") or {}).get(language) or usual.get(hand["id"]) or hand.get("name") or hand["id"]


def both_names(hand: schemas.HandRule) -> str:
    return " / ".join(dict.fromkeys(hand_name(hand.model_dump(), lang) for lang in ("en", "zh")))


def _with_current_names(rounds: list[models.Round], rules: schemas.HouseRules) -> dict[int, list[dict]]:
    """{round id: its events}, where each hand is named as in the house rules now."""
    known = {h.id: h.model_dump() for h in rules.hands}
    return {
        r.id: [
            {**e, "hands": [{**h, "name": hand_name(known.get(h["id"], h))} for h in e["hands"]]} for e in r.events or []
        ]
        for r in rounds
    }


def transfers(player_ids: list[int], events: list[dict], shared: bool) -> Counter:
    """{(payer, receiver): points} for one round. Mirrors playRound in the frontend."""
    paid: Counter = Counter()
    out: set[int] = set()
    for e in events:
        win, player, source, points = e["kind"] == "win", e["player"], e["source"], e["points"]
        for pid in player_ids:
            if pid == player:
                continue
            if pid == source:
                paid[pid, player] += points * 2 if win and shared else points
            elif pid not in out and (source == "all" or (win and shared)):
                paid[pid, player] += points
        if win:
            out.add(player)
    return paid


def round_transfers(round_: models.Round, seated: list[int]) -> Counter:
    """Who paid whom, under whichever payment rule gives the recorded scores.

    Scores typed by hand only tell when there was a single winner or a single loser.
    """
    scores = {s.player_id: s.delta for s in round_.scores if s.delta}
    scored = [s.player_id for s in round_.scores]
    for ids in (scored, seated):
        for shared in (False, True):
            paid = transfers(ids, round_.events or [], shared)
            net: Counter = Counter()
            for (payer, receiver), points in paid.items():
                net[payer] -= points
                net[receiver] += points
            if {k: v for k, v in net.items() if v} == scores:
                return paid
    up = [pid for pid, delta in scores.items() if delta > 0]
    down = [pid for pid, delta in scores.items() if delta < 0]
    if len(up) == 1 or len(down) == 1:
        return Counter({(p, r): min(-scores[p], scores[r]) for p in down for r in up})
    return Counter()


def paid_rows(paid: Counter) -> list[dict]:
    return [{"payer": p, "receiver": r, "points": n} for (p, r), n in paid.items() if n]


def _rounds(db: Session):
    return db.query(models.Round).options(selectinload(models.Round.scores)).order_by(models.Round.id)


def _winning_streaks(rounds: list[models.Round], person_of: dict[int, int]) -> dict[int, tuple[int, int]]:
    """{person: (rounds won in a row at the end, longest run)}, each within one session."""
    current: Counter = Counter()
    longest: Counter = Counter()
    session = object()
    for r in sorted(rounds, key=lambda r: (r.session_id or 0, r.id)):
        if r.session_id != session:
            session = r.session_id
            current.clear()
        ahead = {person_of[s.player_id] for s in r.scores if s.delta > 0}
        for person in set(current) - ahead:
            del current[person]
        for person in ahead:
            current[person] += 1
            longest[person] = max(longest[person], current[person])
    return {person: (current[person], run) for person, run in longest.items()}


def _summary(
    rounds: list[models.Round], players: list[models.Player], names: dict[int, str], events: dict[int, list[dict]],
) -> dict:
    """Per-person results for some rounds, keyed by name. Skips people not in `names`."""
    person_of = {p.id: p.person_id for p in players}
    seats = defaultdict(list)
    for p in players:
        seats[p.session_id].append(p.id)
    people: dict[int, dict] = defaultdict(lambda: {"scores": [], "wins": [], "gave": 0, "hands": Counter()})
    paid: Counter = Counter()
    for r in rounds:
        for s in r.scores:
            people[person_of[s.player_id]]["scores"].append(s.delta)
        for e in events[r.id]:
            if e["kind"] != "win" or e["player"] not in person_of:
                continue
            who = people[person_of[e["player"]]]
            who["wins"].append(e)
            who["hands"].update(h["name"] for h in e["hands"])
            if e["source"] in person_of:
                people[person_of[e["source"]]]["gave"] += 1
        for (payer, receiver), points in round_transfers(r, seats[r.session_id]).items():
            paid[person_of[payer], person_of[receiver]] += points

    streaks = _winning_streaks(rounds, person_of)
    result = {}
    for pid, p in people.items():
        if pid not in names or not p["scores"]:
            continue
        wins = p["wins"]
        against = sorted(
            ((o, paid[o, pid] - paid[pid, o]) for o in people if o != pid and o in names), key=lambda kv: -kv[1],
        )
        won = [f"{names[o]}, {n} points" for o, n in against if n > 0]
        lost = [f"{names[o]}, {-n} points" for o, n in reversed(against) if n < 0]
        result[names[pid]] = {
            "total_score": sum(p["scores"]),
            "rounds_played": len(p["scores"]),
            "rounds_finished_ahead": sum(d > 0 for d in p["scores"]),
            "best_round": max(p["scores"]),
            "worst_round": min(p["scores"]),
            "latest_rounds_won_in_a_row": streaks.get(pid, (0, 0))[0],
            "longest_run_of_rounds_won": streaks.get(pid, (0, 0))[1],
            "hands_won": len(wins),
            "hands_won_self_drawn": sum(e["source"] == "all" for e in wins),
            "average_hand_points": round(sum(e["points"] for e in wins) / len(wins), 1) if wins else None,
            "biggest_hand_points": max((e["points"] for e in wins), default=None),
            "discarded_someones_winning_tile": p["gave"],
            "won_with": dict(p["hands"].most_common()),
            # Spelled out and most first, because a small model mixes up signs and order.
            "loses_most_to": lost[0] if lost else "nobody",
            "wins_most_from": won[0] if won else "nobody",
            "everyone_who_took_points_from_them": lost,
            "everyone_they_took_points_from": won,
        }
    return dict(sorted(result.items(), key=lambda kv: -kv[1]["total_score"]))


_RANKED = (
    "total_score", "latest_rounds_won_in_a_row", "longest_run_of_rounds_won", "hands_won", "hands_won_self_drawn",
    "average_hand_points", "biggest_hand_points", "discarded_someones_winning_tile",
)


def _rankings(results: dict) -> dict[str, list[str]]:
    """Who has the most of each, so the AI never has to compare numbers itself."""
    return {
        key: [f"{name} {p[key]}" for name, p in sorted(results.items(), key=lambda kv: -(kv[1][key] or 0)) if p[key]]
        for key in _RANKED
    }


def _biggest_hands(
    rounds: list[tuple[str, models.Round]], names: dict[int, str], events: dict[int, list[dict]],
) -> list[str]:
    """The three biggest wins in words; `rounds` pairs each with what to call it."""
    wins = [
        (e["points"], f"{names[e['player']]}, {e['points']} points in {label}: " + (
            ", ".join(h["name"] + (f" x{h['count']}" if h["count"] > 1 else "") for h in e["hands"]) or "nothing special"
        ))
        for label, r in rounds for e in events[r.id] if e["kind"] == "win" and e["player"] in names
    ]
    return [text for _, text in sorted(wins, key=lambda w: -w[0])[:3]]


def _names(db: Session) -> dict[int, str]:
    return {p.id: p.name for p in db.query(models.Person).filter(models.Person.deleted_at.is_(None))}


def session_facts(db: Session, session_id: int | None) -> dict:
    """One session in detail, round by round."""
    players = in_context(db.query(models.Player), models.Player.session_id, session_id).all()
    seat_names = {p.id: p.name for p in players}
    # Includes people deleted since: they did play this session.
    names = {p.person_id: p.name for p in players}
    rounds = in_context(_rounds(db), models.Round.session_id, session_id).all()
    events = _with_current_names(rounds, get_rules(db))
    running: Counter = Counter()
    story = []
    for number, r in enumerate(rounds, 1):
        for s in r.scores:
            running[seat_names[s.player_id]] += s.delta
        entry = {
            "round": number,
            "scores": {seat_names[s.player_id]: s.delta for s in r.scores if s.delta},
            "leader_after": max(running, key=running.get) if running else None,
        }
        wins = [e for e in events[r.id] if e["kind"] == "win" and e["player"] in seat_names]
        if wins:
            entry["wins_in_order"] = [
                {
                    "winner": seat_names[e["player"]],
                    "how": "self-drawn" if e["source"] == "all" else f"discarded by {seat_names.get(e['source'], '?')}",
                    "points": e["points"],
                    "hand": [h["name"] + (f" x{h['count']}" if h["count"] > 1 else "") for h in e["hands"]],
                }
                for e in wins
            ]
        story.append(entry)
    session = db.get(models.Session, session_id) if session_id is not None else None
    results = _summary(rounds, players, names, events)
    return {
        "session": session.name if session else None,
        "results": results,
        "most_first": _rankings(results),
        "biggest_hands": _biggest_hands([(f"round {i}", r) for i, r in enumerate(rounds, 1)], seat_names, events),
        "rounds_with_hand_details": sum(bool(r.events) for r in rounds),
        "rounds": story,
    }


def all_time_facts(db: Session) -> dict:
    """Everyone across all sessions, plus the final scores of each session."""
    names = _names(db)
    players = db.query(models.Player).all()
    person_of = {p.id: p.person_id for p in players}
    rounds = _rounds(db).all()
    events = _with_current_names(rounds, get_rules(db))
    totals = defaultdict(Counter)
    for r in rounds:
        for s in r.scores:
            person = person_of[s.player_id]
            if person in names:
                totals[r.session_id][names[person]] += s.delta
    sessions = [s for s in db.query(models.Session).order_by(models.Session.id.desc()) if s.id in totals]
    results = _summary(rounds, players, names, events)
    session_names = {s.id: s.name for s in sessions}
    seats = {p.id: names[p.person_id] for p in players if p.person_id in names}
    numbers: Counter = Counter()
    labelled = []
    for r in rounds:
        numbers[r.session_id] += 1
        labelled.append((f"round {numbers[r.session_id]} of {session_names.get(r.session_id, 'an unnamed session')}", r))
    return {
        "results": results,
        "most_first": _rankings(results),
        "biggest_hands": _biggest_hands(labelled, seats, events),
        "rounds_with_hand_details": sum(bool(r.events) for r in rounds),
        "total_rounds": len(rounds),
        "sessions_newest_first": [
            {"name": s.name, "date": s.created_at.date().isoformat(), "final_scores": dict(totals[s.id].most_common())}
            for s in sessions[:MAX_SESSIONS]
        ],
    }


def hand_points(rules: schemas.HouseRules, counts: dict[str, int], self_drawn: bool) -> int:
    """Points per paying player. Mirrors handPoints in the frontend."""
    multiplied = rules.base + (rules.self_drawn if self_drawn else 0)
    flat, factor = 0, 1
    for h in rules.hands:
        count = counts.get(h.id, 0)
        if h.doubles:
            factor *= 2 ** (max(h.points, 1) * count)
        elif h.never_doubled:
            flat += h.points * count
        else:
            multiplied += h.points * count
    total = multiplied * factor + flat
    return total if rules.max_points is None else min(total, rules.max_points)


def _largest_hand(rules: schemas.HouseRules) -> dict[str, int]:
    """The best hand without flowers. Seven pairs rules out triplets, and leaves room for three fours."""
    pairs_rule_out = {"triplets", "kongWin", "singleWait"}
    ids = [h.id for h in rules.hands if h.id != "flower"]
    sets = {i: 4 if i == "kong" else 1 for i in ids if i != "sevenPairs"}
    pairs = {i: 3 if i == "kong" else 1 for i in ids if i not in pairs_rule_out}
    return max(sets, pairs, key=lambda hand: hand_points(rules, hand, True))


def rules_facts(rules: schemas.HouseRules, player_count: int) -> dict:
    """What hands are worth, and the most a single win can bring."""
    def worth(h: schemas.HandRule) -> str:
        text = f"multiplies by {2 ** max(h.points, 1)}" if h.doubles else f"adds {h.points}"
        text += " each time" if h.repeats else ""
        return text + (", added after multiplying" if h.never_doubled and not h.doubles else "")

    payers = max(player_count - 1, 1)
    best = _largest_hand(rules)
    each = hand_points(rules, best, True)
    flower = hand_points(rules, {**best, "flower": 1}, True) - each
    names = [
        f"{n} x {hand_name(h.model_dump())}" if n > 1 else hand_name(h.model_dump())
        for h in rules.hands if (n := best.get(h.id))
    ]
    largest = (
        f"{each} points from each player still in, so {each * payers} in total when it is the first win of the round "
        f"and all {payers} others pay. The hand: {', '.join(['self-drawn', *names])}."
    )
    if flower > 0:
        largest += f" Every flower adds {flower} more from each player who pays, so {flower * payers} in total."
    return {
        "any_win": f"{rules.base} points, plus {rules.self_drawn} if self-drawn",
        "hands": {hand_name(h.model_dump()): worth(h) for h in rules.hands},
        "most_points_per_win": rules.max_points or "no limit",
        "who_pays_off_a_discard": (
            "only the discarder" if rules.pay_rule == "discarder"
            else "everyone still in, and the discarder pays double"
        ),
        "who_pays_when_self_drawn": "everyone still in",
        "largest_possible_win": largest,
    }


def hand_worth(rules: schemas.HouseRules, counts: dict[str, int], self_drawn: bool | None, chinese: bool) -> str:
    """What a hand is worth, with the sum, in words. None for self_drawn gives both ways of winning."""
    used = [(h, counts[h.id]) for h in rules.hands if counts.get(h.id)]

    def name(h: schemas.HandRule) -> str:
        return hand_name(h.model_dump(), "zh" if chinese else "en")

    def line(drawn: bool) -> str:
        terms = [rules.base] + ([rules.self_drawn] if drawn and rules.self_drawn else [])
        terms += [h.points * n for h, n in used if not h.doubles and not h.never_doubled]
        flat = [h.points * n for h, n in used if not h.doubles and h.never_doubled]
        factor = 1
        for h, n in used:
            factor *= 2 ** (max(h.points, 1) * n) if h.doubles else 1
        total = sum(terms) * factor + sum(flat)
        points = hand_points(rules, counts, drawn)
        if factor > 1:
            inner = f"({' + '.join(map(str, terms))})" if len(terms) > 1 else str(terms[0])
            working = " + ".join([f"{inner} × {factor}", *map(str, flat)])
        else:
            working = " + ".join(map(str, terms + flat))
        if "+" in working or "×" in working:
            working += f" = {total}"
        else:
            working = ""
        if points < total:
            working += f", 最高 {points}" if chinese else f", but the limit is {points}"
        working = working and (f"（{working}）" if chinese else f" ({working})")
        if chinese:
            if drawn:
                return f"自摸：还没胡的每家付 {points} 分{working}。"
            if rules.pay_rule == "shared":
                return f"点炮：点炮的人付 {points * 2} 分，其他没胡的每家付 {points} 分{working}。"
            return f"点炮：点炮的人付 {points} 分{working}。"
        unit = "point" if points == 1 else "points"
        if drawn:
            return f"Self-drawn: {points} {unit} from everyone still in{working}."
        if rules.pay_rule == "shared":
            return f"Off a discard: {points * 2} from the discarder and {points} from everyone else still in{working}."
        return f"Off a discard: {points} {unit} from the discarder{working}."

    title = " + ".join(f"{n} × {name(h)}" if n > 1 else name(h) for h, n in used)
    title = title or ("普通胡" if chinese else "a plain win")
    ways = [False, True] if self_drawn is None else [self_drawn]
    return f"{title[0].upper()}{title[1:]}\n" + "\n".join(map(line, ways))
