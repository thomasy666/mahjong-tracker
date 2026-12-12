from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models, schemas
from ..context import context_players, get_active_session_id
from ..database import get_db
from ..people import delete_unused_avatars

router = APIRouter(prefix="/api/people", tags=["people"])


def _round_counts(db: Session) -> dict[int, int]:
    return dict(
        db.query(models.Player.person_id, func.count(models.RoundScore.id))
        .join(models.RoundScore, models.RoundScore.player_id == models.Player.id)
        .group_by(models.Player.person_id).all()
    )


@router.get("", response_model=list[schemas.Person])
def list_people(db: Session = Depends(get_db)):
    """Everyone who ever played, most frequent players first."""
    rounds = _round_counts(db)
    playing = {p.person_id for p in context_players(db, get_active_session_id(db))}
    people = [
        schemas.Person(
            id=p.id, name=p.name, color=p.color, avatar_path=p.avatar_path,
            rounds=rounds.get(p.id, 0), playing=p.id in playing,
        )
        for p in db.query(models.Person)
    ]
    return sorted(people, key=lambda p: (-p.rounds, p.name.casefold()))


@router.delete("/{person_id}")
def delete_person(person_id: int, db: Session = Depends(get_db)):
    """Forget someone added by mistake. Anyone with rounds stays, for the history."""
    person = db.get(models.Person, person_id)
    if not person:
        raise HTTPException(404, "Person not found")
    if _round_counts(db).get(person_id):
        raise HTTPException(409, "This person has played rounds")
    seats = db.query(models.Player).filter(models.Player.person_id == person_id).all()
    if any(s.removed_at is None and s.session_id == get_active_session_id(db) for s in seats):
        raise HTTPException(409, "This person is playing in the current session")
    db.query(models.Round).filter(models.Round.recorder_id.in_([s.id for s in seats])).update(
        {models.Round.recorder_id: None}, synchronize_session=False
    )
    avatars = [person.avatar_path, *(s.avatar_path for s in seats)]
    for row in (*seats, person):
        db.delete(row)
    db.commit()
    delete_unused_avatars(db, avatars)
    return {"ok": True}
