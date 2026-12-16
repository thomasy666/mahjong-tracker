import os
import shutil
import tempfile
from pathlib import Path

# Point the app at a throwaway database BEFORE importing anything from `app`,
# so test collection never creates or touches the developer's mahjong.db.
_TEST_DIR = tempfile.mkdtemp(prefix="mahjong-test-")
os.environ["MAHJONG_DATABASE_URL"] = f"sqlite:///{Path(_TEST_DIR) / 'test.db'}"
os.environ["MAHJONG_AVATARS_DIR"] = str(Path(_TEST_DIR) / "avatars")

import pytest
from fastapi.testclient import TestClient

from app.database import Base, engine, SessionLocal
from app.live import reset as reset_live
from app.main import app
from app.security import reset_failures


@pytest.fixture()
def client():
    # Recreate tables for each test so they start from a clean slate.
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    reset_failures()
    reset_live()

    with TestClient(app) as c:
        yield c

    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def db_session():
    """Direct ORM session on the same temporary database (for seeding/assertions)."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(scope="session", autouse=True)
def _cleanup_test_dir():
    yield
    shutil.rmtree(_TEST_DIR, ignore_errors=True)
