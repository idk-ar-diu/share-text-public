from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketException, status
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.core.config import Settings, get_settings
from app.db.session import build_engine, init_db
from app.models.room import Room, RoomDocument, RoomOneTimePin, RoomSecret, RoomSettings  # noqa: F401
from app.services.auth import decode_session_token
from app.services.collaboration import FastAPIWebsocketChannel, PersistenceContext, ShareTextWebsocketServer
from app.services.rate_limit import JoinFailureTracker, SimpleRateLimiter
from app.services.rooms import RoomRepository, normalize_room_code
from sqlmodel import Session


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved_settings = settings or get_settings()
    engine = build_engine(resolved_settings.database_url)
    persistence = PersistenceContext(engine=engine)
    websocket_server = ShareTextWebsocketServer(persistence)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db(engine)
        app.state.settings = resolved_settings
        app.state.engine = engine
        app.state.persistence = persistence
        app.state.websocket_server = websocket_server
        app.state.rate_limiter = SimpleRateLimiter()
        app.state.join_failure_tracker = JoinFailureTracker()
        await websocket_server.__aenter__()
        try:
            yield
        finally:
            await websocket_server.__aexit__(None, None, None)

    app = FastAPI(title=resolved_settings.app_name, lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.frontend_origins,
        allow_origin_regex=resolved_settings.frontend_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(router)

    @app.websocket("/ws/rooms/{room_code}")
    async def room_websocket(websocket: WebSocket, room_code: str) -> None:
        token = websocket.query_params.get("token")
        if not token:
            raise WebSocketException(code=status.WS_1008_POLICY_VIOLATION, reason="Missing token.")

        try:
            identity = decode_session_token(token, resolved_settings)
        except Exception as exc:  # pragma: no cover - FastAPI handles the close frame.
            raise WebSocketException(
                code=status.WS_1008_POLICY_VIOLATION,
                reason="Invalid session token.",
            ) from exc

        normalized_code = normalize_room_code(room_code)
        if identity.room_code != normalized_code:
            raise WebSocketException(
                code=status.WS_1008_POLICY_VIOLATION,
                reason="Token does not match room.",
            )

        with Session(engine) as session:
            repository = RoomRepository(session)
            room = repository.get_room(normalized_code)
            if room is None:
                await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Room not found.")
                return

        await websocket.accept()
        channel = FastAPIWebsocketChannel(websocket, normalized_code)
        await websocket_server.serve(channel)

    return app


app = create_app()
