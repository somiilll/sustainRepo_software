"""A structured period from the planner turned into months by code. The AI never supplies a date."""
from __future__ import annotations

import calendar
import re
from datetime import date

MONTH = re.compile(r"^(20\d{2})-(0[1-9]|1[0-2])$")
TYPES = ["fy", "cy", "quarter", "half", "month", "month_range", "ytd", "all"]


def _add(y: int, m: int, n: int) -> tuple[int, int]:
    i = y * 12 + (m - 1) + n
    return i // 12, i % 12 + 1


def _span(y: int, m: int, n: int) -> list[str]:
    return [f"{a:04d}-{b:02d}" for a, b in (_add(y, m, k) for k in range(n))]


def _mname(key: str) -> str:
    return f"{calendar.month_name[int(key[5:])]} {key[:4]}"


def _text(months: list[str]) -> str:
    a, b = months[0], months[-1]
    last = calendar.monthrange(int(b[:4]), int(b[5:]))[1]
    return f"1 {calendar.month_abbr[int(a[5:])]} {a[:4]} – {last} {calendar.month_abbr[int(b[5:])]} {b[:4]}"


def _fy_label(y: int, start: int) -> str:
    return f"FY {y}-{y + 1}" if start != 1 else f"CY {y}"


def resolve(p: dict, today: date, start: int) -> dict:
    """{label, text, months, type} or {error}. `start` is the first month of the reporting year (4 = April)."""
    t, y = p.get("type"), p.get("year")
    if t == "all":
        return {"type": t, "label": "All periods", "text": "all periods", "months": None}
    if t == "ytd":
        fy = today.year if today.month >= start else today.year - 1
        months = [m for m in _span(fy, start, 12) if m <= f"{today.year:04d}-{today.month:02d}"]
        return {"type": t, "label": f"{_fy_label(fy, start)} to date", "text": _text(months), "months": months}
    if t in ("fy", "quarter", "half", "cy"):
        if not isinstance(y, int) or abs(y - today.year) > 5:
            return {"error": f"The year {y} is not usable"}
    if t == "fy":
        months = _span(y, start, 12)
        return {"type": t, "label": _fy_label(y, start), "text": _text(months), "months": months}
    if t == "cy":
        return {"type": t, "label": f"Calendar year {y}", "text": f"1 Jan {y} – 31 Dec {y}", "months": _span(y, 1, 12)}
    if t == "quarter":
        q = p.get("quarter")
        if q not in (1, 2, 3, 4):
            return {"error": "The quarter must be 1 to 4"}
        months = _span(*_add(y, start, 3 * (q - 1)), 3)
        return {"type": t, "label": f"Q{q} {_fy_label(y, start)}", "text": _text(months), "months": months}
    if t == "half":
        h = p.get("half")
        if h not in (1, 2):
            return {"error": "The half must be 1 or 2"}
        months = _span(*_add(y, start, 6 * (h - 1)), 6)
        return {"type": t, "label": f"H{h} {_fy_label(y, start)}", "text": _text(months), "months": months}
    a, b = p.get("from"), p.get("to") or p.get("from")
    if t in ("month", "month_range") and a and MONTH.match(a) and b and MONTH.match(b) and a <= b and abs(int(a[:4]) - today.year) <= 5:
        months = _span(int(a[:4]), int(a[5:]), (int(b[:4]) - int(a[:4])) * 12 + int(b[5:]) - int(a[5:]) + 1)
        return {"type": t, "label": _mname(a) if a == b else f"{_mname(a)} – {_mname(b)}", "text": _text(months), "months": months}
    return {"error": "The period is not usable"}
