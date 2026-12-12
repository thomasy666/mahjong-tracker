"""The AI features, with a stand-in for the service."""

import json
import re

import httpx
import pytest

from app import ai
from app.facts import hand_worth, rules_facts, transfers
from app.routers import ai as ai_routes
from app.schemas import HouseRules

ADMIN = {"X-Admin-Code": "8888"}


@pytest.fixture()
def service(monkeypatch, tmp_path):
    """Answers every call from `replies`, and keeps the requests."""
    monkeypatch.setattr(ai, "ENV_FILE", tmp_path / ".env")
    monkeypatch.setenv("MAHJONG_AI_KEY", "test-key")
    monkeypatch.setenv("MAHJONG_AI_MODEL", "first,second")
    ai.reset_calls()
    ai_routes._recaps.clear()

    class Service:
        replies: list = []
        requests: list = []

        def handle(self, request):
            self.requests.append(request)
            reply = self.replies.pop(0)
            if isinstance(reply, int):
                return httpx.Response(reply, text="nope")
            # Word by word, after a piece without text as thinking models send.
            pieces = [{"reasoning_content": "Hm"}, *({"content": p} for p in re.split(r"(?<= )", reply))]
            lines = [f"data: {json.dumps({'choices': [{'delta': p}]})}\n\n" for p in pieces]
            return httpx.Response(200, text="".join(lines) + "data: [DONE]\n\n")

        def sent(self, i=-1):
            return json.loads(self.requests[i].content)

    s = Service()
    s.replies, s.requests = [], []
    real = httpx.Client
    monkeypatch.setattr(ai.httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(s.handle), **kw))
    return s


def _night(client):
    client.post("/api/sessions", json={"name": "Night 1"})
    return [client.post("/api/players", json={"name": n}).json() for n in ("Ben", "Ann", "Dee")]


def _win(player, source, points, *hands):
    return {"kind": "win", "player": player, "source": source, "points": points,
            "hands": [{"id": h, "name": "", "count": 1} for h in hands]}


def _record(client, scores, events):
    body = {"scores": [{"player_id": k, "delta": v} for k, v in scores.items()], "events": events}
    assert client.post("/api/rounds", json=body).status_code == 200


def _ask(client, *messages):
    roles = ("user", "assistant")
    said = [{"role": roles[i % 2], "content": m} for i, m in enumerate(messages or ["Who leads?"])]
    return client.post("/api/ai/ask", json={"messages": said})


def _facts(service):
    return json.loads(service.sent()["messages"][0]["content"].split("Data:\n")[1])


def test_off_without_a_key(client, monkeypatch, tmp_path):
    monkeypatch.setattr(ai, "ENV_FILE", tmp_path / ".env")
    monkeypatch.delenv("MAHJONG_AI_KEY", raising=False)
    assert client.get("/api/ai/status").json() == {"enabled": False}
    assert _ask(client).status_code == 503
    (tmp_path / ".env").write_text("MAHJONG_AI_KEY=abc\n")
    assert client.get("/api/ai/status").json() == {"enabled": True}


def test_tries_the_next_model_but_stops_on_a_bad_key(client, service):
    _night(client)
    service.replies = [429, "Nobody yet."]
    assert _ask(client).text == "Nobody yet."
    assert [service.sent(i)["model"] for i in (0, 1)] == ["first", "second"]
    assert service.requests[0].headers["authorization"] == "Bearer test-key"
    assert service.requests[0].headers["x-opencode-session"]
    service.replies = [403, 429]
    assert _ask(client).status_code == 429
    service.replies = [401]
    assert _ask(client).status_code == 502
    assert service.replies == []


