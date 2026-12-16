from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import live, models, schemas
from ..avatars import MAX_AVATAR_BYTES, detect_image_extension, save_avatar
from ..context import context_players, get_active_session_id
from ..database import get_db
from ..people import delete_unused_avatars, find_by_name, update_person
from ..security import check_admin_code, header_code

router = APIRouter(prefix="/api/people", tags=["people"])


def _round_counts(db: Session) -> dict[int, int]:
    return dict(
        db.query(models.Player.person_id, func.count(models.RoundScore.id))
        .join(models.RoundScore, models.RoundScore.player_id == models.Player.id)
        .group_by(models.Player.person_id).all()
    )


def _to_schemas(db: Session, people: list[models.Person]) -> list[schemas.Person]:
    rounds = _round_counts(db)
    playing = {p.person_id for p in context_players(db, get_active_session_id(db))}
    return [
        schemas.Person(
            id=p.id, name=p.name, color=p.color, avatar_path=p.avatar_path,
            rounds=rounds.get(p.id, 0), playing=p.id in playing, deleted=p.deleted_at is not None,
        )
        for p in people
    ]


def _get_person(db: Session, person_id: int, deleted: bool = False) -> models.Person:
    person = db.get(models.Person, person_id)
    if not person or (person.deleted_at is not None) != deleted:
        raise HTTPException(404, "Person not found")
    return person


@router.get("", response_model=list[schemas.Person])
def list_people(db: Session = Depends(get_db)):
    """Everyone who ever played, most frequent players first, including deleted people."""
    return sorted(_to_schemas(db, db.query(models.Person).all()), key=lambda p: (-p.rounds, p.name.casefold()))


@router.patch("/{person_id}", response_model=schemas.Person)
def edit_person(person_id: int, update: schemas.PersonUpdate, db: Session = Depends(get_db)):
    person = _get_person(db, person_id)
    changes = update.model_dump(exclude_none=True)
    if changes:
        update_person(db, person, **changes)
        live.notify("game")
    return _to_schemas(db, [person])[0]


@router.post("/{person_id}/avatar", response_model=schemas.Person)
async def upload_avatar(person_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    person = _get_person(db, person_id)
    content = await file.read(MAX_AVATAR_BYTES + 1)
    if len(content) > MAX_AVATAR_BYTES:
        raise HTTPException(413, "Image is too large (max 5 MB)")
    ext = detect_image_extension(content)
    if ext is None:
        raise HTTPException(400, "Unsupported image type (use PNG, JPEG, GIF or WebP)")
    update_person(db, person, avatar_path=save_avatar(content, ext))
    live.notify("game")
    return _to_schemas(db, [person])[0]


@router.delete("/{person_id}/avatar", response_model=schemas.Person)
def remove_avatar(person_id: int, db: Session = Depends(get_db)):
    person = _get_person(db, person_id)
    update_person(db, person, avatar_path=None)
    live.notify("game")
    return _to_schemas(db, [person])[0]


@router.delete("/{person_id}")
def delete_person(
    person_id: int,
    request: Request,
    x_admin_code: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """Delete someone everywhere. With rounds this needs the admin code and can be reversed."""
    person = _get_person(db, person_id)
    seats = db.query(models.Player).filter(models.Player.person_id == person_id).all()
    if _round_counts(db).get(person_id):
        check_admin_code(db, header_code(x_admin_code), request)
        person.deleted_at = datetime.now(timezone.utc)
        active = get_active_session_id(db)
        for s in seats:
            # Leave the current session; older ones stay as they were played.
            if s.session_id == active and s.removed_at is None:
                s.removed_at = person.deleted_at
        db.commit()
        live.notify("game")
        return {"ok": True, "can_restore": True}

    db.query(models.Round).filter(models.Round.recorder_id.in_([s.id for s in seats])).update(
        {models.Round.recorder_id: None}, synchronize_session=False
    )
    avatars = [person.avatar_path, *(s.avatar_path for s in seats)]
    for row in (*seats, person):
        db.delete(row)
    db.commit()
    live.notify("game")
    delete_unused_avatars(db, avatars)
    return {"ok": True, "can_restore": False}


@router.post("/{person_id}/restore", response_model=schemas.Person)
def restore_person(person_id: int, db: Session = Depends(get_db)):
    person = _get_person(db, person_id, deleted=True)
    other = find_by_name(db, person.name)
    if other and other.id != person.id and other.deleted_at is None:
        raise HTTPException(400, "Someone else has this name now")
    person.deleted_at = None
    db.commit()
    live.notify("game")
    return _to_schemas(db, [person])[0]
