from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session as DBSession

from .. import live, models, schemas
from ..context import context_players, delete_context_rounds, delete_players
from ..database import get_db
from ..people import delete_unused_avatars, seat
from ..security import check_admin_code, header_code
from .rounds import clear_draft

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


def _round_stats(db: DBSession, session_id: int | None = None) -> dict[int, tuple[int, str]]:
    """{session_id: (round count, revision)}; sessions without rounds are absent.

    The revision covers additions, deletions and corrections. created_at is
    included because SQLite can reuse the id of a deleted latest round.
    """
    query = db.query(
        models.Round.session_id,
        func.count(models.Round.id),
        func.max(models.Round.id),
        func.max(models.Round.created_at),
        func.max(models.Round.updated_at),
    ).filter(models.Round.session_id.is_not(None))
    if session_id is not None:
        query = query.filter(models.Round.session_id == session_id)
    return {
        sid: (count, f"{count}-{last_id}-{created}-{updated}")
        for sid, count, last_id, created, updated in query.group_by(models.Round.session_id)
    }


def _to_schema(s: models.Session, stats: dict[int, tuple[int, str]]) -> schemas.Session:
    count, revision = stats.get(s.id, (0, ""))
    return schemas.Session(
        id=s.id, name=s.name, created_at=s.created_at, is_active=s.is_active,
        round_count=count, revision=revision,
    )


def _get_session(db: DBSession, session_id: int) -> models.Session:
    session = db.query(models.Session).filter(models.Session.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


def _activate(db: DBSession, session: models.Session) -> None:
    db.query(models.Session).filter(models.Session.id != session.id).update(
        {models.Session.is_active: False}, synchronize_session=False
    )
    session.is_active = True


@router.get("", response_model=list[schemas.Session])
def list_sessions(db: DBSession = Depends(get_db)):
    stats = _round_stats(db)
    sessions = db.query(models.Session).order_by(models.Session.created_at.desc(), models.Session.id.desc()).all()
    return [_to_schema(s, stats) for s in sessions]


@router.get("/active", response_model=schemas.Session | None)
def get_active_session(db: DBSession = Depends(get_db)):
    session = db.query(models.Session).filter(models.Session.is_active.is_(True)).first()
    if not session:
        return None
    return _to_schema(session, _round_stats(db, session.id))


@router.post("", response_model=schemas.Session)
def create_session(data: schemas.SessionCreate, db: DBSession = Depends(get_db)):
    person_ids = list(dict.fromkeys(data.person_ids))
    people = {p.id: p for p in db.query(models.Person).filter(models.Person.id.in_(person_ids), models.Person.deleted_at.is_(None))}
    if len(people) != len(person_ids):
        raise HTTPException(400, "Person not found")
    session = models.Session(name=data.name, is_active=False)
    db.add(session)
    db.flush()
    for person_id in person_ids:
        seat(db, people[person_id], session.id)
    _activate(db, session)
    db.commit()
    live.notify("game")
    db.refresh(session)
    return _to_schema(session, {})


@router.post("/{session_id}/load", response_model=schemas.Session)
def load_session(session_id: int, db: DBSession = Depends(get_db)):
    session = _get_session(db, session_id)
    _activate(db, session)
    db.commit()
    live.notify("game")
    db.refresh(session)
    return _to_schema(session, _round_stats(db, session.id))


@router.patch("/{session_id}", response_model=schemas.Session)
def rename_session(session_id: int, data: schemas.SessionUpdate, db: DBSession = Depends(get_db)):
    session = _get_session(db, session_id)
    session.name = data.name
    db.commit()
    live.notify("game")
    db.refresh(session)
    return _to_schema(session, _round_stats(db, session.id))


@router.delete("/{session_id}")
def delete_session(
    session_id: int,
    request: Request,
    x_admin_code: str | None = Header(default=None),
    db: DBSession = Depends(get_db),
):
    """Delete a session with its rounds and players. Needs the admin code if it has rounds."""
    session = _get_session(db, session_id)
    if _round_stats(db, session.id):
        check_admin_code(db, header_code(x_admin_code), request)
    delete_context_rounds(db, session.id)
    avatars = delete_players(db, context_players(db, session.id, include_removed=True))
    clear_draft(db, session.id)
    db.delete(session)
    db.commit()
    live.notify("game")
    delete_unused_avatars(db, avatars)
    return {"ok": True}
