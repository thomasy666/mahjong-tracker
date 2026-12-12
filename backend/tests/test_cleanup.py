"""Tests for admin enforcement, player removal, session deletion and avatars."""

from app import models

ADMIN = {"X-Admin-Code": "8888"}


def _setup_round(client):
    client.post("/api/sessions", json={"name": "S"})
    a = client.post("/api/players", json={"name": "Alice"}).json()
    b = client.post("/api/players", json={"name": "Bob"}).json()
    r = client.post("/api/rounds", json={"scores": [
        {"player_id": a["id"], "delta": 8}, {"player_id": b["id"], "delta": -8}]})
    assert r.status_code == 200, r.text
    return a, b, r.json()


# --- admin enforcement -------------------------------------------------------

def test_destructive_endpoints_require_admin_code(client):
    _, _, rnd = _setup_round(client)
    assert client.delete(f"/api/rounds/{rnd['id']}").status_code == 401
    assert client.post("/api/game/reset").status_code == 401
    assert client.delete("/api/sessions/1").status_code == 401
    assert client.delete(f"/api/rounds/{rnd['id']}", headers={"X-Admin-Code": "0000"}).status_code == 401
    assert len(client.get("/api/rounds").json()) == 1

    assert client.delete(f"/api/rounds/{rnd['id']}", headers=ADMIN).status_code == 200
    assert client.get("/api/rounds").json() == []


def test_admin_code_is_hashed_and_changeable(client, db_session):
    assert client.patch("/api/admin/code", json={"old_code": "8888", "new_code": "4321"}).status_code == 200
    stored = db_session.query(models.Setting).filter_by(key="admin_code").one().value
    assert "4321" not in stored
    assert client.post("/api/admin/verify", json={"code": "4321"}).status_code == 200
    assert client.post("/api/admin/verify", json={"code": "8888"}).status_code == 401


def test_legacy_plaintext_code_still_works_and_is_upgraded(client, db_session):
    db_session.add(models.Setting(key="admin_code", value="2468"))
    db_session.commit()
    assert client.post("/api/admin/verify", json={"code": "2468"}).status_code == 200
    db_session.expire_all()
    assert db_session.query(models.Setting).filter_by(key="admin_code").one().value.startswith("pbkdf2_sha256$")


def test_new_admin_code_must_be_at_least_four_chars(client):
    assert client.patch("/api/admin/code", json={"old_code": "8888", "new_code": "12"}).status_code == 422


def test_repeated_failures_are_throttled(client):
    for _ in range(5):
        assert client.post("/api/admin/verify", json={"code": "nope"}).status_code == 401
    # Even the correct code is refused while throttled.
    assert client.post("/api/admin/verify", json={"code": "8888"}).status_code == 429


def test_percent_encoded_header_code(client):
    client.patch("/api/admin/code", json={"old_code": "8888", "new_code": "麻将麻将"})
    _setup_round(client)
    assert client.post("/api/game/reset", headers={"X-Admin-Code": "%E9%BA%BB%E5%B0%86%E9%BA%BB%E5%B0%86"}).status_code == 200


# --- player removal ----------------------------------------------------------

def test_removing_player_with_history_keeps_rounds(client):
    a, b, _ = _setup_round(client)
    assert client.delete(f"/api/players/{a['id']}").status_code == 401
    resp = client.delete(f"/api/players/{a['id']}", headers=ADMIN)
    assert resp.status_code == 200 and resp.json()["removed"] is True

    # Gone from the active player list...
    assert [p["name"] for p in client.get("/api/players").json()] == ["Bob"]
    # ...but history and standings still include them, flagged as removed.
    rounds = client.get("/api/rounds").json()
    assert {s["player_name"] for s in rounds[0]["scores"]} == {"Alice", "Bob"}
    standings = {s["name"]: s for s in client.get("/api/game/standings").json()}
    assert standings["Alice"]["removed"] is True and standings["Alice"]["score"] == 8
    stats = {s["name"]: s for s in client.get("/api/game/statistics").json()}
    assert stats["Alice"]["removed"] is True

    # They can't be scored any more, and their name can be reused.
    r = client.post("/api/rounds", json={"scores": [
        {"player_id": a["id"], "delta": 1}, {"player_id": b["id"], "delta": -1}]})
    assert r.status_code == 400
    assert client.post("/api/players", json={"name": "Alice"}).status_code == 200


def test_deleting_player_without_history_is_immediate(client, db_session):
    client.post("/api/sessions", json={"name": "S"})
    c = client.post("/api/players", json={"name": "Carol"}).json()
    resp = client.delete(f"/api/players/{c['id']}")
    assert resp.status_code == 200 and resp.json()["removed"] is False
    assert db_session.query(models.Player).count() == 0


