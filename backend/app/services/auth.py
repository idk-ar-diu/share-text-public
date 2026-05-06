from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from hashlib import blake2b
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, VerifyMismatchError

from app.core.config import Settings


PASSWORD_HASHER = PasswordHasher()
USER_COLORS = [
    {"color": "#0f766e", "light": "#99f6e4"},
    {"color": "#ea580c", "light": "#fed7aa"},
    {"color": "#be123c", "light": "#fecdd3"},
    {"color": "#4338ca", "light": "#c7d2fe"},
    {"color": "#15803d", "light": "#bbf7d0"},
    {"color": "#7c2d12", "light": "#fdba74"},
    {"color": "#1d4ed8", "light": "#bfdbfe"},
    {"color": "#9f1239", "light": "#fbcfe8"},
]


@dataclass(slots=True)
class SessionIdentity:
    room_code: str
    nickname: str
    session_id: str
    color: str
    color_light: str
    expires_at: datetime


def hash_passcode(passcode: str) -> str:
    return PASSWORD_HASHER.hash(passcode)


def verify_passcode(passcode_hash: str, passcode: str) -> bool:
    try:
        return PASSWORD_HASHER.verify(passcode_hash, passcode)
    except (VerificationError, VerifyMismatchError):
        return False


def build_user_identity(room_code: str, nickname: str, settings: Settings) -> tuple[SessionIdentity, str]:
    session_id = str(uuid4())
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_ttl_minutes)
    color_index = int(blake2b(session_id.encode("utf-8"), digest_size=2).hexdigest(), 16) % len(
        USER_COLORS
    )
    palette = USER_COLORS[color_index]
    identity = SessionIdentity(
        room_code=room_code,
        nickname=nickname,
        session_id=session_id,
        color=palette["color"],
        color_light=palette["light"],
        expires_at=expires_at,
    )
    payload = {
        "sub": identity.session_id,
        "room_code": identity.room_code,
        "nickname": identity.nickname,
        "color": identity.color,
        "color_light": identity.color_light,
        "exp": int(identity.expires_at.timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm="HS256")
    return identity, token


def decode_session_token(token: str, settings: Settings) -> SessionIdentity:
    payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    return SessionIdentity(
        room_code=payload["room_code"],
        nickname=payload["nickname"],
        session_id=payload["sub"],
        color=payload["color"],
        color_light=payload["color_light"],
        expires_at=datetime.fromtimestamp(payload["exp"], tz=timezone.utc),
    )
