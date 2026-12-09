"""Reporting periods named in a question: financial years in any style, months, quarters, calendar years and relative words.

Words only, no AI. Financial years run April to March, as everywhere else in SustainRepo.
"""
from __future__ import annotations

import calendar
import re
from contextvars import ContextVar
from datetime import date

_START = ContextVar("fy_start", default=4)      # first month of the reporting year: 4 for a financial year (April to March), 1 for a calendar year


def start() -> int:
    return _START.get()


def set_start(month: int) -> None:
    _START.set(month)
MONTHS = {name.lower(): i for i, name in enumerate(calendar.month_name) if name}
MONTHS.update({"jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12})
_MON = "|".join(sorted(MONTHS, key=len, reverse=True))
_FYW = r"(?:fy|f\.y\.|financial\s+year|fiscal\s+year)"
_RANGE = re.compile(rf"(?:\b{_FYW}\s*[-:']?\s*|\b)((?:20)?\d{{2}})\s*[-–/]\s*((?:20)?\d{{2}})\b", re.I)
_SINGLE = re.compile(rf"\b{_FYW}\s*[-:']?\s*((?:20)?\d{{2}})\b(?!\s*[-–/]\s*\d)", re.I)
_CY = re.compile(r"\b(?:cy|calendar\s+year)\s*[-:']?\s*((?:20)?\d{2})\b", re.I)
_QUARTER = re.compile(r"\bq([1-4])\b|\b(first|second|third|fourth)\s+quarter\b", re.I)
_MONTH_YEAR = re.compile(rf"\b({_MON})[\s,.-]+(20\d{{2}})\b", re.I)
_ISO = re.compile(r"\b(20\d{2})-(0[1-9]|1[0-2])\b")
_MONTH_ONLY = re.compile(rf"\b(?:in|for|of|during|since|till|until)\s+({_MON})\b(?!\s*[-,.]?\s*20\d{{2}})", re.I)
_ORD = {"first": 1, "second": 2, "third": 3, "fourth": 4}


def _year(s: str) -> int:
    return int(s) if len(s) == 4 else 2000 + int(s)


def fy_label(start_year: int) -> str:
    return f"FY {start_year}-{start_year + 1}" if start() != 1 else f"CY {start_year}"


def _fy(start_year: int) -> dict:
    ey, em = _shift(start_year, start(), 11)
    return {"kind": "fy", "label": fy_label(start_year), "fy": fy_label(start_year), "start": f"{start_year}-{start():02d}", "end": f"{ey}-{em:02d}"}


def fy_of_month(year: int, month: int) -> str:
    return fy_label(year if month >= start() else year - 1)


def _month(year: int, month: int) -> dict:
    ym = f"{year}-{month:02d}"
    return {"kind": "month", "label": f"{calendar.month_name[month]} {year}", "fy": fy_of_month(year, month), "start": ym, "end": ym}


def _shift(year: int, month: int, n: int) -> tuple[int, int]:
    i = year * 12 + month - 1 + n
    return i // 12, i % 12 + 1


def _quarter(q: int, start_year: int, calendar_year: bool = False) -> dict:
    first = 1 if calendar_year else start()
    y, m = _shift(start_year, first, (q - 1) * 3)
    ey, em = _shift(y, m, 2)
    label = f"Q{q} {'CY ' + str(start_year) if calendar_year else fy_label(start_year)}"
    return {"kind": "quarter", "label": label, "fy": f"CY {start_year}" if calendar_year else fy_label(start_year), "start": f"{y}-{m:02d}", "end": f"{ey}-{em:02d}"}


def current_fy_start(today: date) -> int:
    return today.year if today.month >= start() else today.year - 1


def parse(question: str, today: date | None = None) -> tuple[list[dict], list[str] | None]:
    """(periods named, alternative financial years when a single year such as 'FY 2025' could mean two). Several periods mean a comparison."""
    today = today or date.today()
    q = question or ""
    fys, alt = [], None
    for m in _RANGE.finditer(q):
        a, b = _year(m.group(1)), _year(m.group(2))
        if b == a + 1:
            fys.append(_fy(a))
    if not fys:
        singles = [_year(m.group(1)) for m in _SINGLE.finditer(q)]
        fys = [_fy(end if start() == 1 else end - 1) for end in dict.fromkeys(singles)]      # for a financial year, FY 2025 and FY25 are April 2024 to March 2025
        if len(fys) == 1 and start() != 1:
            alt = [fy_label(singles[0] - 1), fy_label(singles[0])]
    cy = _CY.search(q)
    base_start = fys[0]["start"] if fys else None
    quarter = _QUARTER.search(q)
    if quarter:
        n = int(quarter.group(1) or _ORD[quarter.group(2).lower()])
        if cy:
            return [_quarter(n, _year(cy.group(1)), True)], None
        return [_quarter(n, int(base_start[:4]) if base_start else current_fy_start(today))], None if base_start or not alt else alt
    months = [_month(int(m.group(2)), MONTHS[m.group(1).lower()]) for m in _MONTH_YEAR.finditer(q)] + [_month(int(m.group(1)), int(m.group(2))) for m in _ISO.finditer(q)]
    if months:
        return months, None
    only = [MONTHS[m.group(1).lower()] for m in _MONTH_ONLY.finditer(q)]
    if only:
        first = int(base_start[:4]) if base_start else current_fy_start(today)
        return [_month(first if mo >= start() else first + 1, mo) for mo in only], None
    if cy:
        y = _year(cy.group(1))
        return [{"kind": "cy", "label": f"CY {y}", "fy": f"CY {y}", "start": f"{y}-01", "end": f"{y}-12"}], None
    if fys:
        return fys, alt
    low = q.lower()
    cur = current_fy_start(today)
    if re.search(r"\b(?:last|previous|prior)\s+(?:month)\b", low):
        y, m = _shift(today.year, today.month, -1)
        return [_month(y, m)], None
    if re.search(r"\b(?:this|current)\s+month\b", low):
        return [_month(today.year, today.month)], None
    if re.search(r"\b(?:last|previous|prior)\s+quarter\b", low):
        qn = ((today.month - start()) % 12) // 3 + 1
        return [_quarter(qn - 1, cur) if qn > 1 else _quarter(4, cur - 1)], None
    if re.search(r"\b(?:this|current)\s+quarter\b", low):
        return [_quarter(((today.month - start()) % 12) // 3 + 1, cur)], None
    if re.search(r"\b(?:last|previous|prior)\s+(?:year|fy|financial\s+year|fiscal\s+year)\b", low):
        return [_fy(cur - 1)], None
    if re.search(r"\b(?:this|current)\s+(?:year|fy|financial\s+year|fiscal\s+year)\b", low):
        return [_fy(cur)], None
    return [], None


def months_of(period: dict | None) -> tuple[str, str] | None:
    """First and last month (YYYY-MM) a stored reporting period covers, or None when it cannot be told."""
    if not isinstance(period, dict):
        return None
    y, m, q = period.get("year"), str(period.get("month") or ""), period.get("quarter")
    if y and m.isdigit():
        return f"{int(y)}-{int(m):02d}", f"{int(y)}-{int(m):02d}"
    fy = period.get("financial_year")
    if fy and (r := _RANGE.search(str(fy))):
        p = _fy(_year(r.group(1)))
        return p["start"], p["end"]
    if y and q and str(q).lstrip("Qq").isdigit():
        p = _quarter(int(str(q).lstrip("Qq")), int(y))
        return p["start"], p["end"]
    if y:
        p = _fy(int(y))
        return p["start"], p["end"]
    return None


def overlaps(span: tuple[str, str] | None, window: tuple[str, str] | None) -> bool:
    """A stored period matches a requested window when they share any month. Unknown periods are kept."""
    return not span or not window or (span[0] <= window[1] and window[0] <= span[1])


_RELATIVE = re.compile(r"\b(?:last|previous|prior|this|current)\s+(?:month|quarter|year|fy|financial\s+year|fiscal\s+year)\b", re.I)


def reword(question: str, label: str) -> str:
    """The question with the period it names replaced by the one the user picked."""
    spans = sorted((m.span() for pat in (_RANGE, _SINGLE, _CY, _MONTH_YEAR, _ISO, _MONTH_ONLY, _RELATIVE) for m in pat.finditer(question)))
    if not spans:
        return f"{question} ({label})"
    out, last, first = [], 0, True
    for a, b in spans:
        if a < last:
            continue
        out.append(question[last:a] + (label if first else ""))
        last, first = b, False
    return re.sub(r"\s{2,}", " ", "".join(out) + question[last:]).strip()
