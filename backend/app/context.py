"""Helpers for the "current context": the active session, or the legacy
no-session mode where `session_id IS NULL`."""

from sqlalchemy import case, func
from sqlalchemy.orm import Query, Session

from . import models


def get_active_session_id(db: Session) -> int | None:
    row = db.query(models.Session.id).filter(models.Session.is_active.is_(True)).first()
    return row[0] if row else None


def in_context(query: Query, column, session_id: int | None) -> Query:
    """Filter `query` so `column` matches the given session context."""
    if session_id is None:
        return query.filter(column.is_(None))
    return query.filter(column == session_id)


def context_players(db: Session, session_id: int | None, include_removed: bool = False) -> list[models.Player]:
    query = in_context(db.query(models.Player), models.Player.session_id, session_id)
    if not include_removed:
        query = query.filter(models.Player.removed_at.is_(None))
    return query.order_by(models.Player.id).all()


def player_aggregates(db: Session, session_id: int | None) -> dict[int, dict]:
    """Per-player score aggregates for the context, in a single query.

    Returns {player_id: {total, rounds, wins, best, worst}} for players that
    have at least one score in this context.
    """
    query = db.query(
        models.RoundScore.player_id,
        func.sum(models.RoundScore.delta),
        func.count(models.RoundScore.id),
        func.sum(case((models.RoundScore.delta > 0, 1), else_=0)),
        func.max(models.RoundScore.delta),
        func.min(models.RoundScore.delta),
    ).join(models.Round, models.RoundScore.round_id == models.Round.id)
    query = in_context(query, models.Round.session_id, session_id)
    rows = query.group_by(models.RoundScore.player_id).all()
    return {
        pid: {"total": total, "rounds": rounds, "wins": wins, "best": best, "worst": worst}
        for pid, total, rounds, wins, best, worst in rows
    }


def player_total(db: Session, player_id: int, session_id: int | None) -> int:
    query = db.query(func.coalesce(func.sum(models.RoundScore.delta), 0)).join(
        models.Round, models.RoundScore.round_id == models.Round.id
    ).filter(models.RoundScore.player_id == player_id)
    return in_context(query, models.Round.session_id, session_id).scalar()


def delete_context_rounds(db: Session, session_id: int | None) -> None:
    """Delete every round (and its scores) in a context. Does not commit."""
    round_ids = [rid for (rid,) in in_context(db.query(models.Round.id), models.Round.session_id, session_id)]
    if round_ids:
        db.query(models.RoundScore).filter(models.RoundScore.round_id.in_(round_ids)).delete(synchronize_session=False)
        db.query(models.Round).filter(models.Round.id.in_(round_ids)).delete(synchronize_session=False)


def delete_players(db: Session, players: list[models.Player]) -> list[str]:
    """Delete player rows; returns their avatar filenames for cleanup after commit."""
    avatars = [p.avatar_path for p in players if p.avatar_path]
    for p in players:
        db.delete(p)
    return avatars


def has_history(db: Session, player_id: int) -> bool:
    return db.query(models.RoundScore.id).filter(models.RoundScore.player_id == player_id).first() is not None
