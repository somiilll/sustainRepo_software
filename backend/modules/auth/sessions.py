"""Server-side login sessions: the backend decides whether a session is still active."""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

from fastapi import HTTPException

from app.config.env import (
    REFRESH_ROTATION_GRACE_SECONDS,
    REFRESH_TOKEN_EXPIRE_DAYS,
    SESSION_ACTIVITY_THROTTLE_SECONDS,
    SESSION_INACTIVITY_MINUTES,
)
from shared.database.mongo import db

SESSION_EXPIRED_DETAIL = "Your session expired due to inactivity. Please log in again."
_indexed = False


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _cutoff() -> datetime:
    return _now() - timedelta(minutes=SESSION_INACTIVITY_MINUTES)


def _expired() -> HTTPException:
    return HTTPException(status_code=401, detail=SESSION_EXPIRED_DETAIL)


async def _ensure_indexes() -> None:
    global _indexed
    if _indexed:
        return
    await db.auth_sessions.create_index("sid", unique=True)
    await db.auth_sessions.create_index("expires_at", expireAfterSeconds=0)
    _indexed = True


async def create_session(user_id: str) -> Tuple[str, str]:
    """Open a session at login. Returns (session id, first refresh-token id)."""
    await _ensure_indexes()
    now, sid, jti = _now(), str(uuid.uuid4()), str(uuid.uuid4())
    await db.auth_sessions.insert_one({
        "sid": sid, "user_id": user_id, "status": "active",
        "created_at": now, "last_activity_at": now,
        "expires_at": now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        "refresh_jti": jti, "prev_jti": None, "rotated_at": None,
    })
    return sid, jti


async def _close(sid: str, status: str) -> None:
    await db.auth_sessions.update_one({"sid": sid, "status": "active"}, {"$set": {"status": status, "ended_at": _now()}})


async def verify_session(sid: Optional[str], user_id: str, touch: bool = True) -> None:
    """Reject an expired/revoked session; otherwise record activity (throttled, never revives)."""
    if not sid:
        raise _expired()
    doc = await db.auth_sessions.find_one(
        {"sid": sid, "user_id": user_id, "status": "active"}, {"_id": 0, "last_activity_at": 1, "expires_at": 1}
    )
    now = _now()
    if not doc or _aware(doc["last_activity_at"]) < _cutoff() or _aware(doc["expires_at"]) < now:
        await _close(sid, "expired")
        raise _expired()
    if touch and (now - _aware(doc["last_activity_at"])).total_seconds() >= SESSION_ACTIVITY_THROTTLE_SECONDS:
        result = await db.auth_sessions.update_one(
            {"sid": sid, "status": "active", "last_activity_at": {"$gte": _cutoff()}},
            {"$set": {"last_activity_at": now}},
        )
        if not result.matched_count:
            await _close(sid, "expired")
            raise _expired()


async def rotate_refresh(sid: Optional[str], user_id: str, jti: Optional[str]) -> str:
    """Validate a refresh token against its session and return the refresh-token id to issue next.

    Activity is deliberately not recorded here, so background refreshes cannot keep an idle session alive.
    """
    if not sid or not jti:
        raise _expired()
    now, cutoff = _now(), _cutoff()
    live = {"sid": sid, "user_id": user_id, "status": "active", "last_activity_at": {"$gte": cutoff}, "expires_at": {"$gt": now}}
    new_jti = str(uuid.uuid4())
    rotated = await db.auth_sessions.find_one_and_update(
        {**live, "refresh_jti": jti},
        {"$set": {"refresh_jti": new_jti, "prev_jti": jti, "rotated_at": now}},
    )
    if rotated:
        return new_jti
    grace = await db.auth_sessions.find_one(
        {**live, "prev_jti": jti, "rotated_at": {"$gte": now - timedelta(seconds=REFRESH_ROTATION_GRACE_SECONDS)}},
        {"_id": 0, "refresh_jti": 1},
    )
    if grace:
        return grace["refresh_jti"]
    await _close(sid, "expired")
    raise _expired()


async def is_session_active(sid: Optional[str], user_id: str) -> bool:
    if not sid:
        return False
    return bool(await db.auth_sessions.find_one(
        {"sid": sid, "user_id": user_id, "status": "active", "last_activity_at": {"$gte": _cutoff()}, "expires_at": {"$gt": _now()}},
        {"_id": 1},
    ))


async def revoke_session(sid: Optional[str]) -> None:
    if sid:
        await _close(sid, "revoked")
