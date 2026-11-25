"""Input rules shared by every data-entry contract: numbers are never negative and percentages never exceed 100."""
import re
from typing import Any, Optional

_NUMERIC_TEXT = re.compile(r"^-?\d+(\.\d+)?$")
_PERCENT_KEY = re.compile(r"percent|percentage|pct|%", re.IGNORECASE)
_TEXT_KEYS = {"unit", "justification", "notes", "description", "name", "id"}


def is_percent_key(key: str) -> bool:
    return bool(_PERCENT_KEY.search(key or ""))


def _as_number(value: Any) -> Optional[float]:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str) and _NUMERIC_TEXT.match(value.strip()):
        return float(value)
    return None


def check_number(value: Any, label: str, percent: bool = False) -> None:
    number = _as_number(value)
    if number is None:
        return
    if number < 0:
        raise ValueError(f"{label} cannot be negative")
    if percent and number > 100:
        raise ValueError(f"{label} cannot exceed 100%")


def check_values(values: Any, key: str = "") -> None:
    """Walk nested field values; a {"value": x} wrapper is named after its parent key."""
    if isinstance(values, dict):
        for child_key, child in values.items():
            check_values(child, key if child_key == "value" else str(child_key))
    elif isinstance(values, list):
        for child in values:
            check_values(child, key)
    elif key.lower() not in _TEXT_KEYS and not key.endswith("_unit"):
        check_number(values, f"'{key}'" if key else "Value", is_percent_key(key))
