"""Governance detail service — accounts payable days, data breaches, compliance violations, corruption."""
from typing import Any, Dict, List, Optional, Tuple

from modules.dashboards.governance_data import fetch_governance_records
from modules.dashboards.social_data import subcategory_in
from modules.dashboards.trend_buckets import build_trend
from modules.esg_records.services.dashboard.date_utils import build_date_filter

AP_DAYS = "Accounts Payable Days"
DATA_BREACH = "Data Breach"
NON_COMPLIANCE = "Non-compliance"
CORRUPTION = "Confirmed Corruption Incidents"
DAYS_IN_YEAR = 365


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _count_trend(records: List[Dict[str, Any]], subcategory: str, *keys: str) -> List[Dict[str, Any]]:
    """Per record the first filled key, bucketed by month or financial quarter."""
    entries: List[Tuple[Dict[str, Any], float]] = []
    for rec in records:
        if not subcategory_in(rec.get("subcategory"), subcategory):
            continue
        values = rec.get("field_values") or {}
        entries.append((rec.get("reporting_period") or {}, next((_number(values.get(k)) for k in keys if _number(values.get(k))), 0.0)))
    return entries


def _ap_days_trend(records: List[Dict[str, Any]], start_date: str, end_date: str) -> List[Dict[str, Any]]:
    payable, cogs = [], []
    for rec in records:
        if not subcategory_in(rec.get("subcategory"), AP_DAYS):
            continue
        values, period = rec.get("field_values") or {}, rec.get("reporting_period") or {}
        payable.append((period, _number(values.get("accounts_payable"))))
        cogs.append((period, _number(values.get("cost_of_goods_services_procured"))))
    cogs_by_period = {row["period"]: row["value"] for row in build_trend(cogs, start_date, end_date)}
    rows = []
    for row in build_trend(payable, start_date, end_date):
        denominator = cogs_by_period.get(row["period"])
        if denominator:
            rows.append({"period": row["period"], "key": row["key"], "value": round(row["value"] * DAYS_IN_YEAR / denominator, 2)})
    return rows


async def get_governance_detail(
    db, org_id: str, start_date: str, end_date: str,
    facility_ids: Optional[List[str]] = None,
) -> dict:
    records = await fetch_governance_records(db, org_id, facility_ids, build_date_filter(start_date, end_date))
    trend = lambda sub, *keys: build_trend(_count_trend(records, sub, *keys), start_date, end_date)  # noqa: E731
    ap_trend = _ap_days_trend(records, start_date, end_date)
    breach_trend = trend(DATA_BREACH, "no_of_incidents_of_data_breach")
    violation_trend = trend(NON_COMPLIANCE, "no_of_cases", "no_of_incidents_of_violations")
    corruption_trend = trend(CORRUPTION, "no_of_confirmed_corruption_incidents")
    total = lambda rows: round(sum(row["value"] for row in rows), 2)  # noqa: E731

    return {
        "kpis": {
            "ap_days": ap_trend[-1]["value"] if ap_trend else 0.0,
            "data_breaches": total(breach_trend),
            "violations": total(violation_trend),
            "corruption_cases": total(corruption_trend),
        },
        "ap_trend": ap_trend,
        "breach_trend": breach_trend,
        "violation_trend": violation_trend,
        "corruption_trend": corruption_trend,
    }
