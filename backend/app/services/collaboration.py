from __future__ import annotations

from dataclasses import dataclass

from fastapi import WebSocket, WebSocketDisconnect
from pycrdt import Channel, Doc, Text
from pycrdt.websocket import WebsocketServer, YRoom
from sqlalchemy.engine import Engine
from sqlmodel import Session

from app.services.rooms import RoomRepository


class FastAPIWebsocketChannel(Channel):
    def __init__(self, websocket: WebSocket, path: str):
        self.websocket = websocket
        self._path = path

    @property
    def path(self) -> str:
        return self._path

    def __aiter__(self):
        return self

    async def __anext__(self) -> bytes:
        return await self.recv()

    async def send(self, message: bytes) -> None:
        await self.websocket.send_bytes(message)

    async def recv(self) -> bytes:
        try:
            return await self.websocket.receive_bytes()
        except WebSocketDisconnect as exc:
            raise StopAsyncIteration() from exc


@dataclass(slots=True)
class PersistenceContext:
    engine: Engine

    def save_snapshot(self, room_code: str, snapshot: bytes, plain_text_preview: str) -> None:
        with Session(self.engine) as session:
            repository = RoomRepository(session)
            repository.save_snapshot(
                room_code,
                snapshot=snapshot,
                plain_text_preview=plain_text_preview,
            )

    def load_snapshot(self, room_code: str) -> bytes | None:
        with Session(self.engine) as session:
            repository = RoomRepository(session)
            return repository.get_snapshot(room_code)


class ShareTextRoom(YRoom):
    def __init__(self, room_code: str, persistence: PersistenceContext):
        initial_doc = Doc()
        snapshot = persistence.load_snapshot(room_code)
        if snapshot:
            initial_doc.apply_update(snapshot)
        if "content" not in set(initial_doc.keys()):
            initial_doc["content"] = Text("")

        super().__init__(ydoc=initial_doc)
        self.room_code = room_code
        self.persistence = persistence
        self.ytext = self.ydoc.get("content", type=Text)

    def persist_room(self) -> None:
        self.persistence.save_snapshot(
            self.room_code,
            snapshot=self.ydoc.get_update(),
            plain_text_preview=str(self.ytext.to_py()),
        )

    async def stop(self) -> None:
        self.persist_room()
        await super().stop()


class ShareTextWebsocketServer(WebsocketServer):
    def __init__(self, persistence: PersistenceContext):
        super().__init__(auto_clean_rooms=True)
        self.persistence = persistence

    async def get_room(self, name: str) -> YRoom:
        if name not in self.rooms:
            self.rooms[name] = ShareTextRoom(name, self.persistence)
        room = self.rooms[name]
        await self.start_room(room)
        return room

    def online_count(self, room_code: str) -> int:
        room = self.rooms.get(room_code)
        if room is None:
            return 0
        return len(room.clients)
