"""People last across sessions; players are their seats in one session."""

from pathlib import Path

from app import models
from app.avatars import AVATARS_DIR
from app.database import init_db

ADMIN = {"X-Admin-Code": "8888"}
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def _night(client, name="Night 1", names=("Ben", "Ann")):
    client.post("/api/sessions", json={"name": name})
    return [client.post("/api/players", json={"name": n, "color": "#112233"}).json() for n in names]


def _record(client, a, b):
    body = {"scores": [{"player_id": a["id"], "delta": 5}, {"player_id": b["id"], "delta": -5}]}
    assert client.post("/api/rounds", json=body).status_code == 200


def _people(client):
    return {p["name"]: p for p in client.get("/api/people").json()}


def test_new_session_seats_chosen_people_in_order(client):
    ben, ann = _night(client)
    _record(client, ben, ann)
    client.post("/api/sessions", json={"name": "Night 2", "person_ids": [ann["person_id"], ben["person_id"]]})
    players = client.get("/api/players").json()
    assert [(p["name"], p["score"]) for p in players] == [("Ann", 0), ("Ben", 0)]
    assert len(_people(client)) == 2
    assert client.post("/api/sessions", json={"name": "X", "person_ids": [999]}).status_code == 400
    assert len(client.get("/api/sessions").json()) == 2


def test_known_name_is_the_same_person(client):
    ben, ann = _night(client)
    _record(client, ben, ann)
    again, _ = _night(client, "Night 2", ("ben", "Cal"))
    assert again["person_id"] == ben["person_id"] and again["name"] == "Ben"
    people = _people(client)
    assert (people["Ben"]["rounds"], people["Ben"]["playing"], people["Ann"]["playing"]) == (1, True, False)
    assert client.post("/api/players", json={"person_id": ben["person_id"]}).status_code == 400
    assert client.post("/api/players", json={"person_id": ann["person_id"]}).status_code == 200


def test_returning_player_gets_their_score_back(client):
    ben, ann = _night(client)
    _record(client, ben, ann)
    client.delete(f"/api/players/{ben['id']}", headers=ADMIN)
    back = client.post("/api/players", json={"person_id": ben["person_id"]}).json()
    assert (back["id"], back["score"]) == (ben["id"], 5)


def test_name_and_photo_change_everywhere(client):
    ben, _ = _night(client)
    first = client.get("/api/sessions/active").json()["id"]
    photo = client.post(f"/api/people/{ben['person_id']}/avatar", files={"file": ("a.png", PNG, "image/png")}).json()["avatar_path"]
    client.post("/api/sessions", json={"name": "Night 2", "person_ids": [ben["person_id"]]})
    seat = client.get("/api/players").json()[0]
    assert seat["avatar_path"] == photo
    client.patch(f"/api/people/{seat['person_id']}", json={"name": "Mama"})

    # Deleting a session keeps a photo that is still used.
    client.post(f"/api/sessions/{first}/load")
    assert client.get("/api/players").json()[0]["name"] == "Mama"
    client.delete(f"/api/sessions/{first}", headers=ADMIN)
    assert (Path(AVATARS_DIR) / photo).exists()


def test_deleting_someone_without_rounds_is_final(client):
    typo, _ = _night(client, names=("Bne", "Ann"))
    assert client.delete(f"/api/people/{typo['person_id']}").json()["can_restore"] is False
    assert set(_people(client)) == {"Ann"}
    assert [p["name"] for p in client.get("/api/players").json()] == ["Ann"]


def test_deleting_someone_with_rounds_hides_them_until_restored(client):
    ben, ann = _night(client)
    _record(client, ben, ann)
    url = f"/api/people/{ben['person_id']}"
    assert client.delete(url).status_code == 401
    assert client.delete(url, headers=ADMIN).json()["can_restore"] is True

    assert [p["name"] for p in client.get("/api/players").json()] == ["Ann"]
    assert [p["name"] for p in client.get("/api/game/all-time").json()["people"]] == ["Ann"]
    assert {s["player_name"] for s in client.get("/api/rounds").json()[0]["scores"]} == {"Ben", "Ann"}
    assert _people(client)["Ben"]["deleted"] is True
    assert client.patch(url, json={"name": "X"}).status_code == 404
    body = {"name": "Night 2", "person_ids": [ben["person_id"]]}
    assert client.post("/api/sessions", json=body).status_code == 400

    assert client.post(f"{url}/restore").json()["deleted"] is False
    assert len(client.get("/api/game/all-time").json()["people"]) == 2


def test_typing_a_deleted_name_brings_the_person_back(client):
    ben, ann = _night(client)
    _record(client, ben, ann)
    client.delete(f"/api/people/{ben['person_id']}", headers=ADMIN)
    back = client.post("/api/players", json={"name": "ben"}).json()
    assert (back["person_id"], back["score"]) == (ben["person_id"], 5)
    assert _people(client)["Ben"]["deleted"] is False


def test_removing_a_photo(client):
    ben, _ = _night(client)
    url = f"/api/people/{ben['person_id']}/avatar"
    photo = client.post(url, files={"file": ("a.png", PNG, "image/png")}).json()["avatar_path"]
    assert client.delete(url).json()["avatar_path"] is None
    assert client.get("/api/players").json()[0]["avatar_path"] is None
    assert not (Path(AVATARS_DIR) / photo).exists()


def test_older_databases_are_linked_by_name(client, db_session):
    db_session.add_all([
        models.Session(id=1, name="Old"), models.Session(id=2, name="New", is_active=True),
        models.Player(id=1, session_id=1, name="Ben", color="#000001"),
        models.Player(id=2, session_id=1, name="Sam"), models.Player(id=3, session_id=1, name="Sam"),
        models.Player(id=4, session_id=2, name="ben ", color="#000002"),
    ])
    db_session.commit()
    init_db()
    init_db()
    db_session.expire_all()
    person = {p.id: p.person_id for p in db_session.query(models.Player)}
    assert person[1] == person[4] and person[2] != person[3]
    assert db_session.query(models.Person).count() == 3
    assert db_session.get(models.Person, person[1]).color == "#000002"
