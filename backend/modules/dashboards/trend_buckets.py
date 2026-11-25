"""Spread record values over months (or financial quarters) so entries of any frequency share one trend axis."""
from typing import Any, Dict, Iterable, List, Optional, Tuple

MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
FULL_MONTHS = [name.lower() for name in ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]]
FINE_TYPES = {"daily", "weekly", "monthly"}


def _month_number(value: Any) -> Optional[int]:
    text = str(value or "").strip().lower()
    if text.isdigit():
        return int(text) if 1 <= int(text) <= 12 else None
    return FULL_MONTHS.index(text) + 1 if text in FULL_MONTHS else (
        next((i + 1 for i, name in enumerate(FULL_MONTHS) if name.startswith(text[:3])), None) if len(text) >= 3 else None)


def _span(start_year: int, start_month: int, length: int) -> List[Tuple[int, int]]:
    return [((start_year * 12 + start_month - 1 + i) // 12, (start_month - 1 + i) % 12 + 1) for i in range(length)]


def months_covered(period: Dict[str, Any]) -> List[Tuple[int, int]]:
    """(year, month) pairs a reporting period covers. Quarters and years are financial unless saved as calendar."""
    kind, year = period.get("reporting_type"), period.get("year")
    calendar = period.get("year_type") == "calendar"
    if kind in ("daily", "weekly") and period.get("date"):
        y, m = str(period["date"])[:4], str(period["date"])[5:7]
        return [(int(y), int(m))] if y.isdigit() and m.isdigit() else []
    if not year:
        return []
    year = int(year)
    if kind == "monthly":
        month = _month_number(period.get("month"))
        return [(year, month)] if month else []
    if kind == "quarterly":
        quarter = int(str(period.get("quarter") or "1").replace("Q", "") or 1)
        return _span(year, (quarter - 1) * 3 + 1 if calendar else 4 + (quarter - 1) * 3, 3)
    legacy_year = not period.get("year_type") and not period.get("financial_year")
    return _span(year, 1 if calendar or legacy_year else 4, 12)


def bucket_of(year: int, month: int, by_quarter: bool) -> Tuple[int, str]:
    if not by_quarter:
        return year * 12 + month, f"{MONTH_NAMES[month - 1]} {year}"
    fy = year if month >= 4 else year - 1
    quarter = ((month - 4) % 12) // 3 + 1
    return fy * 4 + quarter, f"Q{quarter} FY{str(fy)[2:]}-{str(fy + 1)[2:]}"


def build_trend(entries: Iterable[Tuple[Dict[str, Any], float]], start_date: str, end_date: str, force_month: bool = False) -> List[Dict[str, Any]]:
    """entries are (reporting_period, value). Quarters are used when quarterly entries outnumber monthly ones."""
    entries = list(entries)
    quarterly = sum(1 for period, _ in entries if period.get("reporting_type") == "quarterly")
    fine = sum(1 for period, _ in entries if period.get("reporting_type") in FINE_TYPES)
    by_quarter = quarterly > fine and not force_month
    first = int(start_date[:4]) * 12 + int(start_date[5:7])
    last = int(end_date[:4]) * 12 + int(end_date[5:7])
    buckets: Dict[int, List[Any]] = {}
    for period, value in entries:
        months = months_covered(period)
        if not months or not value:
            continue
        share = value / len(months)
        for year, month in months:
            if not first <= year * 12 + month <= last:
                continue
            order, label = bucket_of(year, month, by_quarter)
            slot = buckets.setdefault(order, [label, 0.0, None if by_quarter else f"{year}-{month:02d}"])
            slot[1] += share
    return [{"period": label, "key": key, "value": round(total, 2)} for _, (label, total, key) in sorted(buckets.items())]
