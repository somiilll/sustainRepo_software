from datetime import datetime, time, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DEFAULT_DUE_TIME = "17:00"


def derive_due_at(due_date: Any, tz_name: Optional[str], due_config: Optional[dict] = None) -> Optional[datetime]:
    """Due moment (UTC) for a BRSR/GRI question: the chosen due date at the due time in the assignment timezone."""
    if not due_date:
        return None
    if isinstance(due_date, str):
        try:
            due_date = datetime.fromisoformat(due_date.replace("Z", "+00:00"))
        except ValueError:
            return None
    try:
        zone = ZoneInfo(tz_name or "UTC")
    except ZoneInfoNotFoundError:
        zone = ZoneInfo("UTC")
    hour, minute = map(int, ((due_config or {}).get("time") or DEFAULT_DUE_TIME).split(":"))
    return datetime.combine(due_date.date(), time(hour, minute), tzinfo=zone).astimezone(timezone.utc)
