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


class PlayerUpdate(BaseModel):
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


class Round(BaseModel):
    id: int
    number: int
    recorder_id: int | None
    recorder_ip: str | None
    created_at: datetime
    scores: list[RoundScore]
    events: list[RoundEvent] | None = None


class AllTimeRound(BaseModel):
    id: int
    number: int
    session_name: str | None
    events: list[RoundEvent]


class AllTimeStatistics(BaseModel):
    people: list[AllTimePerson]
    # Only rounds that recorded their wins.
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


class HandRule(BaseModel):
    """Something in a winning hand that adds points, e.g. all one suit or a flower."""
    id: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
    # Empty for the built-in ids, which the UI names in the chosen language.
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)] = ""
    points: int = Field(ge=0, le=1000)
    # Can occur several times in one hand, adding the points each time.
    repeats: bool = False
    # Doubles the win instead of adding points.
    doubles: bool = False
    # Added after doubling, so a doubled win does not double these points.
    never_doubled: bool = False


def _default_hands() -> list[HandRule]:
    return [
        HandRule(id="triplets", points=1),
        HandRule(id="flush", points=3),
        HandRule(id="sevenPairs", points=3),
        HandRule(id="kong", points=1, repeats=True),
        HandRule(id="kongWin", points=0, doubles=True),
        HandRule(id="flower", points=1, repeats=True, never_doubled=True),
    ]


class HouseRules(BaseModel):
    base: int = Field(default=1, ge=0, le=1000)
    self_drawn: int = Field(default=0, ge=0, le=1000)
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
