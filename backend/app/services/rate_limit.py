from __future__ import annotations

from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status


class SimpleRateLimiter:
    def __init__(self) -> None:
        self._events: dict[str, deque[datetime]] = defaultdict(deque)

    def enforce(self, key: str, *, limit: int, window_seconds: int, message: str) -> None:
        now = datetime.now(timezone.utc)
        window_start = now - timedelta(seconds=window_seconds)
        events = self._events[key]
        while events and events[0] < window_start:
            events.popleft()
        if len(events) >= limit:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=message)
        events.append(now)


class JoinFailureTracker:
    def __init__(self) -> None:
        self._events: dict[str, deque[datetime]] = defaultdict(deque)
        self._blocked_until: dict[str, datetime] = {}

    def ensure_allowed(self, key: str) -> None:
        blocked_until = self._blocked_until.get(key)
        if blocked_until and blocked_until > datetime.now(timezone.utc):
            seconds_left = int((blocked_until - datetime.now(timezone.utc)).total_seconds())
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many incorrect passcode attempts. Try again in {seconds_left}s.",
            )

    def register_failure(self, key: str) -> None:
        now = datetime.now(timezone.utc)
        window_start = now - timedelta(minutes=5)
        events = self._events[key]
        while events and events[0] < window_start:
            events.popleft()
        events.append(now)
        if len(events) >= 5:
            self._blocked_until[key] = now + timedelta(minutes=10)
            events.clear()

    def reset(self, key: str) -> None:
        self._events.pop(key, None)
        self._blocked_until.pop(key, None)