def test_questions_come_with_worked_out_numbers(client, service):
    ben, ann, dee = (p["id"] for p in _night(client))
    _record(client, {ben: 6, ann: -2, dee: -4}, [_win(ben, "all", 3, "flush"), _win(ann, dee, 1)])
    service.replies = ["Ben."]
    _ask(client)
    for scope in ("current_session", "all_time"):
        results = _facts(service)[scope]["results"]
        assert list(results) == ["Ben", "Ann", "Dee"]
        assert results["Ben"]["won_with"] == {"all one suit": 1}
        assert (results["Ann"]["loses_most_to"], results["Ann"]["wins_most_from"]) == ("Ben, 3 points", "Dee, 1 points")
        assert results["Ben"]["loses_most_to"] == "nobody"
        assert results["Ben"]["everyone_they_took_points_from"] == ["Ann, 3 points", "Dee, 3 points"]
        assert results["Dee"]["discarded_someones_winning_tile"] == 1
        assert results["Ben"]["longest_run_of_rounds_won"] == 1
        facts = _facts(service)[scope]
        assert facts["most_first"]["biggest_hand_points"] == ["Ben 3", "Ann 1"]
        assert facts["biggest_hands"][0].startswith("Ben, 3 points in round 1")


def test_streaks_end_with_the_session(client, service):
    for scores in ([4, 4, -1], [2]):
        ben, ann, _ = (p["id"] for p in _night(client))
        for s in scores:
            _record(client, {ben: s, ann: -s}, None)
    service.replies = ["Ben."]
    _ask(client)
    ben = {scope: _facts(service)[scope]["results"]["Ben"] for scope in ("current_session", "all_time")}
    for scope, longest in (("current_session", 1), ("all_time", 2)):
        assert ben[scope]["latest_rounds_won_in_a_row"] == 1
        assert ben[scope]["longest_run_of_rounds_won"] == longest


def test_services_without_the_thinking_option(client, service):
    _night(client)
    service.replies = [400, "Nobody yet."]
    assert _ask(client).text == "Nobody yet."
    assert ["thinking" in service.sent(i) for i in (0, 1)] == [True, False]
    assert service.sent(0)["model"] == service.sent(1)["model"]


def test_follow_up_questions_carry_the_conversation(client, service):
    _night(client)
    service.replies = ['{"asks_worth": false}', "Three."]
    assert _ask(client, "Who leads?", "Ben.", "By how much?").status_code == 200
    assert [m["role"] for m in service.sent()["messages"]] == ["system", "user", "assistant", "user"]
    assert _ask(client, "Who leads?", "Ben.").status_code == 422


def test_transfers_under_the_shared_rule():
    events = [_win(1, 2, 1), _win(2, 3, 4)]
    assert transfers([1, 2, 3], events, shared=True) == {(2, 1): 2, (3, 1): 1, (3, 2): 8}


def test_recap_is_reused_until_the_scores_change(client, service):
    ben, ann, _ = (p["id"] for p in _night(client))
    assert client.post("/api/ai/recap", json={}).status_code == 400
    _record(client, {ben: 5, ann: -5}, [_win(ben, ann, 5)])
    service.replies = ["One", "Two", "Three"]
    recap = lambda **kw: client.post("/api/ai/recap", json=kw).text
    assert [recap(), recap(), recap(again=True)] == ["One", "One", "Two"]
    _record(client, {ben: 5, ann: -5}, [_win(ben, ann, 5)])
    assert recap() == "Three"


def test_spoken_win(client, service):
    ben, ann, _ = (p["id"] for p in _night(client))
    say = lambda reply: (service.replies.append(reply), client.post("/api/ai/win", json={"text": "..."}))[1]
    good = {"winner": ben, "from": str(ann), "hands": {"flush": 1, "flower": 2, "triplets": 0, "made-up": 1}}
    assert say("```json\n" + json.dumps(good) + "\n```").json() == {
        "player": ben, "source": ann, "hands": {"flush": 1, "flower": 2}}
    assert say(json.dumps({"winner": ben, "from": "self", "hands": {}})).json()["source"] == "all"
    assert say(json.dumps({"winner": ben, "from": None})).json() == {"player": ben, "source": None, "hands": {}}
    # One more careful try before giving up.
    service.replies = ["Sorry, I can't"]
    assert say(json.dumps({"winner": ben})).json()["player"] == ben
    assert ["thinking" in service.sent(i) for i in (-2, -1)] == [True, False]
    service.replies = ["Hm"]
    assert say(json.dumps({"winner": 999})).status_code == 422


