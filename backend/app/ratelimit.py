"""Per-user sliding-window rate limits (in memory: the API runs as one worker)."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException

_hits: dict[tuple[str, str], deque] = defaultdict(deque)
_lock = Lock()

MESSAGES = {
    "upload": "You have uploaded {n} reports in the last hour. Please wait a while, then try again.",
    "ask": "You have asked {n} questions in the last hour. Please wait a while, then try again.",
}


def check(user_id: str, action: str, limit: int, window: float = 3600.0) -> None:
    t = time.monotonic()
    with _lock:
        q = _hits[(user_id, action)]
        while q and t - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, MESSAGES.get(action, "Too many requests. Try again later.").format(n=limit))
        q.append(t)


def reset() -> None:
    with _lock:
        _hits.clear()
