"""Statistics for each person across every session."""

ADMIN = {"X-Admin-Code": "8888"}


def _win(player, source, points):
    return {"kind": "win", "player": player, "source": source, "points": points, "hands": []}


def _night(client, name, points, winner, loser):
    client.post("/api/sessions", json={"name": name})
    w, l = (client.post("/api/players", json={"name": n}).json() for n in (winner, loser))
    client.post("/api/rounds", json={
        "scores": [{"player_id": w["id"], "delta": points}, {"player_id": l["id"], "delta": -points}],
        "events": [_win(w["id"], l["id"], points)],
    })
    return w, l


def test_results_add_up_across_sessions(client):
    ben, ann = _night(client, "Night 1", 5, "Ben", "Ann")
    _night(client, "Night 2", 2, "Ann", "Ben")
    _night(client, "Night 3", 4, "Ben", "Cal")
    data = client.get("/api/game/all-time").json()

    assert [(p["name"], p["total"], p["sessions"], p["rounds"]) for p in data["people"]] == [
        ("Ben", 7, 3, 3), ("Ann", -3, 2, 2), ("Cal", -4, 1, 1)]
    assert data["people"][0]["win_rate"] == 66.7

    # Wins name people, not their seat in that session.
    first, second, _ = data["rounds"]
    assert (first["session_name"], first["number"]) == ("Night 1", 1)
    assert (first["events"][0]["player"], first["events"][0]["source"]) == (ben["person_id"], ann["person_id"])
    assert second["events"][0]["player"] == ann["person_id"]


def test_empty(client):
    assert client.get("/api/game/all-time").json() == {"people": [], "rounds": []}


def test_breaking_even_counts_as_a_round(client):
    ben, _ = _night(client, "Night 1", 5, "Ben", "Ann")
    cal = client.post("/api/players", json={"name": "Cal"}).json()
    ann = client.get("/api/players").json()[1]
    rid = client.post("/api/rounds", json={
        "scores": [{"player_id": ben["id"], "delta": 3}, {"player_id": ann["id"], "delta": -3}, {"player_id": cal["id"], "delta": 0}],
        "events": [_win(ben["id"], ann["id"], 3)],
    }).json()["id"]
    people = {p["name"]: p for p in client.get("/api/game/all-time").json()["people"]}
    assert (people["Cal"]["rounds"], people["Cal"]["total"]) == (1, 0)
    # Leaving the zero out when correcting is not a change of scores.
    same = {"scores": [{"player_id": ben["id"], "delta": 3}, {"player_id": ann["id"], "delta": -3}]}
    assert client.put(f"/api/rounds/{rid}", json=same, headers=ADMIN).json()["events"]


def test_who_paid_whom_with_and_without_wins(client):
    """Scores typed by hand tell who paid only with one winner or one loser."""
    ids = [client.post("/api/players", json={"name": n}).json() for n in ("Ben", "Ann", "Dee", "Cal")]
    ben, ann, dee, cal = (p["id"] for p in ids)

    def record(scores, events=None):
        body = {"scores": [{"player_id": k, "delta": v} for k, v in scores.items()], "events": events}
        return {(p["payer"], p["receiver"]): p["points"] for p in client.post("/api/rounds", json=body).json()["paid"]}

    assert record({ben: 6, ann: -2, dee: -4}) == {(ann, ben): 2, (dee, ben): 4}
    assert record({ben: 1, ann: 5, dee: -6}) == {(dee, ben): 1, (dee, ann): 5}
    assert record({ben: 3, ann: 3, dee: -2, cal: -4}) == {}
    assert record({ben: 2, ann: -2}, [_win(ben, ann, 2)]) == {(ann, ben): 2}

    rounds = client.get("/api/game/all-time").json()["rounds"]
    assert [r["events"] is None for r in rounds] == [True, True, True, False]
    assert rounds[0]["paid"][0] == {"payer": ids[1]["person_id"], "receiver": ids[0]["person_id"], "points": 2}
    assert rounds[0]["scores"][0] == {"player_id": ids[0]["person_id"], "delta": 6}
