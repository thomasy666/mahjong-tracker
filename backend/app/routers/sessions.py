from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session as DBSession

from .. import models, schemas
from ..avatars import delete_avatar
from ..context import context_players, delete_context_rounds, delete_players
from ..database import get_db
from ..security import check_admin_code, header_code

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


def _round_counts(db: DBSession) -> dict[int, int]:
    rows = (
        db.query(models.Round.session_id, func.count(models.Round.id))
        .filter(models.Round.session_id.is_not(None))
        .group_by(models.Round.session_id)
        .all()
    )
    return dict(rows)


def _to_schema(s: models.Session, round_count: int) -> schemas.Session:
    return schemas.Session(
        id=s.id, name=s.name, created_at=s.created_at, is_active=s.is_active, round_count=round_count,
    )


def _round_count(db: DBSession, session_id: int) -> int:
    return db.query(func.count(models.Round.id)).filter(models.Round.session_id == session_id).scalar()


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
    counts = _round_counts(db)
    sessions = db.query(models.Session).order_by(models.Session.created_at.desc(), models.Session.id.desc()).all()
    return [_to_schema(s, counts.get(s.id, 0)) for s in sessions]


@router.get("/active", response_model=schemas.Session | None)
def get_active_session(db: DBSession = Depends(get_db)):
    session = db.query(models.Session).filter(models.Session.is_active.is_(True)).first()
    if not session:
        return None
    return _to_schema(session, _round_count(db, session.id))


@router.post("", response_model=schemas.Session)
def create_session(data: schemas.SessionCreate, db: DBSession = Depends(get_db)):
    session = models.Session(name=data.name, is_active=False)
    db.add(session)
    db.flush()
    _activate(db, session)
    db.commit()
    db.refresh(session)
    return _to_schema(session, 0)


@router.post("/{session_id}/load", response_model=schemas.Session)
def load_session(session_id: int, db: DBSession = Depends(get_db)):
    session = _get_session(db, session_id)
    _activate(db, session)
    db.commit()
    db.refresh(session)
    return _to_schema(session, _round_count(db, session.id))


@router.patch("/{session_id}", response_model=schemas.Session)
def rename_session(session_id: int, data: schemas.SessionUpdate, db: DBSession = Depends(get_db)):
    session = _get_session(db, session_id)
    session.name = data.name
    db.commit()
    db.refresh(session)
    return _to_schema(session, _round_count(db, session.id))


@router.delete("/{session_id}")
def delete_session(
    session_id: int,
    request: Request,
    x_admin_code: str | None = Header(default=None),
    db: DBSession = Depends(get_db),
):
    """Delete a session with its rounds and players. Needs the admin code if it has rounds."""
    session = _get_session(db, session_id)
    if _round_count(db, session.id) > 0:
        check_admin_code(db, header_code(x_admin_code), request)
    delete_context_rounds(db, session.id)
    avatars = delete_players(db, context_players(db, session.id, include_removed=True))
    db.delete(session)
    db.commit()
    for filename in avatars:
        delete_avatar(filename)
    return {"ok": True}
