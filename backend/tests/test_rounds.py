"""Tests for round creation validation and session isolation."""

from app import models
from app.people import link_players


def _make_player(db, name, session_id=None):
    p = models.Player(name=name, color="#808080", session_id=session_id)
    db.add(p)
    db.flush()
    return p


def _make_session(db, name="S1", active=True):
    s = models.Session(name=name, is_active=active)
    db.add(s)
    db.flush()
    return s


def test_create_round_with_recorder(client, db_session):
    session = _make_session(db_session)
    a = _make_player(db_session, "Alice", session.id)
    b = _make_player(db_session, "Bob", session.id)
    db_session.commit()

    response = client.post(
        "/api/rounds",
        json={"scores": [{"player_id": a.id, "delta": 8}, {"player_id": b.id, "delta": -8}],
              "recorder_id": a.id},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["recorder_id"] == a.id
    # The round is persisted with the recorder.
    round_obj = db_session.query(models.Round).one()
    assert round_obj.recorder_id == a.id


def test_create_round_without_recorder_is_allowed(client, db_session):
    session = _make_session(db_session)
    a = _make_player(db_session, "Alice", session.id)
    b = _make_player(db_session, "Bob", session.id)
    db_session.commit()

    response = client.post(
        "/api/rounds",
        json={"scores": [{"player_id": a.id, "delta": 5}, {"player_id": b.id, "delta": -5}]},
    )
    assert response.status_code == 200, response.text
    assert response.json()["recorder_id"] is None


def test_reject_recorder_from_other_session(client, db_session):
    s1 = _make_session(db_session, "S1")
    s2 = _make_session(db_session, "S2", active=False)
    a = _make_player(db_session, "Alice", s1.id)
    b = _make_player(db_session, "Bob", s1.id)
    outsider = _make_player(db_session, "Mallory", s2.id)
    db_session.commit()

    response = client.post(
        "/api/rounds",
        json={"scores": [{"player_id": a.id, "delta": 8}, {"player_id": b.id, "delta": -8}],
              "recorder_id": outsider.id},
    )
    assert response.status_code == 400
    # No partial round created.
    assert db_session.query(models.Round).count() == 0


def test_reject_score_for_player_from_other_session(client, db_session):
    s1 = _make_session(db_session, "S1")
    s2 = _make_session(db_session, "S2", active=False)
    a = _make_player(db_session, "Alice", s1.id)
    b = _make_player(db_session, "Bob", s1.id)
    outsider = _make_player(db_session, "Mallory", s2.id)
    db_session.commit()

    response = client.post(
        "/api/rounds",
        json={"scores": [{"player_id": a.id, "delta": 8}, {"player_id": outsider.id, "delta": -8}]},
    )
    assert response.status_code == 400
    assert db_session.query(models.Round).count() == 0
    assert db_session.query(models.RoundScore).count() == 0


def test_reject_duplicate_player(client, db_session):
    session = _make_session(db_session)
    a = _make_player(db_session, "Alice", session.id)
    b = _make_player(db_session, "Bob", session.id)
    db_session.commit()

    response = client.post(
        "/api/rounds",
        json={"scores": [{"player_id": a.id, "delta": 8}, {"player_id": a.id, "delta": -8}]},
    )
    assert response.status_code == 400
    assert db_session.query(models.Round).count() == 0


def test_reject_empty_scores(client, db_session):
    response = client.post("/api/rounds", json={"scores": []})
    assert response.status_code == 400


def test_reject_non_zero_total(client, db_session):
    session = _make_session(db_session)
    a = _make_player(db_session, "Alice", session.id)
    b = _make_player(db_session, "Bob", session.id)
    db_session.commit()

    response = client.post(
        "/api/rounds",
        json={"scores": [{"player_id": a.id, "delta": 8}, {"player_id": b.id, "delta": -5}]},
    )
    assert response.status_code == 400


def test_players_list_excludes_other_session_scores(client, db_session):
    """A player's listed score must only include deltas from the active session."""
    s1 = _make_session(db_session, "S1")  # active
    s2 = _make_session(db_session, "S2", active=False)

    alice1 = _make_player(db_session, "Alice", s1.id)
    bob1 = _make_player(db_session, "Bob", s1.id)
    alice2 = _make_player(db_session, "Alice", s2.id)  # same name, different session
    bob2 = _make_player(db_session, "Bob", s2.id)
    db_session.commit()

    # Round in session 1: Alice +8, Bob -8.
    r1 = models.Round(session_id=s1.id)
    db_session.add(r1)
    db_session.flush()
    db_session.add(models.RoundScore(round_id=r1.id, player_id=alice1.id, delta=8))
    db_session.add(models.RoundScore(round_id=r1.id, player_id=bob1.id, delta=-8))

    # Round in session 2: Alice +50 (should NOT leak into session 1 totals).
    r2 = models.Round(session_id=s2.id)
    db_session.add(r2)
    db_session.flush()
    db_session.add(models.RoundScore(round_id=r2.id, player_id=alice2.id, delta=50))
    db_session.add(models.RoundScore(round_id=r2.id, player_id=bob2.id, delta=-50))
    db_session.commit()
    link_players(db_session)

    response = client.get("/api/players")
    assert response.status_code == 200
    by_name = {p["name"]: p for p in response.json()}
    # Only session 1 players are listed, with only session 1 deltas.
    assert by_name["Alice"]["score"] == 8
    assert by_name["Bob"]["score"] == -8
