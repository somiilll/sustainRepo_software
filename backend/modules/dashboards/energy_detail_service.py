"""Energy dashboard data — monthly totals, energy sources and per-facility sources, all in GJ."""
from typing import Dict, List, Optional

from modules.dashboards.environment_data import fetch_energy_records
from modules.dashboards.esg_analytics_service import month_keys, record_month
from modules.dashboards.record_queries import facility_names
from modules.kpi_engine.energy_adapter import _carrier, _gj, record_energy

SOURCES = ("fuel", "grid_electricity", "renewable_electricity", "heating", "cooling", "steam")


def _source_split(record: dict) -> Dict[str, float]:
    """GJ of one Energy record per energy source."""
    carrier = _carrier(record.get("subcategory"))
    energy = record_energy(record)
    if not carrier or not energy:
        return {}
    if carrier == "electricity":
        fv = record.get("field_values") or {}
        renewable = _gj(fv, "renewable_electricity")
        return {"renewable_electricity": renewable, "grid_electricity": max(energy["total"] - renewable, 0.0)}
    return {carrier: energy["total"]}


def _blank() -> Dict[str, float]:
    return {"total": 0.0, "renewable": 0.0, **{source: 0.0 for source in SOURCES}}


def _add(target: Dict[str, float], record: dict) -> None:
    energy = record_energy(record)
    if not energy:
        return
    target["total"] += energy["total"]
    target["renewable"] += energy["renewable"]
    for source, value in _source_split(record).items():
        target[source] += value


def _rounded(values: Dict[str, float]) -> Dict[str, float]:
    return {key: round(value, 12) for key, value in values.items()}


async def get_energy_detail(db, org_id: str, start_date: str, end_date: str, facility_ids: Optional[List[str]] = None) -> dict:
    records = await fetch_energy_records(db, org_id, start_date, end_date, facility_ids)
    months = month_keys(start_date, end_date)
    monthly = {key: _blank() for key in months}
    totals = _blank()
    by_facility: Dict[str, Dict[str, float]] = {}

    for record in records:
        _add(totals, record)
        month = record_month(record)
        if month in monthly:
            _add(monthly[month], record)
        facility_id = record.get("facility_id")
        if facility_id:
            _add(by_facility.setdefault(facility_id, _blank()), record)

    names = await facility_names(db, org_id, list(by_facility))
    facilities = sorted(
        ({"name": names.get(fid, fid), **_rounded(values)} for fid, values in by_facility.items() if values["total"] > 0),
        key=lambda row: -row["total"],
    )
    return {
        "unit": "GJ",
        "totals": _rounded(totals),
        "monthly": [{"period": key, **_rounded(values), "non_renewable": round(max(values["total"] - values["renewable"], 0.0), 12)} for key, values in monthly.items()],
        "facilities": facilities,
    }
