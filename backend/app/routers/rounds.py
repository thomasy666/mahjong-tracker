from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session, selectinload

from .. import models, schemas
from ..context import context_players, get_active_session_id, in_context
from ..database import get_db
from ..security import require_admin

router = APIRouter(prefix="/api/rounds", tags=["rounds"])


def _to_schema(r: models.Round, number: int) -> schemas.Round:
    return schemas.Round(
        id=r.id, number=number, recorder_id=r.recorder_id, recorder_ip=r.recorder_ip,
        created_at=r.created_at,
        scores=[schemas.RoundScore(player_id=s.player_id, player_name=s.player.name, delta=s.delta)
                for s in r.scores],
    )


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
    return [_to_schema(r, total - i) for i, r in enumerate(rounds)]


@router.post("", response_model=schemas.Round)
def create_round(round_data: schemas.RoundCreate, request: Request, db: Session = Depends(get_db)):
    if not round_data.scores:
        raise HTTPException(400, "Scores must not be empty")

    total = sum(s.delta for s in round_data.scores)
    if total != 0:
        raise HTTPException(400, f"Scores must sum to zero, got {total}")

    player_ids = [s.player_id for s in round_data.scores]
    if len(set(player_ids)) != len(player_ids):
        raise HTTPException(400, "Duplicate player in scores")

    session_id = get_active_session_id(db)
    active_ids = {p.id for p in context_players(db, session_id)}

    if round_data.recorder_id is not None and round_data.recorder_id not in active_ids:
        raise HTTPException(400, "Recorder is not part of this session")

    missing = [pid for pid in player_ids if pid not in active_ids]
    if missing:
        raise HTTPException(400, f"Player(s) not found in this session: {missing}")

    db_round = models.Round(
        session_id=session_id,
        recorder_id=round_data.recorder_id,
        # Recorded server-side; a client-supplied value can't be trusted.
        recorder_ip=request.client.host if request.client else None,
        scores=[models.RoundScore(player_id=s.player_id, delta=s.delta) for s in round_data.scores],
    )
    db.add(db_round)
    db.commit()
    db.refresh(db_round)
    number = _context_rounds(db, session_id).count()
    return _to_schema(db_round, number)


@router.delete("/{round_id}", dependencies=[Depends(require_admin)])
def delete_round(round_id: int, db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    round_obj = _context_rounds(db, session_id).filter(models.Round.id == round_id).first()
    if not round_obj:
        raise HTTPException(404, "Round not found")
    db.delete(round_obj)
    db.commit()
    return {"ok": True}
