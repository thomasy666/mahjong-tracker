"""House rules are shared by every device and survive bad data."""

from app import models
from app.database import SessionLocal


def test_defaults_match_the_family_rules(client):
    rules = client.get("/api/rules").json()
    points = {h["id"]: h["points"] for h in rules["hands"]}
    assert points == {"triplets": 1, "flush": 3, "sevenPairs": 3, "kong": 1, "kongWin": 0, "flower": 1, "singleWait": 1}
    assert {h["id"] for h in rules["hands"] if h["repeats"]} == {"kong", "flower"}
    assert [h["id"] for h in rules["hands"] if h["doubles"]] == ["kongWin"]
    assert [h["id"] for h in rules["hands"] if h["never_doubled"]] == ["flower"]
    assert rules["self_drawn"] == 1
    assert (rules["base"], rules["pay_rule"], rules["max_points"]) == (1, "discarder", None)


def test_saved_rules_are_returned(client):
    rules = client.get("/api/rules").json()
    rules["hands"][0]["points"] = 2
    rules["hands"].append({"id": "custom-1", "name": "  Dragon ", "points": 5, "repeats": False})
    rules["max_points"] = 10
    assert client.put("/api/rules", json=rules).status_code == 200
    saved = client.get("/api/rules").json()
    assert saved["hands"][0]["points"] == 2
    assert saved["hands"][-1]["name"] == "Dragon"
    assert saved["max_points"] == 10


def test_invalid_rules_are_rejected(client):
    rules = client.get("/api/rules").json()
    assert client.put("/api/rules", json={**rules, "base": -1}).status_code == 422
    huge = {"id": "x", "points": 11, "doubles": True}
    assert client.put("/api/rules", json={**rules, "hands": [huge]}).status_code == 422
    assert client.put("/api/rules", json={**rules, "hands": rules["hands"] * 2}).status_code == 422


def test_unreadable_rules_fall_back_to_defaults(client):
    client.put("/api/rules", json={"base": 4})
    with SessionLocal() as db:
        db.merge(models.Setting(key="house_rules", value="{broken"))
        db.commit()
    assert client.get("/api/rules").json()["base"] == 1
