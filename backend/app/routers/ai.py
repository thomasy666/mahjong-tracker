"""The AI features. It only words numbers that facts.py worked out, and reads
spoken wins into a form that someone checks before recording."""

import json
import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from .. import ai, facts, schemas
from ..context import context_players, get_active_session_id
from ..database import get_db
from .rules import get_rules

router = APIRouter(prefix="/api/ai", tags=["ai"])

_STYLE = "Plain text only: no markdown, no headings, no lists. No emoji."
_PERSONA = (
    "You are a friend of the family who keeps score at their mahjong table: cheerful, a bit playful and easy to "
    "talk to. Use plain, everyday words and short sentences. After the answer, usually add one short bit of "
    "table banter about what the numbers show: a friendly tease, a cheer for a good run or some sympathy for a "
    "rough night. Keep it kind: tease luck and tiles, never a person's skill or anything personal. No insults, "
    "no shouting, no emoji, no nicknames, and never let the joke change or add a fact. "
    "Every number and event must come from the data. "
)
_READING = (
    "most_first ranks everyone: the first entry has the most, and equal numbers are a tie. "
    "Scores add up to zero in every round. Positive is winning. Several people can win in one round, and winners "
    "drop out of that round. Only state numbers found in the data; never estimate or invent. "
    "Write people's names exactly as they are in the data, never translated. "
    "Never guess whether someone is he or she; repeat the name or say they. "
    "When writing English, translate any hand that is named in Chinese. "
    "Hand details exist only for rounds_with_hand_details rounds."
)


def _reading(rules: schemas.HouseRules) -> str:
    names = ", ".join(
        f"{facts.hand_name(h.model_dump())} = {facts.hand_name(h.model_dump(), 'zh')}" for h in rules.hands
    )
    return f"{_READING} When writing Chinese, the hands are called: {names}."


# The latest recap per language with the facts it was written from, so opening
# it on another device costs nothing.
_recaps: dict[str, tuple[str, str]] = {}


def _json(data) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


@router.get("/status", response_model=schemas.AiStatus)
def status():
    return schemas.AiStatus(enabled=ai.enabled())


