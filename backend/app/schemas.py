from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
AdminCode = Annotated[str, StringConstraints(min_length=4, max_length=64)]


class PlayerCreate(BaseModel):
    """Either someone who played before, or a new name."""
    person_id: int | None = None
    name: Name | None = None
    color: Color = "#808080"

    @model_validator(mode="after")
    def _who(self):
        if (self.person_id is None) == (self.name is None):
            raise ValueError("Give either person_id or name")
        return self


class PersonUpdate(BaseModel):
    name: Name | None = None
    color: Color | None = None


class Player(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    person_id: int
    name: str
    color: str
    avatar_path: str | None
    created_at: datetime
    score: int = 0


class Person(BaseModel):
    id: int
    name: str
    color: str
    avatar_path: str | None
    # Rounds played across all sessions.
    rounds: int
    # In the current session.
    playing: bool
    deleted: bool


class Standing(BaseModel):
    id: int
    name: str
    color: str
    avatar_path: str | None
    score: int
    removed: bool = False


class Statistic(BaseModel):
    id: int
    name: str
    color: str
    removed: bool = False
    rounds: int
    win_rate: float
    avg: float
    best: int
    worst: int


class AllTimePerson(Statistic):
    """Ids here and in AllTimeRound are person ids, shared by every session."""
    sessions: int
    total: int
    avatar_path: str | None


class RoundScoreCreate(BaseModel):
    player_id: int
    delta: int = Field(ge=-1_000_000, le=1_000_000)


class EventHand(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(default="", max_length=40)
    count: int = Field(ge=1, le=100)


class RoundEvent(BaseModel):
    """A win, or an extra payment, during a round."""
    kind: Literal["win", "payment"]
    # Who won, or who was paid.
    player: int
    # "all" when everyone still playing paid (self-drawn), else who discarded or paid.
    source: int | Literal["all"]
    # Points per paying player.
    points: int = Field(ge=1, le=1_000_000)
    hands: list[EventHand] = Field(default_factory=list, max_length=40)


class RoundDraftUpdate(BaseModel):
    events: list[RoundEvent] = Field(default_factory=list, max_length=100)


class RoundCreate(BaseModel):
    scores: list[RoundScoreCreate]
    recorder_id: int | None = None
    events: list[RoundEvent] | None = Field(default=None, max_length=100)


class RoundUpdate(BaseModel):
    scores: list[RoundScoreCreate]


class RoundScore(BaseModel):
    player_id: int
    player_name: str
    delta: int


class Paid(BaseModel):
    payer: int
    receiver: int
    points: int


class Round(BaseModel):
    id: int
    number: int
    recorder_id: int | None
    recorder_ip: str | None
    created_at: datetime
    scores: list[RoundScore]
    events: list[RoundEvent] | None = None
    # Who paid whom; empty when the scores alone don't tell.
    paid: list[Paid] = []


class PersonScore(BaseModel):
    player_id: int
    delta: int


class AllTimeRound(BaseModel):
    id: int
    number: int
    session_id: int | None
    session_name: str | None
    scores: list[PersonScore]
    events: list[RoundEvent] | None
    paid: list[Paid]


class AllTimeStatistics(BaseModel):
    people: list[AllTimePerson]
    # Oldest first.
    rounds: list[AllTimeRound]


class RoundCreated(Round):
    # Lets the device that recorded the round take it back for a short while.
    undo_token: str


class AdminVerify(BaseModel):
    code: str


class AdminCodeChange(BaseModel):
    old_code: str
    new_code: AdminCode


class SessionCreate(BaseModel):
    name: Name
    # Who is playing, in seat order. More can join later.
    person_ids: list[int] = Field(default_factory=list, max_length=20)


class SessionUpdate(BaseModel):
    name: Name


class Session(BaseModel):
    id: int
    name: str
    created_at: datetime
    is_active: bool
    round_count: int = 0
    # Changes whenever a round is added, removed or corrected.
    revision: str = ""


Language = Literal["en", "zh"]
HandName = Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)]


class HandRule(BaseModel):
    """Something in a winning hand that adds points, e.g. all one suit or a flower."""
    id: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
    # Empty for the built-in ids, which the UI names in the chosen language.
    name: HandName = ""
    # What an added hand is called in each language; `name` is used where one is missing.
    translations: dict[Language, HandName] = Field(default_factory=dict)
    points: int = Field(ge=0, le=1000)
    # Can occur several times in one hand, adding the points each time.
    repeats: bool = False
    # Doubles the win instead of adding points; `points` is then how many times
    # it doubles (0 and 1 both mean once, 2 means x4).
    doubles: bool = False
    # Added after doubling, so a doubled win does not double these points.
    never_doubled: bool = False

    @model_validator(mode="after")
    def _sensible_doubling(self):
        if self.doubles and self.points > 10:
            raise ValueError("Doubles at most 10 times")
        return self


def _default_hands() -> list[HandRule]:
    """The rules of the "standard" set, used until someone changes them."""
    return [
        HandRule(id="triplets", points=1),
        HandRule(id="flush", points=3),
        HandRule(id="sevenPairs", points=3),
        HandRule(id="kong", points=1, repeats=True),
        HandRule(id="kongWin", points=0, doubles=True),
        HandRule(id="flower", points=1, repeats=True, never_doubled=True),
        HandRule(id="singleWait", points=1),
    ]


class HouseRules(BaseModel):
    base: int = Field(default=1, ge=0, le=1000)
    self_drawn: int = Field(default=1, ge=0, le=1000)
    # The most one win can be worth per paying player; None for no limit.
    max_points: int | None = Field(default=None, ge=1, le=100_000)
    pay_rule: Literal["discarder", "shared"] = "discarder"
    hands: list[HandRule] = Field(default_factory=_default_hands, max_length=40)

    @model_validator(mode="after")
    def _unique_ids(self):
        ids = [h.id for h in self.hands]
        if len(set(ids)) != len(ids):
            raise ValueError("Hand ids must be unique")
        return self


RuleSetId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]


class RuleSet(BaseModel):
    """A named set of house rules that can be put in use."""
    id: RuleSetId
    # Empty for the sets the app starts with, which the UI names in the chosen language.
    name: HandName = ""
    rules: HouseRules


class RuleSetUpdate(BaseModel):
    name: HandName = ""
    rules: HouseRules


class RuleSetChoice(BaseModel):
    id: RuleSetId


class RuleLibrary(BaseModel):
    # The set that scores new rounds.
    active: RuleSetId
    sets: list[RuleSet]
    # What each hand is called, in every set and in past rounds: {hand id: {language: name}}.
    names: dict[str, dict[Language, HandName]] = Field(default_factory=dict)


class AiStatus(BaseModel):
    enabled: bool


class RecapRequest(BaseModel):
    language: Language = "en"
    # Write a new one even if nothing changed since the last.
    again: bool = False


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class Chat(BaseModel):
    """The conversation so far, ending with the question to answer."""
    messages: list[ChatMessage] = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def _ends_with_question(self):
        if self.messages[-1].role != "user":
            raise ValueError("The last message must be a question")
        return self


class SpokenWin(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class HandToTranslate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class WinGuess(BaseModel):
    """What was understood; None where it was not said."""
    player: int
    source: int | Literal["all"] | None
    hands: dict[str, int]
