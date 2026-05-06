from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _normalize_url(url: str) -> str:
    return url.rstrip("/")


@dataclass(slots=True)
class Settings:
    app_name: str
    frontend_origins: list[str]
    frontend_origin_regex: str | None
    public_backend_url: str
    database_url: str
    jwt_secret: str
    jwt_ttl_minutes: int
    active_room_limit: int
    room_create_key: str
    admin_key: str

    @property
    def websocket_base_url(self) -> str:
        if self.public_backend_url.startswith("https://"):
            return self.public_backend_url.replace("https://", "wss://", 1) + "/ws/rooms"
        return self.public_backend_url.replace("http://", "ws://", 1) + "/ws/rooms"


def get_settings() -> Settings:
    backend_root = Path(__file__).resolve().parents[2]
    data_dir = backend_root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    frontend_origins = [
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGIN", "http://localhost:3000").split(",")
        if origin.strip()
    ]
    frontend_origin_regex = os.getenv(
        "FRONTEND_ORIGIN_REGEX",
        r"^https?://("
        r"localhost|"
        r"127\.0\.0\.1|"
        r"10(?:\.\d{1,3}){3}|"
        r"192\.168(?:\.\d{1,3}){2}|"
        r"172\.(1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2}|"
        r"100(?:\.\d{1,3}){3}"
        r")(:\d+)?$",
    )
    public_backend_url = _normalize_url(os.getenv("PUBLIC_BACKEND_URL", "http://localhost:8000"))

    return Settings(
        app_name="Share Text API",
        frontend_origins=frontend_origins,
        frontend_origin_regex=frontend_origin_regex or None,
        public_backend_url=public_backend_url,
        database_url=os.getenv("DATABASE_URL", f"sqlite:///{(data_dir / 'app.db').as_posix()}"),
        jwt_secret=os.getenv("JWT_SECRET", "share-text-dev-secret"),
        jwt_ttl_minutes=int(os.getenv("JWT_TTL_MINUTES", "180")),
        active_room_limit=int(os.getenv("ACTIVE_ROOM_LIMIT", "24")),
        room_create_key=os.getenv("ROOM_CREATE_KEY", "share-text-dev-create-key"),
        admin_key=os.getenv("ADMIN_KEY", "share-text-dev-admin-key"),
    )
