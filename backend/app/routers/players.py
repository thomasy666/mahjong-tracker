from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import func
from .. import models, schemas
from ..database import get_db
import os
import uuid

AVATARS_DIR = os.getenv(
    "MAHJONG_AVATARS_DIR",
    os.path.join(os.path.dirname(__file__), "..", "..", "..", "static", "avatars"),
)
os.makedirs(AVATARS_DIR, exist_ok=True)

router = APIRouter(prefix="/api/players", tags=["players"])

def get_active_session_id(db: Session) -> int | None:
    session = db.query(models.Session).filter(models.Session.is_active == True).first()
    return session.id if session else None

def get_context_player_ids(db: Session, session_id: int | None) -> dict[int, models.Player]:
    """All players in the active session (or the legacy no-session context)."""
    query = db.query(models.Player)
    if session_id is not None:
        query = query.filter(models.Player.session_id == session_id)
    else:
        query = query.filter(models.Player.session_id == None)  # noqa: E711
    return {p.id: p for p in query.all()}

@router.get("", response_model=list[schemas.Player])
def list_players(db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    query = db.query(models.Player)
    if session_id:
        query = query.filter(models.Player.session_id == session_id)
    else:
        query = query.filter(models.Player.session_id == None)  # noqa: E711
    players = query.all()
    result = []
    for p in players:
        # Join through Round so scores from other sessions are excluded.
        score_query = db.query(func.coalesce(func.sum(models.RoundScore.delta), 0)).join(
            models.Round, models.RoundScore.round_id == models.Round.id
        ).filter(models.RoundScore.player_id == p.id)
        if session_id is not None:
            score_query = score_query.filter(models.Round.session_id == session_id)
        else:
            score_query = score_query.filter(models.Round.session_id == None)  # noqa: E711
        score = score_query.scalar()
        result.append(schemas.Player(
            id=p.id, name=p.name, color=p.color,
            avatar_path=p.avatar_path, created_at=p.created_at, score=score
        ))
    return result

@router.post("", response_model=schemas.Player)
def create_player(player: schemas.PlayerCreate, db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    existing = db.query(models.Player).filter(
        models.Player.name == player.name,
        models.Player.session_id == session_id
    ).first()
    if existing:
        raise HTTPException(400, "Player already exists")
    db_player = models.Player(name=player.name, color=player.color, session_id=session_id)
    db.add(db_player)
    db.commit()
    db.refresh(db_player)
    return schemas.Player(id=db_player.id, name=db_player.name, color=db_player.color,
                          avatar_path=db_player.avatar_path, created_at=db_player.created_at, score=0)

@router.patch("/{player_id}", response_model=schemas.Player)
def update_player(player_id: int, update: schemas.PlayerUpdate, db: Session = Depends(get_db)):
    player = db.query(models.Player).filter(models.Player.id == player_id).first()
    if not player:
        raise HTTPException(404, "Player not found")
    if update.name is not None:
        player.name = update.name
    if update.color is not None:
        player.color = update.color
    if update.avatar_path is not None:
        player.avatar_path = update.avatar_path
    db.commit()
    db.refresh(player)
    session_id = get_active_session_id(db)
    score_query = db.query(func.coalesce(func.sum(models.RoundScore.delta), 0)).join(
        models.Round, models.RoundScore.round_id == models.Round.id
    ).filter(models.RoundScore.player_id == player.id)
    if session_id is not None:
        score_query = score_query.filter(models.Round.session_id == session_id)
    else:
        score_query = score_query.filter(models.Round.session_id == None)  # noqa: E711
    score = score_query.scalar()
    return schemas.Player(id=player.id, name=player.name, color=player.color,
                          avatar_path=player.avatar_path, created_at=player.created_at, score=score)

@router.get("/{player_id}/locked")
def is_player_locked(player_id: int, db: Session = Depends(get_db)):
    """Check if player has any round history (locked = can't delete without admin)"""
    count = db.query(models.RoundScore).filter(models.RoundScore.player_id == player_id).count()
    return {"locked": count > 0}

@router.delete("/{player_id}")
def delete_player(player_id: int, db: Session = Depends(get_db)):
    player = db.query(models.Player).filter(models.Player.id == player_id).first()
    if not player:
        raise HTTPException(404, "Player not found")
    db.delete(player)
    db.commit()
    return {"ok": True}

@router.post("/{player_id}/avatar")
async def upload_avatar(player_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    player = db.query(models.Player).filter(models.Player.id == player_id).first()
    if not player:
        raise HTTPException(404, "Player not found")

    ext = os.path.splitext(file.filename)[1] if file.filename else ".jpg"
    filename = f"{uuid.uuid4()}{ext}"
    filepath = os.path.join(AVATARS_DIR, filename)

    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)

    player.avatar_path = filename
    db.commit()
    return {"ok": True, "avatar_path": filename}
