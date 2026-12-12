"""Connection to the AI service: any OpenAI-compatible chat API.

Set up with MAHJONG_AI_KEY in the environment or in .env at the project root.
The key never leaves the server.
"""

import json
import logging
import os
import time
import uuid
from collections import deque
from collections.abc import Iterator
from contextlib import closing
from itertools import chain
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

# Far more than a game night needs; only stops a fault from calling without end.
MAX_CALLS_PER_HOUR = 1000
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


def stream(system: str, messages: list[dict], think: bool = False) -> Iterator[str]:
    """The answer, piece by piece as it is written.

    Waits for the first piece, so a failure raises an HTTPException with a
    readable message instead of breaking off a response that already started.
    Thinking first is more careful but adds a long silent wait.
    """
    pieces = _pieces([{"role": "system", "content": system}, *messages], think)
    try:
        first = next(pieces)
    except httpx.HTTPError as e:
        log.warning("AI service unreachable: %r", e)
        raise HTTPException(502, "Could not reach the AI service. Try again.") from e
    return chain([first], pieces)


def complete(system: str, user: str, think: bool = False) -> str:
    """One question, one whole answer."""
    try:
        return "".join(stream(system, [{"role": "user", "content": user}], think)).strip()
    except httpx.HTTPError as e:
        log.warning("AI answer broke off: %r", e)
        raise HTTPException(502, "Could not reach the AI service. Try again.") from e


def _pieces(messages: list[dict], think: bool) -> Iterator[str]:
    key = _setting("MAHJONG_AI_KEY")
    if not key:
        raise HTTPException(503, "The AI is not set up yet.")
    _count_call()
    url = _setting("MAHJONG_AI_URL", DEFAULT_URL).rstrip("/") + "/chat/completions"
    models = [m.strip() for m in _setting("MAHJONG_AI_MODEL", DEFAULT_MODELS).split(",") if m.strip()]
    headers = {
        "Authorization": f"Bearer {key}",
        "User-Agent": USER_AGENT,
        # The whole conversation is sent every time, so each call is its own session.
        "x-opencode-session": str(uuid.uuid4()),
    }
    status = None
    with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
        for model in models:
            # Leaves room for models that think before they answer.
            body = {"model": model, "messages": messages, "max_tokens": 4000, "stream": True}
            if not think:
                body["thinking"] = {"type": "disabled"}
            res = client.send(client.build_request("POST", url, headers=headers, json=body), stream=True)
            if res.status_code == 400 and body.pop("thinking", None):
                # Other services may not know that option.
                res.close()
                res = client.send(client.build_request("POST", url, headers=headers, json=body), stream=True)
            with closing(res):
                status = res.status_code
                if status == 401:
                    raise HTTPException(502, "The AI service did not accept the key.")
                if res.is_success:
                    answered = False
                    for piece in filter(None, map(_piece, res.iter_lines())):
                        answered = True
                        yield piece
                    if answered:
                        return
                    log.warning("AI model %s gave an empty answer", model)
                else:
                    log.warning("AI model %s failed: HTTP %s %s", model, status, res.read()[:300])
    if status == 403:
        # Wrong plan, or a model that the account's privacy regions leave out.
        raise HTTPException(502, "The AI service refused. Check the plan and privacy regions of the account.")
    if status == 429:
        raise HTTPException(429, "The AI plan's limit is used up for now. Try again later.")
    raise HTTPException(502, "The AI service is not available right now. Try again later.")


def _piece(line: str) -> str:
    """The text in one line of the event stream; empty for anything else."""
    if not line.startswith("data:"):
        return ""
    try:
        return json.loads(line[5:])["choices"][0]["delta"].get("content") or ""
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        return ""


def reset_calls() -> None:
    """Clear the hourly counter (used by tests)."""
    _calls.clear()
