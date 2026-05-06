from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    settings = Settings(
        app_name="Share Text Test API",
        frontend_origins=["http://localhost:3000"],
        frontend_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
        public_backend_url="http://testserver",
        database_url=f"sqlite:///{(tmp_path / 'test.db').as_posix()}",
        jwt_secret="test-secret-with-at-least-thirty-two-bytes",
        jwt_ttl_minutes=180,
        active_room_limit=24,
        room_create_key="test-room-create-key",
        admin_key="test-admin-key",
    )
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client
