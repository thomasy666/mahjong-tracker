from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from .. import models, schemas
from ..avatars import MAX_AVATAR_BYTES, delete_avatar, detect_image_extension, save_avatar
from ..context import (
    context_players, get_active_session_id, has_history, player_aggregates, player_total,
)
from ..database import get_db
from ..security import check_admin_code, header_code

router = APIRouter(prefix="/api/players", tags=["players"])


def _get_context_player(db: Session, player_id: int) -> models.Player:
    """Fetch a non-removed player from the active context, or 404."""
    session_id = get_active_session_id(db)
    player = db.query(models.Player).filter(
        models.Player.id == player_id, models.Player.removed_at.is_(None)
    ).first()
    if not player or player.session_id != session_id:
        raise HTTPException(404, "Player not found")
    return player


def _ensure_unique_name(db: Session, name: str, session_id: int | None, exclude_id: int | None = None) -> None:
    for p in context_players(db, session_id):
        if p.name == name and p.id != exclude_id:
            raise HTTPException(400, "Player already exists")


def _to_schema(player: models.Player, score: int) -> schemas.Player:
    return schemas.Player(
        id=player.id, name=player.name, color=player.color,
        avatar_path=player.avatar_path, created_at=player.created_at, score=score,
    )


@router.get("", response_model=list[schemas.Player])
def list_players(db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    totals = player_aggregates(db, session_id)
    return [
        _to_schema(p, totals.get(p.id, {}).get("total", 0))
        for p in context_players(db, session_id)
    ]


@router.post("", response_model=schemas.Player)
def create_player(player: schemas.PlayerCreate, db: Session = Depends(get_db)):
    session_id = get_active_session_id(db)
    _ensure_unique_name(db, player.name, session_id)
    db_player = models.Player(name=player.name, color=player.color, session_id=session_id)
    db.add(db_player)
    db.commit()
    db.refresh(db_player)
    return _to_schema(db_player, 0)


@router.patch("/{player_id}", response_model=schemas.Player)
def update_player(player_id: int, update: schemas.PlayerUpdate, db: Session = Depends(get_db)):
    player = _get_context_player(db, player_id)
    if update.name is not None:
        _ensure_unique_name(db, update.name, player.session_id, exclude_id=player.id)
        player.name = update.name
    if update.color is not None:
        player.color = update.color
    db.commit()
    db.refresh(player)
    return _to_schema(player, player_total(db, player.id, player.session_id))


@router.get("/{player_id}/locked")
def is_player_locked(player_id: int, db: Session = Depends(get_db)):
    """Locked = has round history, so removing needs the admin code."""
    return {"locked": has_history(db, player_id)}


@router.delete("/{player_id}")
def delete_player(
    player_id: int,
    request: Request,
    x_admin_code: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    player = _get_context_player(db, player_id)
    if has_history(db, player.id):
        # Keep the row so past rounds stay intact; hide it everywhere else.
        check_admin_code(db, header_code(x_admin_code), request)
        player.removed_at = datetime.now(timezone.utc)
        db.commit()
        return {"ok": True, "removed": True}

    avatar = player.avatar_path
    db.query(models.Round).filter(models.Round.recorder_id == player.id).update(
        {models.Round.recorder_id: None}, synchronize_session=False
    )
    db.delete(player)
    db.commit()
    delete_avatar(avatar)
    return {"ok": True, "removed": False}


@router.post("/{player_id}/avatar")
async def upload_avatar(player_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    player = _get_context_player(db, player_id)

    content = await file.read(MAX_AVATAR_BYTES + 1)
    if len(content) > MAX_AVATAR_BYTES:
        raise HTTPException(413, "Image is too large (max 5 MB)")
    ext = detect_image_extension(content)
    if ext is None:
        raise HTTPException(400, "Unsupported image type (use PNG, JPEG, GIF or WebP)")

    old_avatar = player.avatar_path
    player.avatar_path = save_avatar(content, ext)
    db.commit()
    delete_avatar(old_avatar)
    return {"ok": True, "avatar_path": player.avatar_path}
