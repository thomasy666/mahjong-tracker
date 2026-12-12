import os
from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

SQLALCHEMY_DATABASE_URL = os.getenv("MAHJONG_DATABASE_URL", "sqlite:///./mahjong.db")

if SQLALCHEMY_DATABASE_URL.startswith("sqlite:///"):
    db_path = SQLALCHEMY_DATABASE_URL.removeprefix("sqlite:///")
    if db_path and db_path != ":memory:":
        Path(db_path).expanduser().parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Columns added after the first release. `create_all` never alters existing
# tables, so older databases get these added in place on startup.
_ADDED_COLUMNS: dict[str, dict[str, str]] = {
    "players": {"removed_at": "DATETIME", "person_id": "INTEGER"},
    "people": {"deleted_at": "DATETIME"},
    "rounds": {"updated_at": "DATETIME", "events": "JSON"},
}


def init_db() -> None:
    """Create tables, add any missing columns, and drop orphaned rows."""
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table, columns in _ADDED_COLUMNS.items():
            existing = {c["name"] for c in inspector.get_columns(table)}
            for name, ddl_type in columns.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl_type}"))

        # Older versions deleted rounds/sessions without cascading, leaving
        # scores for missing rounds and players for missing sessions behind.
        conn.execute(text(
            "DELETE FROM round_scores WHERE round_id NOT IN (SELECT id FROM rounds)"
        ))
        conn.execute(text(
            "DELETE FROM players WHERE session_id IS NOT NULL "
            "AND session_id NOT IN (SELECT id FROM sessions) "
            "AND id NOT IN (SELECT player_id FROM round_scores)"
        ))

    from .people import link_players  # imports this module

    with SessionLocal() as db:
        link_players(db)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
