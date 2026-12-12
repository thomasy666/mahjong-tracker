"""The AI features. It only words numbers that facts.py worked out, and reads
spoken wins into a form that someone checks before recording."""

import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import ai, facts, schemas
from ..context import context_players, get_active_session_id
from ..database import get_db
from .rules import get_rules

router = APIRouter(prefix="/api/ai", tags=["ai"])

_STYLE = "Plain text only: no markdown, no headings, no lists, no emoji."
_READING = (
    "Scores add up to zero in every round. Positive is winning. Several people can win in one round, and winners "
    "drop out of that round. Only state numbers found in the data; never estimate or invent. "
    "Write names exactly as they are in the data, never translated. "
    "In Chinese the hands are called: all one suit 清一色, all triplets 对对胡, seven pairs 七对, four of a kind 杠, "
    "win after a four of a kind 杠上开花, flower 花牌. "
    "Hand details exist only for rounds_with_hand_details rounds."
)

# The latest recap per language with the facts it was written from, so opening
# it on another device costs nothing.
_recaps: dict[str, tuple[str, str]] = {}


def _json(data) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


@router.get("/status", response_model=schemas.AiStatus)
def status():
    return schemas.AiStatus(enabled=ai.enabled())


@router.post("/recap", response_model=schemas.AiText)
def recap(data: schemas.RecapRequest, db: Session = Depends(get_db)):
    """A short story of the current session."""
    session = facts.session_facts(db, get_active_session_id(db))
    if not session["rounds"]:
        raise HTTPException(400, "Record a round first.")
    source = _json(session)
    cached = _recaps.get(data.language)
    if cached and cached[0] == source and not data.again:
        return schemas.AiText(text=cached[1])
    language = "Simplified Chinese" if data.language == "zh" else "English"
    text = ai.complete(
        f"You write the recap of a family mahjong night, in {language}. Two short paragraphs, at most 120 words. "
        "Tell who came out on top, the turning point, and the most memorable hand. Tease gently, like a "
        f"relative who loves everyone at the table, and never be mean. {_READING} {_STYLE}",
        source,
    )
    _recaps[data.language] = (source, text)
    return schemas.AiText(text=text)


@router.post("/ask", response_model=schemas.AiText)
def ask(data: schemas.Question, db: Session = Depends(get_db)):
    """Answer a question about the scores."""
    known = {
        "current_session": facts.session_facts(db, get_active_session_id(db)),
        "all_time": facts.all_time_facts(db),
    }
    text = ai.complete(
        "You answer questions about a family's mahjong scores, using only the data given. Answer in the language of "
        "the question, in one to three sentences, and include the numbers that support it. Use all_time unless the "
        "question is about tonight or the current session. If the data cannot answer it, say what is missing. "
        f"{_READING} {_STYLE}",
        f"Data:\n{_json(known)}\n\nQuestion: {data.question}",
    )
    return schemas.AiText(text=text)


@router.post("/win", response_model=schemas.WinGuess)
def understand_win(data: schemas.SpokenWin, db: Session = Depends(get_db)):
    """Turn "Ben won off Ann, all one suit" into a win to check and record."""
    players = context_players(db, get_active_session_id(db))
    hands = {h.id: h for h in get_rules(db).hands}
    answer = ai.complete(
        "You turn a spoken sentence about a mahjong win into JSON. It comes from speech recognition, in English or "
        "Chinese, so names can be misspelled; pick the closest player. Reply with only this JSON: "
        '{"winner": player id or null, "from": player id, "self", or null, "hands": {hand id: count}}. '
        '"from" is who discarded the winning tile (点炮), "self" if the winner drew it (自摸), null if not said. '
        "Include only hands that were said. Use count 1 unless a number is said for a hand with repeats true. "
        "All one suit is 清一色, all triplets 对对胡, seven pairs 七对, four of a kind 杠, flower 花. "
        "kongWin means winning right after a four of a kind (杠上开花, 杠上炮).",
        _json({
            "players": {p.id: p.name for p in players},
            "hands": [
                {"id": h.id, "name": facts.hand_name(h.model_dump()), "repeats": h.repeats} for h in hands.values()
            ],
            "sentence": data.text,
        }),
    )
    return _read_win(answer, {p.id for p in players}, hands)


def _read_win(answer: str, player_ids: set[int], hands: dict[str, schemas.HandRule]) -> schemas.WinGuess:
    """Accept only players and hands that exist; the answer is a guess, not data to trust."""
    try:
        guess = json.loads(answer[answer.index("{"):answer.rindex("}") + 1])
    except ValueError:
        guess = {}

    def player(value) -> int | None:
        try:
            return int(value) if int(value) in player_ids else None
        except (TypeError, ValueError):
            return None

    winner = player(guess.get("winner"))
    if winner is None:
        raise HTTPException(422, "Could not tell who won. Try again, or tap it in.")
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
