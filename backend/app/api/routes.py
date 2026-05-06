from __future__ import annotations

from hmac import compare_digest
from secrets import token_urlsafe

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlmodel import Session

from app.schemas import (
    AdminJoinRoomRequest,
    AdminRequest,
    CreateRoomRequest,
    CreateRoomResponse,
    JoinRoomRequest,
    JoinRoomResponse,
    OneTimePinResponse,
    OwnerRoomRequest,
    OwnerRoomSettings,
    RoomDetail,
    RoomSummary,
    UpdateRoomVisibilityRequest,
)
from app.services.auth import build_user_identity, verify_passcode
from app.services.rooms import RoomRepository, normalize_room_code


router = APIRouter(prefix="/api")


def get_public_backend_url(request: Request) -> str:
    configured_url = request.app.state.settings.public_backend_url
    if configured_url and "localhost" not in configured_url and "127.0.0.1" not in configured_url:
        return configured_url
    return str(request.base_url).rstrip("/")


def get_public_websocket_url(request: Request) -> str:
    backend_url = get_public_backend_url(request)
    if backend_url.startswith("https://"):
        return backend_url.replace("https://", "wss://", 1) + "/ws/rooms"
    return backend_url.replace("http://", "ws://", 1) + "/ws/rooms"


def get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    if request.client is None:
        return "unknown"
    return request.client.host


def get_session(request: Request) -> Session:
    with Session(request.app.state.engine) as session:
        yield session


def get_repository(session: Session = Depends(get_session)) -> RoomRepository:
    return RoomRepository(session)


def build_room_summary(request: Request, repository: RoomRepository, room) -> RoomSummary:
    return RoomSummary(
        room_code=room.room_code,
        name=room.name,
        online_count=request.app.state.websocket_server.online_count(room.room_code),
        is_public=repository.is_room_public(room),
        created_at=room.created_at,
        last_activity_at=room.last_activity_at,
    )


def require_owner_room(room_code: str, owner_key: str, repository: RoomRepository):
    room = repository.get_room(room_code)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")
    if not repository.verify_owner_key(room, owner_key):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid owner key.")
    return room


def require_admin(payload: AdminRequest, request: Request) -> None:
    if not compare_digest(payload.admin_key, request.app.state.settings.admin_key):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid admin key.")


@router.get("/health")
def healthcheck() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/rooms", response_model=list[RoomSummary])
def list_rooms(request: Request, scope: str = "active", repository: RoomRepository = Depends(get_repository)):
    if scope != "active":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported scope.")

    rooms = repository.list_active_rooms(limit=request.app.state.settings.active_room_limit)
    return [build_room_summary(request, repository, room) for room in rooms]


@router.post("/rooms", response_model=CreateRoomResponse, status_code=status.HTTP_201_CREATED)
def create_room(
    payload: CreateRoomRequest,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    if not compare_digest(payload.host_code, request.app.state.settings.room_create_key):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid host code.")

    client_ip = get_client_ip(request)
    request.app.state.rate_limiter.enforce(
        f"create-room:{client_ip}",
        limit=3,
        window_seconds=60,
        message="Too many room creations. Please wait a minute.",
    )
    owner_key = token_urlsafe(24)
    room = repository.create_room(
        name=payload.name,
        passcode=payload.passcode,
        is_public=payload.is_public,
        owner_key=owner_key,
    )
    return CreateRoomResponse(
        room=build_room_summary(request, repository, room),
        owner_key=owner_key,
    )


@router.get("/rooms/{room_code}", response_model=RoomDetail)
def get_room(
    room_code: str,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    room = repository.get_room(room_code)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")
    return RoomDetail(**build_room_summary(request, repository, room).model_dump())


@router.post("/rooms/{room_code}/join", response_model=JoinRoomResponse)
def join_room(
    room_code: str,
    payload: JoinRoomRequest,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    normalized_code = normalize_room_code(room_code)
    client_ip = get_client_ip(request)
    request.app.state.rate_limiter.enforce(
        f"join-room:{client_ip}",
        limit=40,
        window_seconds=60,
        message="Too many join attempts. Please wait a minute.",
    )
    failure_key = f"{normalized_code}:{client_ip}"
    request.app.state.join_failure_tracker.ensure_allowed(failure_key)

    room = repository.get_room(normalized_code)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")
    joined_with_passcode = payload.passcode is not None and verify_passcode(room.pin_hash, payload.passcode)
    joined_with_one_time_pin = (
        payload.one_time_pin is not None and repository.consume_one_time_pin(room, payload.one_time_pin)
    )
    if not joined_with_passcode and not joined_with_one_time_pin:
        request.app.state.join_failure_tracker.register_failure(failure_key)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect passcode or one-time PIN.")

    request.app.state.join_failure_tracker.reset(failure_key)
    repository.touch_activity(normalized_code)
    identity, token = build_user_identity(normalized_code, payload.nickname, request.app.state.settings)
    return JoinRoomResponse(
        room_code=normalized_code,
        room_name=room.name,
        session_token=token,
        color=identity.color,
        color_light=identity.color_light,
        ws_url=get_public_websocket_url(request),
    )


@router.post("/rooms/{room_code}/owner", response_model=OwnerRoomSettings)
def get_owner_room_settings(
    room_code: str,
    payload: OwnerRoomRequest,
    repository: RoomRepository = Depends(get_repository),
):
    room = require_owner_room(room_code, payload.owner_key, repository)
    secret = repository.get_room_secret(room)
    if secret is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room owner settings not found.")
    return OwnerRoomSettings(
        room_code=room.room_code,
        is_public=repository.is_room_public(room),
        passcode=secret.passcode,
    )


@router.patch("/rooms/{room_code}/visibility", response_model=RoomDetail)
def update_room_visibility(
    room_code: str,
    payload: UpdateRoomVisibilityRequest,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    room = require_owner_room(room_code, payload.owner_key, repository)
    repository.set_room_visibility(room, is_public=payload.is_public)
    return RoomDetail(**build_room_summary(request, repository, room).model_dump())


@router.post("/rooms/{room_code}/one-time-pin", response_model=OneTimePinResponse)
def create_one_time_pin(
    room_code: str,
    payload: OwnerRoomRequest,
    repository: RoomRepository = Depends(get_repository),
):
    room = require_owner_room(room_code, payload.owner_key, repository)
    return OneTimePinResponse(one_time_pin=repository.generate_one_time_pin(room), expires_in_minutes=30)


@router.post("/admin/rooms", response_model=list[RoomSummary])
def list_admin_rooms(
    payload: AdminRequest,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    require_admin(payload, request)
    rooms = repository.list_all_rooms(limit=request.app.state.settings.active_room_limit)
    return [build_room_summary(request, repository, room) for room in rooms]


@router.post("/admin/rooms/{room_code}/join", response_model=JoinRoomResponse)
def admin_join_room(
    room_code: str,
    payload: AdminJoinRoomRequest,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    require_admin(payload, request)
    normalized_code = normalize_room_code(room_code)
    room = repository.get_room(normalized_code)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")

    repository.touch_activity(normalized_code)
    identity, token = build_user_identity(normalized_code, payload.nickname, request.app.state.settings)
    return JoinRoomResponse(
        room_code=normalized_code,
        room_name=room.name,
        session_token=token,
        color=identity.color,
        color_light=identity.color_light,
        ws_url=get_public_websocket_url(request),
    )


@router.post("/admin/rooms/{room_code}/delete", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_room(
    room_code: str,
    payload: AdminRequest,
    request: Request,
    repository: RoomRepository = Depends(get_repository),
):
    require_admin(payload, request)
    if not repository.delete_room(room_code):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")
