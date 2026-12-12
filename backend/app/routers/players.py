from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from .. import models, schemas
from ..avatars import MAX_AVATAR_BYTES, detect_image_extension, save_avatar
from ..context import (
    context_players, get_active_session_id, has_history, player_aggregates, player_total,
)
from ..database import get_db
from ..people import delete_unused_avatars, find_by_name, seat, update_person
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


def _to_schema(player: models.Player, score: int) -> schemas.Player:
    return schemas.Player(
        id=player.id, person_id=player.person_id, name=player.name, color=player.color,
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
    """Seat someone in the active session; a known name is the same person as before."""
    session_id = get_active_session_id(db)
    if player.person_id is not None:
        person = db.get(models.Person, player.person_id)
        if not person:
            raise HTTPException(404, "Person not found")
    else:
        person = find_by_name(db, player.name)
        if person is None:
            person = models.Person(name=player.name, color=player.color)
            db.add(person)
            db.flush()
    db_player = seat(db, person, session_id)
    db.commit()
    db.refresh(db_player)
    return _to_schema(db_player, player_total(db, db_player.id, session_id))


@router.patch("/{player_id}", response_model=schemas.Player)
def update_player(player_id: int, update: schemas.PlayerUpdate, db: Session = Depends(get_db)):
    player = _get_context_player(db, player_id)
    changes = update.model_dump(exclude_none=True)
    if changes:
        update_person(db, db.get(models.Person, player.person_id), **changes)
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
    delete_unused_avatars(db, [avatar])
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

    filename = save_avatar(content, ext)
    update_person(db, db.get(models.Person, player.person_id), avatar_path=filename)
    return {"ok": True, "avatar_path": filename}