def test_reset_drops_removed_players(client, db_session):
    a, _, _ = _setup_round(client)
    client.delete(f"/api/players/{a['id']}", headers=ADMIN)
    assert client.post("/api/game/reset", headers=ADMIN).status_code == 200
    assert [p.name for p in db_session.query(models.Player).all()] == ["Bob"]
    assert client.get("/api/game/standings").json()[0]["name"] == "Bob"


def test_cannot_edit_player_from_other_session(client):
    client.post("/api/sessions", json={"name": "S1"})
    a = client.post("/api/players", json={"name": "Alice"}).json()
    client.post("/api/sessions", json={"name": "S2"})
    assert client.patch(f"/api/players/{a['id']}", json={"name": "X"}).status_code == 404
    assert client.delete(f"/api/players/{a['id']}").status_code == 404


def test_player_input_validation(client):
    assert client.post("/api/players", json={"name": "   "}).status_code == 422
    assert client.post("/api/players", json={"name": "A", "color": "red"}).status_code == 422
    client.post("/api/players", json={"name": "A"})
    b = client.post("/api/players", json={"name": "B"}).json()
    assert client.patch(f"/api/players/{b['id']}", json={"name": "A"}).status_code == 400


# --- sessions ----------------------------------------------------------------

def test_deleting_session_removes_all_its_data(client, db_session):
    _setup_round(client)
    client.post("/api/sessions", json={"name": "Other"})
    assert client.delete("/api/sessions/1", headers=ADMIN).status_code == 200
    assert db_session.query(models.Round).count() == 0
    assert db_session.query(models.RoundScore).count() == 0
    assert db_session.query(models.Player).count() == 0


def test_deleting_empty_session_needs_no_code(client):
    client.post("/api/sessions", json={"name": "Empty"})
    assert client.delete("/api/sessions/1").status_code == 200


def test_session_round_counts_and_single_active(client):
    _setup_round(client)
    client.post("/api/sessions", json={"name": "Other"})
    sessions = client.get("/api/sessions").json()
    assert [(s["name"], s["round_count"], s["is_active"]) for s in sessions] == [
        ("Other", 0, True), ("S", 1, False)]


# --- rounds ------------------------------------------------------------------

def test_rounds_are_numbered_sequentially_and_ip_is_server_side(client):
    a, b, first = _setup_round(client)
    assert first["number"] == 1
    second = client.post("/api/rounds", json={"recorder_ip": "1.2.3.4", "scores": [
        {"player_id": a["id"], "delta": 3}, {"player_id": b["id"], "delta": -3}]}).json()
    client.delete(f"/api/rounds/{first['id']}", headers=ADMIN)
    rounds = client.get("/api/rounds").json()
    assert [r["number"] for r in rounds] == [1]
    assert rounds[0]["id"] == second["id"]
    assert rounds[0]["recorder_ip"] != "1.2.3.4"


def test_cannot_delete_round_from_inactive_session(client):
    _, _, rnd = _setup_round(client)
    client.post("/api/sessions", json={"name": "Other"})
    assert client.delete(f"/api/rounds/{rnd['id']}", headers=ADMIN).status_code == 404


# --- avatars -----------------------------------------------------------------

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def test_avatar_rejects_non_images(client):
    a = client.post("/api/players", json={"name": "A"}).json()
    resp = client.post(f"/api/players/{a['id']}/avatar",
                       files={"file": ("x.html", b"<script>alert(1)</script>", "text/html")})
    assert resp.status_code == 400


def test_avatar_extension_comes_from_content(client):
    a = client.post("/api/players", json={"name": "A"}).json()
    resp = client.post(f"/api/players/{a['id']}/avatar", files={"file": ("evil.html", PNG, "text/html")})
    assert resp.status_code == 200
    assert resp.json()["avatar_path"].endswith(".png")


def test_avatar_size_limit(client):
    a = client.post("/api/players", json={"name": "A"}).json()
    big = PNG + b"\x00" * (5 * 1024 * 1024)
    assert client.post(f"/api/players/{a['id']}/avatar", files={"file": ("a.png", big, "image/png")}).status_code == 413


def test_replacing_avatar_deletes_old_file(client):
    import os
    from app.avatars import AVATARS_DIR
    a = client.post("/api/players", json={"name": "A"}).json()
    first = client.post(f"/api/players/{a['id']}/avatar", files={"file": ("a.png", PNG, "image/png")}).json()
    client.post(f"/api/players/{a['id']}/avatar", files={"file": ("b.png", PNG, "image/png")})
    assert not os.path.exists(os.path.join(AVATARS_DIR, first["avatar_path"]))