def _text(pieces) -> StreamingResponse:
    # Proxies may otherwise hold the text back until it is complete.
    headers = {"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
    return StreamingResponse(pieces, media_type="text/plain; charset=utf-8", headers=headers)


@router.post("/recap")
def recap(data: schemas.RecapRequest, db: Session = Depends(get_db)):
    """A short story of the current session, sent as it is written."""
    session = facts.session_facts(db, get_active_session_id(db))
    if not session["rounds"]:
        raise HTTPException(400, "Record a round first.")
    source = _json(session)
    cached = _recaps.get(data.language)
    if cached and cached[0] == source and not data.again:
        return _text(iter([cached[1]]))
    language = "Simplified Chinese" if data.language == "zh" else "English"
    pieces = ai.stream(
        f"{_PERSONA}Tell the story of tonight's game, in {language}. Two short paragraphs, at most 120 words. "
        "Cover who came out on top, the turning point, and the most memorable hand. "
        f"{_reading(get_rules(db))} {_STYLE}",
        [{"role": "user", "content": source}],
    )

    def write():
        text = ""
        for piece in pieces:
            text += piece
            yield piece
        # Only reached when the answer is complete.
        _recaps[data.language] = (source, text)

    return _text(write())


# Only questions with one of these can be about what a hand is worth; the rest skip that check.
_ABOUT_WORTH = re.compile(
    r"worth|how much|how many|points?\b|score|pay|get for|self|drawn?|discard|what if|with|and |"
    r"多少|几分|分|付|值|自摸|点炮|如果|呢|加", re.IGNORECASE,
)


@router.post("/ask")
def ask(data: schemas.Chat, db: Session = Depends(get_db)):
    """Answer a question about the scores, sent as it is written."""
    session_id = get_active_session_id(db)
    rules = get_rules(db)
    known = {
        "house_rules": facts.rules_facts(rules, len(context_players(db, session_id)) or 4),
        "current_session": facts.session_facts(db, session_id),
        "all_time": facts.all_time_facts(db),
    }
    worth = _hand_worth(data.messages, rules)
    if worth:
        return _text(iter([worth]))
    return _text(ai.stream(
        f"{_PERSONA}Answer questions about the family's mahjong scores and house rules, using only the data given. "
        "Answer in the language of the last question, in one to three sentences: the answer with its main number "
        "comes first. Add a second number only if it helps, and never list everyone unless asked. "
        "What is possible comes from house_rules; what happened comes from the rest. "
        "Use all_time unless the question is about tonight, the current session, or who is on a streak now. "
        "If the data cannot answer it, say so and what is missing. "
        "Say tonight and overall, never the names of data fields. "
        f"{_reading(rules)} {_STYLE}\n\nData:\n{_json(known)}",
        [m.model_dump() for m in data.messages],
    ))


def _hand_worth(messages: list[schemas.ChatMessage], rules: schemas.HouseRules) -> str | None:
    """The answer when someone asks what a hand is worth, else None.

    The model adds up badly, so it only names the hand and the app does the sum.
    """
    question = messages[-1].content
    if not _ABOUT_WORTH.search(question):
        return None
    hands = {h.id: h for h in rules.hands}
    asked = _read_json(ai.complete(
        "You sort questions for a mahjong score app. Decide whether the last question asks how many points a certain "
        "hand or combination of hands is worth, or would pay, under the rules. Reply with only this JSON: "
        '{"asks_worth": true or false, "self_drawn": true, false or null, "hands": {hand id: count}}. '
        "asks_worth is false for questions about games already played, people, totals, records, streaks, the biggest "
        "or largest possible win, or who pays. self_drawn is true for a win on one's own draw (自摸), false for a win "
        "off someone or off a discard (点炮), null if neither is said. A follow-up like 'and with two flowers?' keeps "
        "the hand and the way of winning from before and changes only what it says. "
        "All one suit is 清一色, all triplets 对对胡, seven pairs 七对, four of a kind 杠, flower 花, single-tile wait "
        "大吊车. kongWin means winning right after a four of a kind (杠上开花, 杠上炮). Add kong only when a four of a "
        "kind is also named apart from that.",
        _json({
            "hands": [
                {"id": h.id, "name": facts.both_names(h)}
                for h in hands.values()
            ],
            "before": [m.content for m in messages[:-1]][-4:],
            "last_question": question,
        }),
    ))
    counts = asked.get("hands")
    if asked.get("asks_worth") is not True or not isinstance(counts, dict):
        return None
    counts = {
        hid: min(n, 20) if hands[hid].repeats else 1
        for hid, n in counts.items() if hid in hands and isinstance(n, int) and n > 0
    }
    drawn = asked.get("self_drawn")
    chinese = any("\u4e00" <= c <= "\u9fff" for c in question)
    return facts.hand_worth(rules, counts, drawn if isinstance(drawn, bool) else None, chinese)


@router.post("/hand-name", response_model=dict[schemas.Language, schemas.HandName])
def translate_hand(data: schemas.HandToTranslate):
    """What an added house rule is called in both languages."""
    answer = ai.complete(
        "You name mahjong hands in a score app. Given a hand or rule in English or Chinese, reply with only this "
        'JSON: {"en": short English name, "zh": short Simplified Chinese name}. Use the usual mahjong term if there '
        "is one, at most four words in English, with a capital first letter. In English say what the hand is, not "
        "pinyin. Keep what was given for its own language.",
        data.name,
    )
    names = _read_json(answer)
    return {
        lang: names[lang].strip()[:40] for lang in ("en", "zh")
        if isinstance(names.get(lang), str) and names[lang].strip()
    }


@router.post("/win", response_model=schemas.WinGuess)
def understand_win(data: schemas.SpokenWin, db: Session = Depends(get_db)):
    """Turn "Ben won off Ann, all one suit" into a win to check and record."""
    players = context_players(db, get_active_session_id(db))
    hands = {h.id: h for h in get_rules(db).hands}
    prompt = (
        "You turn a spoken sentence about a mahjong win into JSON. It comes from speech recognition, in English or "
        "Chinese, so names can be misspelled; pick the closest player. Reply with only this JSON: "
        '{"winner": player id or null, "from": player id, "self", or null, "hands": {hand id: count}}. '
        '"from" is who discarded the winning tile (点炮), "self" if the winner drew it (自摸), null if not said. '
        "Include only hands that were said. Use count 1 unless a number is said for a hand with repeats true. "
        "All one suit is 清一色, all triplets 对对胡, seven pairs 七对, four of a kind 杠, flower 花, single-tile wait 大吊车. "
        "kongWin means winning right after a four of a kind (杠上开花, 杠上炮).",
        _json({
            "players": {p.id: p.name for p in players},
            "hands": [
                {"id": h.id, "name": facts.both_names(h), "repeats": h.repeats} for h in hands.values()
            ],
            "sentence": data.text,
        }),
    )
    ids = {p.id for p in players}
    guess = _read_win(ai.complete(*prompt), ids, hands) or _read_win(ai.complete(*prompt, think=True), ids, hands)
    if guess is None:
        raise HTTPException(422, "Could not tell who won. Try again, or tap it in.")
    return guess


def _read_json(answer: str) -> dict:
    """The JSON object in an answer, which may have other text around it."""
    try:
        return json.loads(answer[answer.index("{"):answer.rindex("}") + 1])
    except ValueError:
        return {}


def _read_win(answer: str, player_ids: set[int], hands: dict[str, schemas.HandRule]) -> schemas.WinGuess | None:
    """Accept only players and hands that exist; the answer is a guess, not data to trust."""
    guess = _read_json(answer)

    def player(value) -> int | None:
        try:
            return int(value) if int(value) in player_ids else None
        except (TypeError, ValueError):
            return None

    winner = player(guess.get("winner"))
    if winner is None:
        return None
    said = guess.get("from")
    source = "all" if said == "self" else player(said)
    counts = guess.get("hands")
    return schemas.WinGuess(
        player=winner,
        source=None if source == winner else source,
        hands={
            hid: min(n, 20) if hands[hid].repeats else 1
            for hid, n in (counts.items() if isinstance(counts, dict) else ())
            if hid in hands and isinstance(n, int) and n > 0
        },
    )