def test_hourly_limit(client, service, monkeypatch):
    monkeypatch.setattr(ai, "MAX_CALLS_PER_HOUR", 1)
    service.replies = ["Hi", "Hi"]
    codes = [_ask(client).status_code for _ in range(2)]
    assert codes == [200, 429]


def test_added_hands_get_a_name_in_both_languages(client, service):
    service.replies = ['Sure: {"en": "Golden hook", "zh": " 金钩钓 "}', "No idea"]
    name = lambda: client.post("/api/ai/hand-name", json={"name": "金钩钓"}).json()
    assert name() == {"en": "Golden hook", "zh": "金钩钓"}
    assert name() == {}


def test_questions_know_the_house_rules(client, service):
    _night(client)
    service.replies = ["66."]
    _ask(client, "What is the largest possible win?")
    rules = _facts(service)["house_rules"]
    assert rules["hands"]["flower"] == "adds 1 each time, added after multiplying"
    # (1 to win + 1 self-drawn + 1 triplets + 3 one suit + 4 fours + 1 single wait) x 2, from two others.
    assert rules["largest_possible_win"].startswith("22 points from each player still in, so 44 in total")
    assert "seven pairs" not in rules["largest_possible_win"]
    assert "Every flower adds 1 more" in rules["largest_possible_win"]


def test_largest_win_stops_at_the_limit():
    assert "16 points from each" in rules_facts(HouseRules(max_points=16), 4)["largest_possible_win"]
    assert "flower" not in rules_facts(HouseRules(max_points=16), 4)["largest_possible_win"]


def test_the_app_adds_up_hands(client, service):
    _night(client)
    service.replies = ['{"asks_worth": true, "self_drawn": false, "hands": {"flush": 1, "kong": 1, "kongWin": 1, "flower": 2, "x": 1}}']
    assert _ask(client, "How much is ...?").text == (
        "All one suit + four of a kind + win after a four of a kind + 2 × flower\n"
        "Off a discard: 12 points from the discarder ((1 + 3 + 1) × 2 + 2 = 12)."
    )
    service.replies = ['{"asks_worth": true, "self_drawn": null, "hands": {"sevenPairs": 1}}']
    assert _ask(client, "七对多少分？").text == (
        "七对\n点炮：点炮的人付 4 分（1 + 3 = 4）。\n自摸：还没胡的每家付 5 分（1 + 1 + 3 = 5）。"
    )
    # Anything else is answered as usual, without the check when it can't be about a hand.
    service.replies = ['{"asks_worth": false}', "Ben, 3 points."]
    assert _ask(client, "How many points did Ben win?").text == "Ben, 3 points."
    service.replies = ["Ben."]
    assert _ask(client, "Who leads?").text == "Ben."


def test_hand_worth_follows_the_payment_rule_and_the_limit():
    rules = HouseRules(max_points=5, pay_rule="shared")
    assert hand_worth(rules, {"flush": 1, "kongWin": 1}, False, False).endswith(
        "Off a discard: 10 from the discarder and 5 from everyone else still in ((1 + 3) × 2 = 8, but the limit is 5).")


def test_renamed_hands_are_called_that_everywhere(client, service):
    ben, ann, _ = (p["id"] for p in _night(client))
    _record(client, {ben: 4, ann: -4}, [_win(ben, ann, 4, "flush")])
    rules = client.get("/api/rules").json()
    next(h for h in rules["hands"] if h["id"] == "flush")["translations"] = {"en": "Rainbow"}
    assert client.put("/api/rules", json=rules).status_code == 200
    service.replies = ["Ben."]
    _ask(client)
    assert _facts(service)["all_time"]["results"]["Ben"]["won_with"] == {"Rainbow": 1}
    assert "Rainbow = 清一色" in service.sent()["messages"][0]["content"]
