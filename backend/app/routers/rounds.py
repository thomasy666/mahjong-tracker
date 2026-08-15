from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from .. import models, schemas
from ..database import get_db

router = APIRouter(prefix="/api/rounds", tags=["rounds"])

def get_active_session_id(db: Session) -> int | None:
    session = db.query(models.Session).filter(models.Session.is_active == True).first()
    return session.id if session else None

@router.get("", response_model=list[schemas.Round])
def list_rounds(db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    query = db.query(models.Round).order_by(models.Round.id.desc())
    if session_id:
        query = query.filter(models.Round.session_id == session_id)
    else:
        query = query.filter(models.Round.session_id == None)
    rounds = query.all()
    result = []
    for r in rounds:
        scores = [schemas.RoundScore(player_id=s.player_id, player_name=s.player.name, delta=s.delta) for s in r.scores]
        result.append(schemas.Round(id=r.id, recorder_id=r.recorder_id, recorder_ip=r.recorder_ip,
                                    created_at=r.created_at, scores=scores))
    return result

@router.post("", response_model=schemas.Round)
def create_round(round_data: schemas.RoundCreate, db: Session = Depends(get_db)):
    total = sum(s.delta for s in round_data.scores)
    if total != 0:
        raise HTTPException(400, f"Scores must sum to zero, got {total}")

    if not round_data.scores:
        raise HTTPException(400, "Scores must not be empty")

    player_ids = [s.player_id for s in round_data.scores]
    if len(set(player_ids)) != len(player_ids):
        raise HTTPException(400, "Duplicate player in scores")

    session_id = get_active_session_id(db)

    # Players that belong to the round's context (active session, or legacy no-session).
    player_query = db.query(models.Player)
    if session_id is not None:
        player_query = player_query.filter(models.Player.session_id == session_id)
    else:
        player_query = player_query.filter(models.Player.session_id == None)  # noqa: E711
    context_players = {p.id for p in player_query.all()}

    # The recorder must be part of the same context.
    if round_data.recorder_id is not None and round_data.recorder_id not in context_players:
        raise HTTPException(400, "Recorder is not part of this session")

    # Every scored player must exist in the same context.
    missing = [pid for pid in player_ids if pid not in context_players]
    if missing:
        raise HTTPException(400, f"Player(s) not found in this session: {missing}")

    db_round = models.Round(session_id=session_id, recorder_id=round_data.recorder_id, recorder_ip=round_data.recorder_ip)
    db.add(db_round)
    db.flush()

    for score in round_data.scores:
        db_score = models.RoundScore(round_id=db_round.id, player_id=score.player_id, delta=score.delta)
        db.add(db_score)

    db.commit()
    db.refresh(db_round)
    scores = [schemas.RoundScore(player_id=s.player_id, player_name=s.player.name, delta=s.delta) for s in db_round.scores]
    return schemas.Round(id=db_round.id, recorder_id=db_round.recorder_id, recorder_ip=db_round.recorder_ip,
                         created_at=db_round.created_at, scores=scores)

@router.delete("/{round_id}")
def delete_round(round_id: int, db: Session = Depends(get_db)):
    round_obj = db.query(models.Round).filter(models.Round.id == round_id).first()
    if not round_obj:
        raise HTTPException(404, "Round not found")
    db.delete(round_obj)
    db.commit()
    return {"ok": True}
