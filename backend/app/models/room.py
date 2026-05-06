from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Column, LargeBinary, UniqueConstraint
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Room(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    room_code: str = Field(index=True, unique=True, max_length=12)
    name: str = Field(max_length=80)
    pin_hash: str
    created_at: datetime = Field(default_factory=utc_now, nullable=False)
    updated_at: datetime = Field(default_factory=utc_now, nullable=False)
    last_activity_at: datetime = Field(default_factory=utc_now, nullable=False, index=True)


class RoomDocument(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("room_id"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    room_id: int = Field(foreign_key="room.id", index=True)
    ydoc_snapshot: bytes | None = Field(
        default=None,
        sa_column=Column(LargeBinary, nullable=True),
    )
    plain_text_preview: str = Field(default="", max_length=2000)
    updated_at: datetime = Field(default_factory=utc_now, nullable=False, index=True)


class RoomSettings(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("room_id"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    room_id: int = Field(foreign_key="room.id", index=True)
    is_public: bool = Field(default=True, nullable=False, index=True)
    updated_at: datetime = Field(default_factory=utc_now, nullable=False, index=True)


class RoomSecret(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("room_id"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    room_id: int = Field(foreign_key="room.id", index=True)
    owner_key_hash: str
    passcode: str
    updated_at: datetime = Field(default_factory=utc_now, nullable=False, index=True)


class RoomOneTimePin(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    room_id: int = Field(foreign_key="room.id", index=True)
    pin_hash: str
    created_at: datetime = Field(default_factory=utc_now, nullable=False)
    expires_at: datetime = Field(nullable=False, index=True)
    used_at: datetime | None = Field(default=None, nullable=True, index=True)
