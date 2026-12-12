"""Undo without the code, correcting rounds, and starting the next session."""

from pathlib import Path

from app import security
from app.avatars import AVATARS_DIR

ADMIN = {"X-Admin-Code": "8888"}
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def _setup(client):
    client.post("/api/sessions", json={"name": "Night 1"})
    a = client.post("/api/players", json={"name": "A", "color": "#112233"}).json()["id"]
    b = client.post("/api/players", json={"name": "B", "color": "#445566"}).json()["id"]
    return a, b


def _record(client, a, b, points=8):
    body = {"scores": [{"player_id": a, "delta": points}, {"player_id": b, "delta": -points}]}
    return client.post("/api/rounds", json=body).json()


def _revision(client):
    return client.get("/api/sessions/active").json()["revision"]


def test_recording_device_can_undo_without_code(client):
    a, b = _setup(client)
    r = _record(client, a, b)
    url = f"/api/rounds/{r['id']}"
    assert client.delete(url).status_code == 401
    assert client.delete(url, headers={"X-Undo-Token": "wrong"}).status_code == 401
    assert client.delete(url, headers={"X-Undo-Token": r["undo_token"]}).status_code == 200
    assert client.get("/api/rounds").json() == []


def test_undo_token_expires_and_is_per_round(client, monkeypatch):
    a, b = _setup(client)
    first, second = _record(client, a, b), _record(client, a, b)
    url = f"/api/rounds/{first['id']}"
    assert client.delete(url, headers={"X-Undo-Token": second["undo_token"]}).status_code == 401

    now = security.time.monotonic()
    monkeypatch.setattr(security.time, "monotonic", lambda: now + security.UNDO_SECONDS + 1)
    assert client.delete(url, headers={"X-Undo-Token": first["undo_token"]}).status_code == 401


def test_undo_token_is_not_listed(client):
    a, b = _setup(client)
    _record(client, a, b)
    assert "undo_token" not in client.get("/api/rounds").json()[0]


def test_round_can_be_corrected_with_code(client, db_session):
    from app.models import RoundScore

    a, b = _setup(client)
    r = _record(client, a, b)
    _record(client, a, b)
    url = f"/api/rounds/{r['id']}"
    fixed = {"scores": [{"player_id": a, "delta": -4}, {"player_id": b, "delta": 4}]}
    assert client.put(url, json=fixed).status_code == 401

    res = client.put(url, json=fixed, headers=ADMIN)
    assert res.status_code == 200
    assert res.json()["number"] == 1
    assert {p["name"]: p["score"] for p in client.get("/api/players").json()} == {"A": 4, "B": -4}
    assert db_session.query(RoundScore).count() == 4

    uneven = {"scores": [{"player_id": a, "delta": 5}, {"player_id": b, "delta": 4}]}
    assert client.put(url, json=uneven, headers=ADMIN).status_code == 400
    stranger = {"scores": [{"player_id": a, "delta": 5}, {"player_id": 999, "delta": -5}]}
    assert client.put(url, json=stranger, headers=ADMIN).status_code == 400


def test_removed_player_can_only_be_corrected_in_their_rounds(client):
    a, b = _setup(client)
    c = client.post("/api/players", json={"name": "C", "color": "#778899"}).json()["id"]
    played = _record(client, a, c)
    other = _record(client, a, b)
    client.delete(f"/api/players/{c}", headers=ADMIN)
    body = {"scores": [{"player_id": a, "delta": 2}, {"player_id": c, "delta": -2}]}
    assert client.put(f"/api/rounds/{played['id']}", json=body, headers=ADMIN).status_code == 200
    assert client.put(f"/api/rounds/{other['id']}", json=body, headers=ADMIN).status_code == 400


def test_revision_changes_on_add_and_correction(client):
    a, b = _setup(client)
    empty = _revision(client)
    r = _record(client, a, b)
    added = _revision(client)
    body = {"scores": [{"player_id": a, "delta": 2}, {"player_id": b, "delta": -2}]}
    client.put(f"/api/rounds/{r['id']}", json=body, headers=ADMIN)
    assert len({empty, added, _revision(client)}) == 3


def test_new_session_can_keep_players(client):
    a, b = _setup(client)
    client.post(f"/api/players/{a}/avatar", files={"file": ("a.png", PNG, "image/png")})
    _record(client, a, b)
    old = client.get("/api/sessions/active").json()["id"]

    client.post("/api/sessions", json={"name": "Night 2", "copy_players": True})
    players = client.get("/api/players").json()
    assert [(p["name"], p["color"], p["score"]) for p in players] == [("A", "#112233", 0), ("B", "#445566", 0)]

    # The photo is a separate file: deleting the old session leaves it alone.
    client.delete(f"/api/sessions/{old}", headers=ADMIN)
    assert (Path(AVATARS_DIR) / players[0]["avatar_path"]).exists()

    client.post("/api/sessions", json={"name": "Empty"})
    assert client.get("/api/players").json() == []
