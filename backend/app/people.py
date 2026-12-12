"""People: the lasting identity behind the players of each session.

A `Player` row is one person's seat in one session. Name, color and photo are
kept on both, and every edit goes through `update_person` so they stay equal.
"""

from fastapi import HTTPException
from sqlalchemy.orm import Session

from . import models
from .avatars import delete_avatar
from .context import in_context


def _key(name: str) -> str:
    return name.strip().casefold()


def find_by_name(db: Session, name: str) -> models.Person | None:
    """Someone with this name; a deleted person only if nobody else has it."""
    # Compared here because SQLite only ignores case for ASCII letters.
    matches = [p for p in db.query(models.Person).order_by(models.Person.id) if _key(p.name) == _key(name)]
    return min(matches, key=lambda p: p.deleted_at is not None, default=None)


def seat(db: Session, person: models.Person, session_id: int | None) -> models.Player:
    """Add a person to a session, picking up their old seat if they left it. Does not commit."""
    person.deleted_at = None
    player = (
        in_context(db.query(models.Player), models.Player.session_id, session_id)
        .filter(models.Player.person_id == person.id)
        .order_by(models.Player.id.desc()).first()
    )
    if player is None:
        player = models.Player(session_id=session_id, person_id=person.id)
        db.add(player)
    elif player.removed_at is None:
        raise HTTPException(400, "Player already exists")
    player.removed_at = None
    player.name, player.color, player.avatar_path = person.name, person.color, person.avatar_path
    return player


def update_person(db: Session, person: models.Person, **changes) -> None:
    """Change name, color or avatar_path in every session, then commit."""
    name = changes.get("name")
    if name is not None:
        other = find_by_name(db, name)
        if other and other.id != person.id and other.deleted_at is None:
            raise HTTPException(400, "Player already exists")
    rows = [person, *db.query(models.Player).filter(models.Player.person_id == person.id)]
    old_avatars = {r.avatar_path for r in rows}
    for row in rows:
        for field, value in changes.items():
            setattr(row, field, value)
    db.commit()
    delete_unused_avatars(db, old_avatars)


def delete_unused_avatars(db: Session, filenames) -> None:
    """Delete avatar files nobody uses any more. Call after committing."""
    for filename in {f for f in filenames if f}:
        used = any(
            db.query(m.id).filter(m.avatar_path == filename).first() for m in (models.Person, models.Player)
        )
        if not used:
            delete_avatar(filename)


def link_players(db: Session) -> None:
    """Give players from before people existed a person, matching by name across sessions."""
    unlinked = db.query(models.Player).filter(models.Player.person_id.is_(None)).order_by(models.Player.id.desc()).all()
    if not unlinked:
        return
    # Two players with one name in the same session are different people.
    taken = {
        (session_id, person_id)
        for session_id, person_id in db.query(models.Player.session_id, models.Player.person_id)
        .filter(models.Player.person_id.is_not(None))
    }
    people = db.query(models.Person).order_by(models.Person.id).all()
    for player in unlinked:
        person = next(
            (p for p in people if _key(p.name) == _key(player.name) and (player.session_id, p.id) not in taken), None,
        )
        if person is None:
            # Newest first, so a person starts with their latest color and photo.
            person = models.Person(name=player.name, color=player.color, avatar_path=player.avatar_path)
            db.add(person)
            db.flush()
            people.append(person)
        player.person_id = person.id
        taken.add((player.session_id, person.id))
    db.commit()
