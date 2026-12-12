"""The AI features, with a stand-in for the service."""

import json

import httpx
import pytest

from app import ai
from app.facts import transfers
from app.routers import ai as ai_routes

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
            return httpx.Response(200, json={"choices": [{"message": {"content": reply}}]})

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


def _facts(service):
    content = service.sent()["messages"][1]["content"]
    return json.loads(content.split("Data:\n")[1].split("\n\nQuestion:")[0])


def test_off_without_a_key(client, monkeypatch, tmp_path):
    monkeypatch.setattr(ai, "ENV_FILE", tmp_path / ".env")
    monkeypatch.delenv("MAHJONG_AI_KEY", raising=False)
    assert client.get("/api/ai/status").json() == {"enabled": False}
    assert client.post("/api/ai/ask", json={"question": "Who leads?"}).status_code == 503
    (tmp_path / ".env").write_text("MAHJONG_AI_KEY=abc\n")
    assert client.get("/api/ai/status").json() == {"enabled": True}


def test_tries_the_next_model_but_stops_on_a_bad_key(client, service):
    _night(client)
    service.replies = [429, "Nobody yet."]
    assert client.post("/api/ai/ask", json={"question": "Who leads?"}).json() == {"text": "Nobody yet."}
    assert [service.sent(i)["model"] for i in (0, 1)] == ["first", "second"]
    assert service.requests[0].headers["authorization"] == "Bearer test-key"
    assert service.requests[0].headers["x-opencode-session"]
    service.replies = [403, 429]
    assert client.post("/api/ai/ask", json={"question": "Who leads?"}).status_code == 429
    service.replies = [401]
    assert client.post("/api/ai/ask", json={"question": "Who leads?"}).status_code == 502
    assert service.replies == []


def test_questions_come_with_worked_out_numbers(client, service):
    ben, ann, dee = (p["id"] for p in _night(client))
    _record(client, {ben: 6, ann: -2, dee: -4}, [_win(ben, "all", 3, "flush"), _win(ann, dee, 1)])
    service.replies = ["Ben."]
    client.post("/api/ai/ask", json={"question": "Who leads?"})
    for scope in ("current_session", "all_time"):
        results = _facts(service)[scope]["results"]
        assert list(results) == ["Ben", "Ann", "Dee"]
        assert results["Ben"]["won_with"] == {"all one suit": 1}
        assert results["Ann"]["net_points_against"] == {"Ben": -3, "Dee": 1}
        assert results["Dee"]["discarded_someones_winning_tile"] == 1


def test_transfers_under_the_shared_rule():
    events = [_win(1, 2, 1), _win(2, 3, 4)]
    assert transfers([1, 2, 3], events, shared=True) == {(2, 1): 2, (3, 1): 1, (3, 2): 8}


def test_recap_is_reused_until_the_scores_change(client, service):
    ben, ann, _ = (p["id"] for p in _night(client))
    assert client.post("/api/ai/recap", json={}).status_code == 400
    _record(client, {ben: 5, ann: -5}, [_win(ben, ann, 5)])
    service.replies = ["One", "Two", "Three"]
    recap = lambda **kw: client.post("/api/ai/recap", json=kw).json()["text"]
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
    assert say(json.dumps({"winner": 999})).status_code == 422
    assert say("Sorry, I can't").status_code == 422


def test_hourly_limit(client, service, monkeypatch):
    monkeypatch.setattr(ai, "MAX_CALLS_PER_HOUR", 1)
    service.replies = ["Hi", "Hi"]
    codes = [client.post("/api/ai/ask", json={"question": "Q"}).status_code for _ in range(2)]
    assert codes == [200, 429]
