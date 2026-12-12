from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session, selectinload

from .. import facts, models, schemas
from ..context import context_players, get_active_session_id, in_context
from ..database import get_db
from ..security import check_admin_code, header_code, issue_undo_token, require_admin, use_undo_token

router = APIRouter(prefix="/api/rounds", tags=["rounds"])


def _to_schema(r: models.Round, number: int, seated: list[int]) -> schemas.Round:
    return schemas.Round(
        id=r.id, number=number, recorder_id=r.recorder_id, recorder_ip=r.recorder_ip,
        created_at=r.created_at, events=r.events,
        paid=facts.paid_rows(facts.round_transfers(r, seated)),
        scores=[schemas.RoundScore(player_id=s.player_id, player_name=s.player.name, delta=s.delta)
                for s in r.scores],
    )


def _seated(db: Session, session_id: int | None) -> list[int]:
    return [p.id for p in context_players(db, session_id, include_removed=True)]


def _context_rounds(db: Session, session_id: int | None):
    return in_context(db.query(models.Round), models.Round.session_id, session_id)


@router.get("", response_model=list[schemas.Round])
def list_rounds(db: Session = Depends(get_db)):
    """Rounds in the active context, newest first, numbered 1..n by age."""
    session_id = get_active_session_id(db)
    rounds = (
        _context_rounds(db, session_id)
        .options(selectinload(models.Round.scores).selectinload(models.RoundScore.player))
        .order_by(models.Round.id.desc())
        .all()
    )
    total = len(rounds)
    seated = _seated(db, session_id)
    return [_to_schema(r, total - i, seated) for i, r in enumerate(rounds)]


def _validate_scores(scores: list[schemas.RoundScoreCreate], allowed_ids: set[int]) -> None:
    if not scores:
        raise HTTPException(400, "Scores must not be empty")

    total = sum(s.delta for s in scores)
    if total != 0:
        raise HTTPException(400, f"Scores must sum to zero, got {total}")

    player_ids = [s.player_id for s in scores]
    if len(set(player_ids)) != len(player_ids):
        raise HTTPException(400, "Duplicate player in scores")

    missing = [pid for pid in player_ids if pid not in allowed_ids]
    if missing:
        raise HTTPException(400, f"Player(s) not found in this session: {missing}")


def _validate_events(events: list[schemas.RoundEvent], allowed_ids: set[int]) -> None:
    winners = [e.player for e in events if e.kind == "win"]
    if len(set(winners)) != len(winners):
        raise HTTPException(400, "A player can only win once per round")
    for e in events:
        if e.player == e.source:
            raise HTTPException(400, "A player cannot pay themselves")
        if e.player not in allowed_ids or (e.source != "all" and e.source not in allowed_ids):
            raise HTTPException(400, "Player not found in this session")


def _get_round(db: Session, session_id: int | None, round_id: int) -> models.Round:
    round_obj = _context_rounds(db, session_id).filter(models.Round.id == round_id).first()
    if not round_obj:
        raise HTTPException(404, "Round not found")
    return round_obj


@router.post("", response_model=schemas.RoundCreated)
def create_round(round_data: schemas.RoundCreate, request: Request, db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    active_ids = {p.id for p in context_players(db, session_id)}
    _validate_scores(round_data.scores, active_ids)
    _validate_events(round_data.events or [], active_ids)

    if round_data.recorder_id is not None and round_data.recorder_id not in active_ids:
        raise HTTPException(400, "Recorder is not part of this session")

    db_round = models.Round(
        session_id=session_id,
        recorder_id=round_data.recorder_id,
        # Recorded server-side; a client-supplied value can't be trusted.
        recorder_ip=request.client.host if request.client else None,
        scores=[models.RoundScore(player_id=s.player_id, delta=s.delta) for s in round_data.scores],
        events=[e.model_dump() for e in round_data.events] if round_data.events else None,
    )
    db.add(db_round)
    db.commit()
    db.refresh(db_round)
    number = _context_rounds(db, session_id).count()
    return schemas.RoundCreated(
        **_to_schema(db_round, number, _seated(db, session_id)).model_dump(), undo_token=issue_undo_token(db_round.id),
    )


@router.put("/{round_id}", response_model=schemas.Round, dependencies=[Depends(require_admin)])
def update_round(round_id: int, data: schemas.RoundUpdate, db: Session = Depends(get_db)):
    """Correct the scores of an existing round."""
    session_id = get_active_session_id(db)
    round_obj = _get_round(db, session_id, round_id)
    # Removed players can only be corrected in rounds they actually played.
    allowed = {p.id for p in context_players(db, session_id)} | {s.player_id for s in round_obj.scores}
    _validate_scores(data.scores, allowed)

    # Changed scores no longer match the wins they came from.
    if {s.player_id: s.delta for s in data.scores if s.delta} != {s.player_id: s.delta for s in round_obj.scores if s.delta}:
        round_obj.events = None
    round_obj.scores = [models.RoundScore(player_id=s.player_id, delta=s.delta) for s in data.scores]
    round_obj.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
    db.refresh(round_obj)
    number = _context_rounds(db, session_id).filter(models.Round.id <= round_id).count()
    return _to_schema(round_obj, number, _seated(db, session_id))


@router.delete("/{round_id}")
def delete_round(
    round_id: int,
    request: Request,
    x_admin_code: str | None = Header(default=None),
    x_undo_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """Delete a round. Needs the admin code, or the token from just recording it."""
    round_obj = _get_round(db, get_active_session_id(db), round_id)
    if not use_undo_token(round_id, x_undo_token):
        check_admin_code(db, header_code(x_admin_code), request)
    db.delete(round_obj)
    db.commit()
    return {"ok": True}
