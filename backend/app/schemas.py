from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
AdminCode = Annotated[str, StringConstraints(min_length=4, max_length=64)]


class PlayerCreate(BaseModel):
    name: Name
    color: Color = "#808080"


class PlayerUpdate(BaseModel):
    name: Name | None = None
    color: Color | None = None


class Player(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    color: str
    avatar_path: str | None
    created_at: datetime
    score: int = 0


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


class RoundScoreCreate(BaseModel):
    player_id: int
    delta: int = Field(ge=-1_000_000, le=1_000_000)


class RoundCreate(BaseModel):
    scores: list[RoundScoreCreate]
    recorder_id: int | None = None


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
    # Bring the current players (without their scores) into the new session.
    copy_players: bool = False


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
