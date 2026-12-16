from collections import Counter, defaultdict

from fastapi import APIRouter, Depends
from sqlalchemy import case, func
from sqlalchemy.orm import Session, selectinload

from .. import facts, live, models, schemas
from ..context import (
    context_players, delete_context_rounds, delete_players, get_active_session_id, player_aggregates,
)
from ..database import get_db
from ..people import delete_unused_avatars
from ..security import require_admin
from .rounds import clear_draft

router = APIRouter(prefix="/api/game", tags=["game"])


def _players_with_aggregates(db: Session):
    """Active players plus removed players who still have rounds here."""
    session_id = get_active_session_id(db)
    aggregates = player_aggregates(db, session_id)
    players = [
        p for p in context_players(db, session_id, include_removed=True)
        if p.removed_at is None or p.id in aggregates
    ]
    return players, aggregates


@router.get("/standings", response_model=list[schemas.Standing])
def get_standings(db: Session = Depends(get_db)):
    players, aggregates = _players_with_aggregates(db)
    standings = [
        schemas.Standing(
            id=p.id, name=p.name, color=p.color, avatar_path=p.avatar_path,
            score=aggregates.get(p.id, {}).get("total", 0),
            removed=p.removed_at is not None,
        )
        for p in players
    ]
    standings.sort(key=lambda s: s.score, reverse=True)
    return standings


@router.get("/statistics", response_model=list[schemas.Statistic])
def get_statistics(db: Session = Depends(get_db)):
    players, aggregates = _players_with_aggregates(db)
    stats = []
    for p in players:
        agg = aggregates.get(p.id)
        if not agg:
            continue
        stats.append(schemas.Statistic(
            id=p.id, name=p.name, color=p.color, removed=p.removed_at is not None,
            rounds=agg["rounds"],
            win_rate=round(agg["wins"] / agg["rounds"] * 100, 1),
            avg=round(agg["total"] / agg["rounds"], 1),
            best=agg["best"], worst=agg["worst"],
        ))
    stats.sort(key=lambda s: s.win_rate, reverse=True)
    return stats


@router.get("/all-time", response_model=schemas.AllTimeStatistics)
def get_all_time_statistics(db: Session = Depends(get_db)):
    """Everyone's results across all sessions."""
    delta = models.RoundScore.delta
    rows = (
        db.query(
            models.Person, func.count(delta), func.sum(delta), func.sum(case((delta > 0, 1), else_=0)),
            func.max(delta), func.min(delta),
            # One seat per session, so seats with scores are sessions played.
            func.count(func.distinct(models.Player.id)),
        )
        .join(models.Player, models.Player.person_id == models.Person.id)
        .join(models.RoundScore, models.RoundScore.player_id == models.Player.id)
        .filter(models.Person.deleted_at.is_(None))
        .group_by(models.Person.id).all()
    )
    people = [
        schemas.AllTimePerson(
            id=p.id, name=p.name, color=p.color, rounds=rounds, total=total, sessions=sessions,
            avatar_path=p.avatar_path,
            win_rate=round(wins / rounds * 100, 1), avg=round(total / rounds, 1), best=best, worst=worst,
        )
        for p, rounds, total, wins, best, worst, sessions in rows
    ]
    people.sort(key=lambda p: (-p.total, p.name))

    person_of, seats = {}, defaultdict(list)
    for player_id, person_id, session_id in db.query(
        models.Player.id, models.Player.person_id, models.Player.session_id
    ):
        person_of[player_id] = person_id
        seats[session_id].append(player_id)
    shown = {p.id for p in people}
    names = dict(db.query(models.Session.id, models.Session.name))
    numbers: Counter[int | None] = Counter()
    rounds = []
    for r in db.query(models.Round).options(selectinload(models.Round.scores)).order_by(models.Round.id):
        numbers[r.session_id] += 1
        paid = facts.paid_rows(facts.round_transfers(r, seats[r.session_id]))
        rounds.append(schemas.AllTimeRound(
            id=r.id, number=numbers[r.session_id], session_id=r.session_id, session_name=names.get(r.session_id),
            scores=[
                {"player_id": person_of[s.player_id], "delta": s.delta}
                for s in r.scores if person_of[s.player_id] in shown
            ],
            events=[
                {**e, "player": person_of[e["player"]], "source": person_of.get(e["source"], "all")}
                for e in r.events if person_of.get(e["player"]) in shown
            ] if r.events else None,
            paid=[
                {"payer": person_of[p["payer"]], "receiver": person_of[p["receiver"]], "points": p["points"]}
                for p in paid if {person_of[p["payer"]], person_of[p["receiver"]]} <= shown
            ],
        ))
    return schemas.AllTimeStatistics(people=people, rounds=rounds)


@router.post("/reset", dependencies=[Depends(require_admin)])
def reset_game(db: Session = Depends(get_db)):
    """Delete every round in the active context (players are kept)."""
    session_id = get_active_session_id(db)
    delete_context_rounds(db, session_id)
    # Removed players only lingered for their history; with it gone, drop them.
    removed = [p for p in context_players(db, session_id, include_removed=True) if p.removed_at is not None]
    avatars = delete_players(db, removed)
    clear_draft(db, session_id)
    db.commit()
    live.notify("game")
    delete_unused_avatars(db, avatars)
    return {"ok": True}
