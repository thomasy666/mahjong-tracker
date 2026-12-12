from sqlalchemy import Column, Integer, JSON, String, Text, ForeignKey, DateTime, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from .database import Base

class Session(Base):
    __tablename__ = "sessions"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    created_at = Column(DateTime, server_default=func.now())
    is_active = Column(Boolean, default=False)
    rounds = relationship("Round", back_populates="session")
    players = relationship("Player", back_populates="session")

class Person(Base):
    """Someone who plays, across all sessions. See people.py."""
    __tablename__ = "people"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    color = Column(String(7), nullable=False, default="#808080")
    avatar_path = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    # Set when someone with rounds is deleted: gone from every list and the
    # all-time statistics, but past rounds keep their name and can bring them back.
    deleted_at = Column(DateTime, nullable=True)

class Player(Base):
    """One person's seat in one session."""
    __tablename__ = "players"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=True)
    person_id = Column(Integer, ForeignKey("people.id"), nullable=True, index=True)
    name = Column(String(100), nullable=False)
    color = Column(String(7), default="#808080")
    avatar_path = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    # Set when a player with round history is removed: they disappear from
    # score entry but stay in history/standings so rounds remain zero-sum.
    removed_at = Column(DateTime, nullable=True)
    scores = relationship("RoundScore", back_populates="player")
    session = relationship("Session", back_populates="players")

class Round(Base):
    __tablename__ = "rounds"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=True)
    recorder_id = Column(Integer, ForeignKey("players.id"), nullable=True)
    recorder_ip = Column(String(45), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    # Set when a round is corrected, so other devices notice the change.
    updated_at = Column(DateTime, nullable=True)
    # The wins behind the scores, for statistics. Null for hand-typed rounds.
    events = Column(JSON(none_as_null=True), nullable=True)
    scores = relationship("RoundScore", back_populates="round", cascade="all, delete-orphan")
    recorder = relationship("Player")
    session = relationship("Session", back_populates="rounds")

class RoundScore(Base):
    __tablename__ = "round_scores"
    id = Column(Integer, primary_key=True, index=True)
    round_id = Column(Integer, ForeignKey("rounds.id", ondelete="CASCADE"), nullable=False)
    player_id = Column(Integer, ForeignKey("players.id"), nullable=False)
    delta = Column(Integer, nullable=False)
    round = relationship("Round", back_populates="scores")
    player = relationship("Player", back_populates="scores")

class Setting(Base):
    __tablename__ = "settings"
    key = Column(String(50), primary_key=True)
    value = Column(Text, nullable=False)
