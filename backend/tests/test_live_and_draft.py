import asyncio
import json

from app import live, models

ADMIN = {"X-Admin-Code": "8888"}


def _setup(client, name="Night 1"):
    client.post("/api/sessions", json={"name": name})
    return [client.post("/api/players", json={"name": n, "color": "#112233"}).json()["id"] for n in "AB"]


def _win(player, source, points=8):
    return {"kind": "win", "player": player, "source": source, "points": points, "hands": []}


def _draft(client):
    return client.get("/api/rounds/draft")


def test_draft_round_trip_and_validation(client):
    a, b = _setup(client)
    events = [_win(a, b), _win(b, "all", 4)]
    assert _draft(client).json() == []

    saved = client.put("/api/rounds/draft", json={"events": events})
    assert saved.status_code == 200
    assert saved.json() == events
    assert _draft(client).json() == events

    assert client.put("/api/rounds/draft", json={"events": []}).status_code == 200
    assert _draft(client).json() == []


def test_draft_rejects_impossible_events(client):
    a, b = _setup(client)
    bad_events = [
        [_win(a, b), _win(a, "all")],  # duplicate winner
        [_win(a, a)],  # self payment
        [_win(a, 999)],  # unknown player
        [_win(999, "all")],  # unknown winner
    ]
    for events in bad_events:
        assert client.put("/api/rounds/draft", json={"events": events}).status_code == 400
    assert _draft(client).json() == []


def test_drafts_are_isolated_between_sessions_and_legacy(client, db_session):
    # Legacy no-session draft first.
    legacy = [client.post("/api/players", json={"name": n, "color": "#112233"}).json()["id"] for n in "AB"]
    legacy_events = [_win(legacy[0], "all")]
    assert client.put("/api/rounds/draft", json={"events": legacy_events}).status_code == 200

    # A new session starts empty and keeps its own draft.
    client.post("/api/sessions", json={"name": "Night 1"})
    first = [client.post("/api/players", json={"name": n, "color": "#112233"}).json()["id"] for n in "CD"]
    assert _draft(client).json() == []
    first_events = [_win(first[0], first[1])]
    assert client.put("/api/rounds/draft", json={"events": first_events}).status_code == 200

    # Another session still starts empty.
    client.post("/api/sessions", json={"name": "Night 2"})
    second = [client.post("/api/players", json={"name": n, "color": "#112233"}).json()["id"] for n in "EF"]
    assert _draft(client).json() == []
    second_events = [_win(second[1], "all")]
    assert client.put("/api/rounds/draft", json={"events": second_events}).status_code == 200

    assert _draft(client).json() == second_events
    client.post("/api/sessions/1/load")
    assert _draft(client).json() == first_events

    # The legacy draft is still there when no session is active.
    db_session.query(models.Session).update({models.Session.is_active: False})
    db_session.commit()
    assert _draft(client).json() == legacy_events


def test_draft_filters_events_for_removed_players(client):
    a, b = _setup(client)
    payment = {"kind": "payment", "player": b, "source": a, "points": 4, "hands": []}
    events = [_win(a, "all"), payment]
    assert client.put("/api/rounds/draft", json={"events": events}).status_code == 200
    assert client.delete(f"/api/players/{b}").status_code == 200
    assert _draft(client).json() == [_win(a, "all")]


def test_draft_cleared_when_round_is_created(client):
    a, b = _setup(client)
    client.put("/api/rounds/draft", json={"events": [_win(a, b)]})
    body = {"scores": [{"player_id": a, "delta": 8}, {"player_id": b, "delta": -8}], "events": [_win(a, b)]}
    assert client.post("/api/rounds", json=body).status_code == 200
    assert _draft(client).json() == []


def test_draft_cleared_on_game_reset(client):
    a, b = _setup(client)
    body = {"scores": [{"player_id": a, "delta": 8}, {"player_id": b, "delta": -8}]}
    assert client.post("/api/rounds", json=body).status_code == 200
    client.put("/api/rounds/draft", json={"events": [_win(a, b)]})
    assert client.post("/api/game/reset", headers=ADMIN).status_code == 200
    assert _draft(client).json() == []


def test_draft_cleared_on_session_deletion(client, db_session):
    a, b = _setup(client)
    session_id = client.get("/api/sessions/active").json()["id"]
    assert client.put("/api/rounds/draft", json={"events": [_win(a, b)]}).status_code == 200
    assert client.delete(f"/api/sessions/{session_id}").status_code == 200
    setting = db_session.get(models.Setting, "draft_rounds")
    if setting is not None:
        assert str(session_id) not in json.loads(setting.value)


def _receive_after(client, action, expected):
    async def run():
        stream = live.subscribe()
        assert await stream.__anext__() == ": connected\n\n"
        action()
        message = await asyncio.wait_for(stream.__anext__(), timeout=2)
        await stream.aclose()
        assert message == f"data: {expected}\n\n"

    asyncio.run(run())


def test_subscribe_starts_with_connected_and_receives_draft(client):
    a, b = _setup(client)
    _receive_after(client, lambda: client.put("/api/rounds/draft", json={"events": [_win(a, b)]}), "draft")


def test_subscribe_receives_game_notifications(client):
    _receive_after(
        client,
        lambda: client.post("/api/players", json={"name": "C", "color": "#112233"}),
        "game",
    )


def test_subscribe_receives_rules_notifications(client):
    rules = client.get("/api/rules").json()
    rules["base"] = 2
    _receive_after(client, lambda: client.put("/api/rules", json=rules), "rules")


def test_subscribe_sends_heartbeats(client, monkeypatch):
    monkeypatch.setattr(live, "HEARTBEAT_SECONDS", 0.01)

    async def run():
        stream = live.subscribe()
        assert await stream.__anext__() == ": connected\n\n"
        assert await asyncio.wait_for(stream.__anext__(), timeout=2) == ": ping\n\n"
        await stream.aclose()

    asyncio.run(run())


def test_notify_before_any_subscriber_is_harmless(client):
    live.notify("draft")
    live.reset()
