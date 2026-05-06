from __future__ import annotations

from datetime import datetime
import re

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def to_camel(value: str) -> str:
    head, *tail = value.split("_")
    return head + "".join(part.capitalize() for part in tail)


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


PASSCODE_PATTERN = re.compile(r"^[A-Z0-9]{8}$")
ONE_TIME_PIN_PATTERN = re.compile(r"^[0-9]{6}$")


def normalize_passcode(value: str) -> str:
    if value != value.strip():
        raise ValueError("Passcode cannot contain leading or trailing spaces.")
    normalized = value.upper()
    if not PASSCODE_PATTERN.fullmatch(normalized):
        raise ValueError("Passcode must be 8 letters or numbers.")
    return normalized


def normalize_one_time_pin(value: str) -> str:
    if value != value.strip():
        raise ValueError("One-time PIN cannot contain leading or trailing spaces.")
    if not ONE_TIME_PIN_PATTERN.fullmatch(value):
        raise ValueError("One-time PIN must be 6 digits.")
    return value


class CreateRoomRequest(CamelModel):
    name: str = Field(min_length=1, max_length=80)
    passcode: str
    host_code: str = ""
    is_public: bool = True

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Room name is required.")
        return stripped

    @field_validator("passcode")
    @classmethod
    def normalize_room_passcode(cls, value: str) -> str:
        return normalize_passcode(value)


class RoomSummary(CamelModel):
    room_code: str
    name: str
    online_count: int
    is_public: bool = True
    created_at: datetime
    last_activity_at: datetime


class RoomDetail(RoomSummary):
    pass


class CreateRoomResponse(CamelModel):
    room: RoomSummary
    owner_key: str


class JoinRoomRequest(CamelModel):
    passcode: str | None = None
    one_time_pin: str | None = None
    nickname: str = Field(min_length=2, max_length=24)

    @field_validator("passcode")
    @classmethod
    def normalize_room_passcode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_passcode(value)

    @field_validator("one_time_pin")
    @classmethod
    def normalize_room_one_time_pin(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_one_time_pin(value)

    @field_validator("nickname")
    @classmethod
    def strip_nickname(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Nickname must be at least 2 characters.")
        return stripped

    @model_validator(mode="after")
    def require_join_secret(self) -> "JoinRoomRequest":
        if not self.passcode and not self.one_time_pin:
            raise ValueError("Enter a passcode or one-time PIN.")
        return self


class JoinRoomResponse(CamelModel):
    room_code: str
    room_name: str
    session_token: str
    color: str
    color_light: str
    ws_url: str


class OwnerRoomRequest(CamelModel):
    owner_key: str


class UpdateRoomVisibilityRequest(OwnerRoomRequest):
    is_public: bool


class OwnerRoomSettings(CamelModel):
    room_code: str
    is_public: bool
    passcode: str


class OneTimePinResponse(CamelModel):
    one_time_pin: str
    expires_in_minutes: int


class AdminRequest(CamelModel):
    admin_key: str


class AdminJoinRoomRequest(AdminRequest):
    nickname: str = Field(default="Admin", min_length=2, max_length=24)

    @field_validator("nickname")
    @classmethod
    def strip_nickname(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Nickname must be at least 2 characters.")
        return stripped


class ErrorResponse(CamelModel):
    detail: str
