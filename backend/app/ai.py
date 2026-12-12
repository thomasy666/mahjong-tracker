"""Connection to the AI service: any OpenAI-compatible chat API.

Set up with MAHJONG_AI_KEY in the environment or in .env at the project root.
The key never leaves the server.
"""

import logging
import os
import time
import uuid
from collections import deque
from pathlib import Path

import httpx
from dotenv import dotenv_values
from fastapi import HTTPException

log = logging.getLogger("uvicorn.error")

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
DEFAULT_URL = "https://opencode.ai/inference/go/openai/v1"
# Tried in order, because a model is sometimes unavailable for a while.
DEFAULT_MODELS = "deepseek-v4.1-flash,deepseek-v4-pro"
# OpenCode asks clients to name themselves and send a session id per conversation.
USER_AGENT = "home-score-app/1.0"
TIMEOUT_SECONDS = 60

# Caps the cost if something goes wrong, for all devices together.
MAX_CALLS_PER_HOUR = 60
_calls: deque[float] = deque()


def _setting(name: str, default: str = "") -> str:
    # The file is read each time, so adding a key needs no restart.
    return (os.getenv(name) or dotenv_values(ENV_FILE).get(name) or default).strip()


def enabled() -> bool:
    return bool(_setting("MAHJONG_AI_KEY"))


def _count_call() -> None:
    now = time.monotonic()
    while _calls and now - _calls[0] > 3600:
        _calls.popleft()
    if len(_calls) >= MAX_CALLS_PER_HOUR:
        raise HTTPException(429, "The AI was used a lot this hour. Try again later.")
    _calls.append(now)


def complete(system: str, user: str) -> str:
    """One question, one answer. Raises an HTTPException with a readable message."""
    key = _setting("MAHJONG_AI_KEY")
    if not key:
        raise HTTPException(503, "The AI is not set up yet.")
    _count_call()
    url = _setting("MAHJONG_AI_URL", DEFAULT_URL).rstrip("/") + "/chat/completions"
    models = [m.strip() for m in _setting("MAHJONG_AI_MODEL", DEFAULT_MODELS).split(",") if m.strip()]
    headers = {
        "Authorization": f"Bearer {key}",
        "User-Agent": USER_AGENT,
        # Every call stands alone, so each is its own conversation.
        "x-opencode-session": str(uuid.uuid4()),
    }
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
            for model in models:
                res = client.post(
                    url, headers=headers,
                    # Leaves room for models that think before they answer.
                    json={"model": model, "messages": messages, "max_tokens": 4000},
                )
                if res.status_code == 401:
                    raise HTTPException(502, "The AI service did not accept the key.")
                if res.is_success:
                    text = _text(res)
                    if text:
                        return text
                log.warning("AI model %s failed: HTTP %s %s", model, res.status_code, res.text[:300])
    except httpx.HTTPError as e:
        log.warning("AI service unreachable: %r", e)
        raise HTTPException(502, "Could not reach the AI service. Try again.") from e
    if res.status_code == 403:
        # Wrong plan, or a model that the account's privacy regions leave out.
        raise HTTPException(502, "The AI service refused. Check the plan and privacy regions of the account.")
    if res.status_code == 429:
        raise HTTPException(429, "The AI plan's limit is used up for now. Try again later.")
    raise HTTPException(502, "The AI service is not available right now. Try again later.")


def _text(res: httpx.Response) -> str:
    try:
        return (res.json()["choices"][0]["message"]["content"] or "").strip()
    except (ValueError, KeyError, IndexError, TypeError):
        return ""


def reset_calls() -> None:
    """Clear the hourly counter (used by tests)."""
    _calls.clear()
