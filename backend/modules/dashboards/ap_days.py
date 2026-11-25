"""Accounts payable days: AP balance / COGS of the period x days in that period (365 only for a full year)."""
import calendar
from typing import Any, Dict, Iterable, List, Optional

from modules.dashboards.social_data import subcategory_in
from modules.dashboards.trend_buckets import FINE_TYPES, bucket_of, months_covered

SUBCATEGORY = "Accounts Payable Days"


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def days_in_month(year: int, month: int) -> int:
    return calendar.monthrange(year, month)[1]


def ap_days(payable: float, cogs: float, days: float) -> Optional[float]:
    return payable / cogs * days if cogs > 0 and payable > 0 else None


def ap_days_trend(records: Iterable[Dict[str, Any]], start_date: str, end_date: str) -> List[Dict[str, Any]]:
    """AP days per month, or per financial quarter when quarterly entries outnumber monthly ones.

    COGS is a flow, so it is shared out over the months a record covers; the AP balance applies to every one of them.
    """
    rows = [(rec.get("reporting_period") or {}, rec.get("field_values") or {}) for rec in records if subcategory_in(rec.get("subcategory"), SUBCATEGORY)]
    quarterly = sum(1 for period, _ in rows if period.get("reporting_type") == "quarterly")
    by_quarter = quarterly > sum(1 for period, _ in rows if period.get("reporting_type") in FINE_TYPES)
    first, last = int(start_date[:4]) * 12 + int(start_date[5:7]), int(end_date[:4]) * 12 + int(end_date[5:7])
    months: Dict[tuple, Dict[str, float]] = {}
    for period, values in rows:
        covered = months_covered(period)
        payable, cogs = _number(values.get("accounts_payable")), _number(values.get("cost_of_goods_services_procured"))
        if not covered or not payable or not cogs:
            continue
        for year, month in covered:
            if first <= year * 12 + month <= last:
                slot = months.setdefault((year, month), {"payable": 0.0, "cogs": 0.0})
                slot["payable"] += payable
                slot["cogs"] += cogs / len(covered)
    buckets: Dict[int, List[Any]] = {}
    for (year, month), slot in months.items():
        order, label = bucket_of(year, month, by_quarter)
        entry = buckets.setdefault(order, [label, [], 0.0, 0, None if by_quarter else f"{year}-{month:02d}"])
        entry[1].append(slot["payable"])
        entry[2] += slot["cogs"]
        entry[3] += days_in_month(year, month)
    trend = []
    for _, (label, payables, cogs, days, key) in sorted(buckets.items()):
        value = ap_days(sum(payables) / len(payables), cogs, days)
        if value is not None:
            trend.append({"period": label, "key": key, "value": round(value, 2)})
    return trend


def ap_days_total(records: Iterable[Dict[str, Any]], start_date: str, end_date: str) -> Optional[float]:
    """Period KPI: (sum of AP balances) / (sum of COGS) x days in the months the records cover."""
    first, last = int(start_date[:4]) * 12 + int(start_date[5:7]), int(end_date[:4]) * 12 + int(end_date[5:7])
    payable_total = cogs_total = 0.0
    covered_months = set()
    for rec in records:
        if not subcategory_in(rec.get("subcategory"), SUBCATEGORY):
            continue
        values = rec.get("field_values") or {}
        months = months_covered(rec.get("reporting_period") or {})
        in_range = [(y, m) for y, m in months if first <= y * 12 + m <= last]
        payable, cogs = _number(values.get("accounts_payable")), _number(values.get("cost_of_goods_services_procured"))
        if not in_range or not payable or not cogs:
            continue
        payable_total += payable
        cogs_total += cogs * len(in_range) / len(months)
        covered_months.update(in_range)
    value = ap_days(payable_total, cogs_total, sum(days_in_month(y, m) for y, m in covered_months))
    return round(value, 2) if value is not None else None
