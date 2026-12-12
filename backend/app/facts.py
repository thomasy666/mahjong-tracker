"""Scores and wins as plain facts for the AI to put into words.

Everything is worked out here, so the AI only has to read numbers, not add them.
"""

from collections import Counter, defaultdict

from sqlalchemy.orm import Session, selectinload

from . import models
from .context import in_context

_HAND_NAMES = {
    "triplets": "all triplets", "flush": "all one suit", "sevenPairs": "seven pairs",
    "kong": "four of a kind", "kongWin": "win after a four of a kind", "flower": "flower",
}
MAX_SESSIONS = 40


def hand_name(hand: dict) -> str:
    return hand.get("name") or _HAND_NAMES.get(hand["id"], hand["id"])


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


def _round_transfers(round_: models.Round, seated: list[int]) -> Counter:
    """Who paid whom, under whichever payment rule gives the recorded scores."""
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
    return Counter()


def _rounds(db: Session):
    return db.query(models.Round).options(selectinload(models.Round.scores)).order_by(models.Round.id)


def _summary(rounds: list[models.Round], players: list[models.Player], names: dict[int, str]) -> dict:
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
        for e in r.events or []:
            if e["kind"] != "win" or e["player"] not in person_of:
                continue
            who = people[person_of[e["player"]]]
            who["wins"].append(e)
            who["hands"].update(hand_name(h) for h in e["hands"])
            if e["source"] in person_of:
                people[person_of[e["source"]]]["gave"] += 1
        for (payer, receiver), points in _round_transfers(r, seats[r.session_id]).items():
            paid[person_of[payer], person_of[receiver]] += points

    result = {}
    for pid, p in people.items():
        if pid not in names or not p["scores"]:
            continue
        wins = p["wins"]
        result[names[pid]] = {
            "total_score": sum(p["scores"]),
            "rounds_played": len(p["scores"]),
            "rounds_finished_ahead": sum(d > 0 for d in p["scores"]),
            "best_round": max(p["scores"]),
            "worst_round": min(p["scores"]),
            "hands_won": len(wins),
            "hands_won_self_drawn": sum(e["source"] == "all" for e in wins),
            "average_hand_points": round(sum(e["points"] for e in wins) / len(wins), 1) if wins else None,
            "biggest_hand_points": max((e["points"] for e in wins), default=None),
            "discarded_someones_winning_tile": p["gave"],
            "won_with": dict(p["hands"].most_common()),
            # Positive: this person is ahead of the other.
            "net_points_against": {
                names[other]: paid[other, pid] - paid[pid, other]
                for other in people
                if other != pid and other in names and (paid[other, pid] or paid[pid, other])
            },
        }
    return dict(sorted(result.items(), key=lambda kv: -kv[1]["total_score"]))


def _names(db: Session) -> dict[int, str]:
    return {p.id: p.name for p in db.query(models.Person).filter(models.Person.deleted_at.is_(None))}


def session_facts(db: Session, session_id: int | None) -> dict:
    """One session in detail, round by round."""
    players = in_context(db.query(models.Player), models.Player.session_id, session_id).all()
    seat_names = {p.id: p.name for p in players}
    # Includes people deleted since: they did play this session.
    names = {p.person_id: p.name for p in players}
    rounds = in_context(_rounds(db), models.Round.session_id, session_id).all()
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
        wins = [e for e in r.events or [] if e["kind"] == "win" and e["player"] in seat_names]
        if wins:
            entry["wins_in_order"] = [
                {
                    "winner": seat_names[e["player"]],
                    "how": "self-drawn" if e["source"] == "all" else f"discarded by {seat_names.get(e['source'], '?')}",
                    "points": e["points"],
                    "hand": [hand_name(h) + (f" x{h['count']}" if h["count"] > 1 else "") for h in e["hands"]],
                }
                for e in wins
            ]
        story.append(entry)
    session = db.get(models.Session, session_id) if session_id is not None else None
    return {
        "session": session.name if session else None,
        "results": _summary(rounds, players, names),
        "rounds_with_hand_details": sum(bool(r.events) for r in rounds),
        "rounds": story,
    }


def all_time_facts(db: Session) -> dict:
    """Everyone across all sessions, plus the final scores of each session."""
    names = _names(db)
    players = db.query(models.Player).all()
    person_of = {p.id: p.person_id for p in players}
    rounds = _rounds(db).all()
    totals = defaultdict(Counter)
    for r in rounds:
        for s in r.scores:
            person = person_of[s.player_id]
            if person in names:
                totals[r.session_id][names[person]] += s.delta
    sessions = [s for s in db.query(models.Session).order_by(models.Session.id.desc()) if s.id in totals]
    return {
        "results": _summary(rounds, players, names),
        "rounds_with_hand_details": sum(bool(r.events) for r in rounds),
        "total_rounds": len(rounds),
        "sessions_newest_first": [
            {"name": s.name, "date": s.created_at.date().isoformat(), "final_scores": dict(totals[s.id].most_common())}
            for s in sessions[:MAX_SESSIONS]
        ],
    }
