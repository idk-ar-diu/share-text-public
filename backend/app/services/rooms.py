from __future__ import annotations

from datetime import timedelta
from secrets import choice
from string import ascii_uppercase, digits

from sqlmodel import Session, select

from app.models.room import Room, RoomDocument, RoomOneTimePin, RoomSecret, RoomSettings, utc_now
from app.services.auth import hash_passcode, verify_passcode


ROOM_CODE_ALPHABET = "".join(char for char in (ascii_uppercase + digits) if char not in "01ILO")
ONE_TIME_PIN_ALPHABET = digits


def normalize_room_code(room_code: str) -> str:
    return room_code.strip().upper()


class RoomRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_active_rooms(self, *, limit: int) -> list[Room]:
        statement = select(Room).order_by(Room.last_activity_at.desc()).limit(limit * 3)
        rooms: list[Room] = []
        for room in self.session.exec(statement):
            if self.is_room_public(room):
                rooms.append(room)
            if len(rooms) == limit:
                break
        return rooms

    def list_all_rooms(self, *, limit: int) -> list[Room]:
        statement = select(Room).order_by(Room.last_activity_at.desc()).limit(limit)
        return list(self.session.exec(statement))

    def get_room(self, room_code: str) -> Room | None:
        statement = select(Room).where(Room.room_code == normalize_room_code(room_code))
        return self.session.exec(statement).first()

    def create_room(self, *, name: str, passcode: str, is_public: bool, owner_key: str) -> Room:
        room = Room(room_code=self._generate_room_code(), name=name.strip(), pin_hash=hash_passcode(passcode))
        room_document = RoomDocument(room_id=0)
        self.session.add(room)
        self.session.commit()
        self.session.refresh(room)
        room_document.room_id = room.id or 0
        room_settings = RoomSettings(room_id=room.id or 0, is_public=is_public)
        room_secret = RoomSecret(
            room_id=room.id or 0,
            owner_key_hash=hash_passcode(owner_key),
            passcode=passcode,
        )
        self.session.add(room_document)
        self.session.add(room_settings)
        self.session.add(room_secret)
        self.session.commit()
        return room

    def is_room_public(self, room: Room) -> bool:
        settings = self.get_room_settings(room)
        return True if settings is None else settings.is_public

    def get_room_settings(self, room: Room) -> RoomSettings | None:
        statement = select(RoomSettings).where(RoomSettings.room_id == room.id)
        return self.session.exec(statement).first()

    def set_room_visibility(self, room: Room, *, is_public: bool) -> RoomSettings:
        settings = self.get_room_settings(room)
        if settings is None:
            settings = RoomSettings(room_id=room.id or 0)
        settings.is_public = is_public
        settings.updated_at = utc_now()
        room.updated_at = utc_now()
        self.session.add(room)
        self.session.add(settings)
        self.session.commit()
        self.session.refresh(settings)
        return settings

    def get_room_secret(self, room: Room) -> RoomSecret | None:
        statement = select(RoomSecret).where(RoomSecret.room_id == room.id)
        return self.session.exec(statement).first()

    def verify_owner_key(self, room: Room, owner_key: str) -> bool:
        secret = self.get_room_secret(room)
        return secret is not None and verify_passcode(secret.owner_key_hash, owner_key)

    def generate_one_time_pin(self, room: Room, *, expires_in_minutes: int = 30) -> str:
        pin = self._generate_one_time_pin()
        now = utc_now()
        self.session.add(
            RoomOneTimePin(
                room_id=room.id or 0,
                pin_hash=hash_passcode(pin),
                created_at=now,
                expires_at=now + timedelta(minutes=expires_in_minutes),
            )
        )
        self.session.commit()
        return pin

    def consume_one_time_pin(self, room: Room, pin: str) -> bool:
        now = utc_now()
        statement = (
            select(RoomOneTimePin)
            .where(RoomOneTimePin.room_id == room.id)
            .where(RoomOneTimePin.used_at.is_(None))
            .where(RoomOneTimePin.expires_at > now)
            .order_by(RoomOneTimePin.created_at.desc())
        )
        for one_time_pin in self.session.exec(statement):
            if verify_passcode(one_time_pin.pin_hash, pin):
                one_time_pin.used_at = now
                self.session.add(one_time_pin)
                self.session.commit()
                return True
        return False

    def get_snapshot(self, room_code: str) -> bytes | None:
        room = self.get_room(room_code)
        if room is None:
            return None
        statement = select(RoomDocument).where(RoomDocument.room_id == room.id)
        document = self.session.exec(statement).first()
        return None if document is None else document.ydoc_snapshot

    def save_snapshot(self, room_code: str, *, snapshot: bytes, plain_text_preview: str) -> None:
        room = self.get_room(room_code)
        if room is None:
            return
        room.updated_at = utc_now()
        room.last_activity_at = utc_now()
        statement = select(RoomDocument).where(RoomDocument.room_id == room.id)
        document = self.session.exec(statement).first()
        if document is None:
            document = RoomDocument(room_id=room.id or 0)
        document.ydoc_snapshot = snapshot
        document.plain_text_preview = plain_text_preview[:2000]
        document.updated_at = utc_now()
        self.session.add(room)
        self.session.add(document)
        self.session.commit()

    def touch_activity(self, room_code: str) -> None:
        room = self.get_room(room_code)
        if room is None:
            return
        room.updated_at = utc_now()
        room.last_activity_at = utc_now()
        self.session.add(room)
        self.session.commit()

    def delete_room(self, room_code: str) -> bool:
        room = self.get_room(room_code)
        if room is None:
            return False

        for model in (RoomOneTimePin, RoomSecret, RoomSettings, RoomDocument):
            statement = select(model).where(model.room_id == room.id)
            for item in self.session.exec(statement):
                self.session.delete(item)

        self.session.delete(room)
        self.session.commit()
        return True

    def _generate_room_code(self) -> str:
        while True:
            room_code = "".join(choice(ROOM_CODE_ALPHABET) for _ in range(6))
            if self.get_room(room_code) is None:
                return room_code

    def _generate_one_time_pin(self) -> str:
        return "".join(choice(ONE_TIME_PIN_ALPHABET) for _ in range(6))
