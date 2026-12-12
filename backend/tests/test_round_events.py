"""Wins are stored with a round, for statistics."""

ADMIN = {"X-Admin-Code": "8888"}


def _setup(client):
    client.post("/api/sessions", json={"name": "Night 1"})
    return [client.post("/api/players", json={"name": n, "color": "#112233"}).json()["id"] for n in "AB"]


def _win(player, source, points=8):
    return {"kind": "win", "player": player, "source": source, "points": points,
            "hands": [{"id": "flower", "name": "", "count": 2}]}


def _body(a, b, events=None, points=8):
    return {"scores": [{"player_id": a, "delta": points}, {"player_id": b, "delta": -points}], "events": events}


def test_wins_are_returned_with_the_round(client):
    a, b = _setup(client)
    assert client.post("/api/rounds", json=_body(a, b, [_win(a, b)])).status_code == 200
    client.post("/api/rounds", json=_body(a, b))
    typed, won = client.get("/api/rounds").json()
    assert typed["events"] is None
    assert won["events"] == [_win(a, b)]


def test_impossible_wins_are_rejected(client):
    a, b = _setup(client)
    for events in ([_win(a, a)], [_win(a, 999)], [_win(a, "all"), _win(a, b)]):
        assert client.post("/api/rounds", json=_body(a, b, events)).status_code == 400


def test_correcting_scores_drops_the_wins(client):
    a, b = _setup(client)
    rid = client.post("/api/rounds", json=_body(a, b, [_win(a, b)])).json()["id"]
    same, changed = _body(a, b), _body(a, b, points=4)
    assert client.put(f"/api/rounds/{rid}", json=same, headers=ADMIN).json()["events"] == [_win(a, b)]
    assert client.put(f"/api/rounds/{rid}", json=changed, headers=ADMIN).json()["events"] is None
