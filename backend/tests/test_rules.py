"""House rules are shared by every device and survive bad data."""

import json

from app import models
from app.database import SessionLocal


def test_default_rules(client):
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
        for key in ("house_rules", "rule_sets"):
            db.merge(models.Setting(key=key, value="{broken"))
        db.commit()
    assert client.get("/api/rules").json()["base"] == 1


def _sets(client):
    return client.get("/api/rules/sets").json()


def _hand(rule_set, hand_id):
    return next(h for h in rule_set["rules"]["hands"] if h["id"] == hand_id)


def test_rules_saved_before_sets_existed_become_the_set_in_use(client):
    old = client.get("/api/rules").json()
    old["base"] = 3
    old["hands"][0]["translations"] = {"en": "Pungs"}
    with SessionLocal() as db:
        db.merge(models.Setting(key="house_rules", value=json.dumps(old)))
        db.commit()
    library = _sets(client)
    assert library["active"] == "standard"
    assert [s["id"] for s in library["sets"]] == ["standard", "sichuan", "simple"]
    assert library["sets"][0]["rules"]["base"] == 3
    # The name applies to the same hand in other sets.
    assert _hand(library["sets"][1], "triplets")["translations"] == {"en": "Pungs"}
    assert client.get("/api/rules").json()["base"] == 3


def test_add_use_and_change_a_set(client):
    rules = client.get("/api/rules").json()
    rules["base"] = 5
    assert client.put("/api/rules/sets/set-1", json={"name": "Weekend", "rules": rules}).status_code == 200
    assert client.get("/api/rules").json()["base"] == 1  # adding does not switch
    assert client.put("/api/rules/active", json={"id": "set-1"}).json()["active"] == "set-1"
    assert client.get("/api/rules").json()["base"] == 5
    rules["base"] = 6
    client.put("/api/rules", json=rules)
    by_id = {s["id"]: s for s in _sets(client)["sets"]}
    assert (by_id["set-1"]["rules"]["base"], by_id["standard"]["rules"]["base"]) == (6, 1)


def test_the_set_in_use_cannot_be_deleted(client):
    assert client.delete("/api/rules/sets/standard").status_code == 409
    assert client.delete("/api/rules/sets/sichuan").status_code == 200
    assert [s["id"] for s in _sets(client)["sets"]] == ["standard", "simple"]
    assert client.delete("/api/rules/sets/sichuan").status_code == 404
    assert client.put("/api/rules/active", json={"id": "sichuan"}).status_code == 404


def test_a_new_set_needs_a_name_and_a_sensible_id(client):
    rules = client.get("/api/rules").json()
    assert client.put("/api/rules/sets/set-1", json={"name": " ", "rules": rules}).status_code == 422
    assert client.put("/api/rules/sets/a.b", json={"name": "A", "rules": rules}).status_code == 422
    for n in range(17):
        assert client.put(f"/api/rules/sets/s{n}", json={"name": "A", "rules": rules}).status_code == 200
    assert client.put("/api/rules/sets/extra", json={"name": "A", "rules": rules}).status_code == 422


def test_names_outlast_the_set_that_had_the_hand(client):
    rules = client.get("/api/rules").json()
    rules["hands"].append({"id": "custom-1", "name": "Dragon", "translations": {"zh": "龙"}, "points": 5})
    client.put("/api/rules/sets/set-1", json={"name": "Weekend", "rules": rules})
    client.delete("/api/rules/sets/set-1")
    assert _sets(client)["names"]["custom-1"] == {"zh": "龙"}
