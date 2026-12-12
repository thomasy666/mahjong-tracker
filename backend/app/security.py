"""Admin code storage and verification.

Destructive endpoints require the admin code in the `X-Admin-Code` header,
so the protection holds even for clients that bypass the UI.
"""

import hashlib
import os
import hmac
import secrets
import time
from urllib.parse import unquote
from collections import defaultdict, deque

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from . import models
from .database import get_db

# Used until an admin code has been saved. Set MAHJONG_ADMIN_CODE when deploying.
DEFAULT_ADMIN_CODE = os.getenv("MAHJONG_ADMIN_CODE", "8888")
_HASH_PREFIX = "pbkdf2_sha256"
_ITERATIONS = 200_000

# Simple in-memory brute-force guard: codes are short, so cap failed attempts
# per client address within a sliding window.
MAX_FAILURES = 5
FAILURE_WINDOW_SECONDS = 300
_failures: dict[str, deque[float]] = defaultdict(deque)


def hash_code(code: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", code.encode(), bytes.fromhex(salt), _ITERATIONS)
    return f"{_HASH_PREFIX}${salt}${digest.hex()}"


def _matches(stored: str, code: str) -> bool:
    if stored.startswith(_HASH_PREFIX + "$"):
        _, salt, expected = stored.split("$", 2)
        digest = hashlib.pbkdf2_hmac("sha256", code.encode(), bytes.fromhex(salt), _ITERATIONS)
        return hmac.compare_digest(digest.hex(), expected)
    # Legacy plaintext value from older versions.
    return hmac.compare_digest(stored.encode(), code.encode())


def _get_setting(db: Session) -> models.Setting | None:
    return db.query(models.Setting).filter(models.Setting.key == "admin_code").first()


def set_admin_code(db: Session, code: str) -> None:
    setting = _get_setting(db)
    if setting:
        setting.value = hash_code(code)
    else:
        db.add(models.Setting(key="admin_code", value=hash_code(code)))


def _client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _prune(attempts: deque[float], now: float) -> None:
    while attempts and now - attempts[0] > FAILURE_WINDOW_SECONDS:
        attempts.popleft()


def check_admin_code(db: Session, code: str | None, request: Request) -> None:
    """Raise 401 for a wrong/missing code, 429 after too many failures."""
    key = _client_key(request)
    now = time.monotonic()
    attempts = _failures[key]
    _prune(attempts, now)
    if len(attempts) >= MAX_FAILURES:
        raise HTTPException(429, "Too many failed attempts. Try again in a few minutes.")

    setting = _get_setting(db)
    stored = setting.value if setting else None
    ok = bool(code) and _matches(stored if stored is not None else DEFAULT_ADMIN_CODE, code)
    if not ok:
        attempts.append(now)
        raise HTTPException(401, "Invalid admin code")

    attempts.clear()
    # Upgrade legacy plaintext storage on first successful use.
    if stored is not None and not stored.startswith(_HASH_PREFIX + "$"):
        set_admin_code(db, code)
        db.commit()


def header_code(value: str | None) -> str | None:
    """Clients percent-encode the header so non-ASCII codes survive transport."""
    return unquote(value) if value else None


def require_admin(
    request: Request,
    x_admin_code: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> None:
    """FastAPI dependency for endpoints that always need the admin code."""
    check_admin_code(db, header_code(x_admin_code), request)


# One-time tokens that let the device that just recorded a round undo it
# without the admin code. In memory: after a restart the code is needed.
UNDO_SECONDS = 30
_undo_tokens: dict[int, tuple[str, float]] = {}


def issue_undo_token(round_id: int) -> str:
    now = time.monotonic()
    for rid in [r for r, (_, expires) in _undo_tokens.items() if expires < now]:
        del _undo_tokens[rid]
    token = secrets.token_urlsafe(16)
    _undo_tokens[round_id] = (token, now + UNDO_SECONDS)
    return token


def use_undo_token(round_id: int, token: str | None) -> bool:
    stored = _undo_tokens.get(round_id)
    if not token or not stored:
        return False
    expected, expires = stored
    if time.monotonic() > expires or not hmac.compare_digest(expected.encode(), token.encode()):
        return False
    del _undo_tokens[round_id]
    return True


def reset_failures() -> None:
    """Clear the in-memory counters and tokens (used by tests)."""
    _failures.clear()
    _undo_tokens.clear()
