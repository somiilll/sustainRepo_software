"""Relative period words ("next quarter", "last month", "same period last year"): code counts them from the last question's period, or from today when there is none."""
from __future__ import annotations

import re
from datetime import date

from . import periods as dqp

UNIT = re.compile(r"\b(next|following|previous|prior|preceding|last|this|current)\s+(month|quarter|half|year)\b", re.I)
SAME = re.compile(r"\bsame\s+(?:period|quarter|month|half)\b[^.?]*?\b(?:last|previous|prior)\s+year\b|\byear[- ]on[- ]year\b", re.I)
SIZE = {"month": 1, "quarter": 3, "half": 6, "fy": 12}
STEP = {"next": 1, "following": 1, "previous": -1, "prior": -1, "preceding": -1, "last": -1, "this": 0, "current": 0}
KIND = {"fy": "fy", "quarter": "quarter", "half": "half", "month": "month"}


def _month(key: str, n: int) -> str:
    i = int(key[:4]) * 12 + int(key[5:]) - 1 + n
    return f"{i // 12:04d}-{i % 12 + 1:02d}"


def _typed(unit: str, first: str, start: int) -> dict:
    """The planner-style period of one unit that begins at the month `first`."""
    y, m = int(first[:4]), int(first[5:])
    fy = y if m >= start else y - 1
    pos = (m - start) % 12
    return {"fy": {"type": "fy", "year": fy}, "quarter": {"type": "quarter", "year": fy, "quarter": pos // 3 + 1}, "half": {"type": "half", "year": fy, "half": pos // 6 + 1},
            "month": {"type": "month", "from": first, "to": first}}[unit]


def _anchor(last: list | None, today: date, start: int) -> tuple[str, str] | None:
    """(unit, first month) of the last question's single period."""
    periods = [p for q in (last or [])[:1] for p in q.get("periods", [])]
    if len(periods) != 1:
        return None
    r = dqp.resolve(periods[0], today, start)
    kind = KIND.get(r.get("type") or "", "month" if r.get("type") == "month_range" and r.get("months") and len(r["months"]) == 1 else "")
    return (kind, r["months"][0]) if kind and r.get("months") else None


def read(question: str, last: list | None, start: int, today: date) -> tuple[dict, str] | None:
    """(the resolved period, a note naming what the words were taken to mean) or None when the words are not a plain relative period."""
    same = SAME.search(question)
    found = {(m.group(1).lower(), m.group(2).lower()) for m in UNIT.finditer(SAME.sub(" ", question))}
    if len(found) + (1 if same else 0) != 1:
        return None
    anchor = _anchor(last, today, start)
    now = f"{today.year:04d}-{today.month:02d}"
    if same:
        if not anchor:
            return None
        unit, first = anchor
        shift, phrase = -12, same.group(0)
    else:
        word, unit_word = next(iter(found))
        want = "fy" if unit_word == "year" else unit_word
        step, phrase = STEP[word], f"{word} {unit_word}"
        if anchor and anchor[0] != want and want != "fy":
            anchor = None      # a quarter counted from a whole year, for example: count from today instead
        if step == 0 or not anchor:
            anchor_unit, anchor_first = want, now
        else:
            anchor_unit, anchor_first = anchor
        if anchor_unit != want:
            shift, unit, first = 12 * step, anchor_unit, anchor_first
        else:
            unit, first, shift = anchor_unit, anchor_first, SIZE[anchor_unit] * step
        if step == 0 or not anchor:
            first = _typed(unit, first, start)
            first = dqp.resolve(first, today, start)["months"][0]
            shift = SIZE[unit] * step
    period = dqp.resolve(_typed(unit, _month(first, shift), start), today, start)
    if period.get("error") or not period.get("months"):
        return None
    base = "the last question's period" if anchor and not (not same and STEP[next(iter(found))[0]] == 0) else "today"
    return period, f"'{phrase}' was counted from {base} and read as {period['label']} ({period['text']})."
