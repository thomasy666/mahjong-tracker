from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import schemas
from ..avatars import delete_avatar
from ..context import (
    context_players, delete_context_rounds, delete_players, get_active_session_id, player_aggregates,
)
from ..database import get_db
from ..security import require_admin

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


@router.post("/reset", dependencies=[Depends(require_admin)])
def reset_game(db: Session = Depends(get_db)):
    """Delete every round in the active context (players are kept)."""
    session_id = get_active_session_id(db)
    delete_context_rounds(db, session_id)
    # Removed players only lingered for their history; with it gone, drop them.
    removed = [p for p in context_players(db, session_id, include_removed=True) if p.removed_at is not None]
    avatars = delete_players(db, removed)
    db.commit()
    for filename in avatars:
        delete_avatar(filename)
    return {"ok": True}
