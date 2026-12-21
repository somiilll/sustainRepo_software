"""What Repo-Pilot and Peer Benchmarking read from SustainRepo's own data."""
from __future__ import annotations

import re

from shared.database.mongo import db as app_db

from ..engine import periods

def FY_DATES(fy: str) -> tuple[str, str]:
    """First and last day of "FY 2025-2026" (April to March) or of "CY 2025" (January to December)."""
    year = int(fy[3:7])
    return (f"{year}-01-01", f"{year}-12-31") if fy.startswith("CY") else (f"{year}-04-01", f"{year + 1}-03-31")


_ACTIVITY_KEY = re.compile(r"qty|quantit|amount|consum|distance|spend|volume|mass|weight", re.I)


def _activity(r: dict) -> dict:
    """The activity quantity entered on a GHG record (litres of fuel, kWh, km, spend), whichever field the calculation method uses."""
    for key, f in (r.get("dynamic_field_values") or {}).items():
        if isinstance(f, dict) and isinstance(f.get("value"), (int, float)) and _ACTIVITY_KEY.search(key):
            return {"quantity": f["value"], "quantity_unit": f.get("unit") or ""}
    return {"quantity": None, "quantity_unit": ""}


class AppAdapter:
    async def ghg_records(self, org_id: str, token: str | None = None) -> list[dict]:
        """GHG log rows: {id, facility, fy, period, scope, category, sub_category, tco2e, status}."""
        names = {f["id"]: f.get("name") or f["id"] async for f in app_db.facilities.find({"organization_id": org_id}, {"_id": 0, "id": 1, "name": 1})}
        rows = []
        async for r in app_db.emission_records.find({"organization_id": org_id, "reporting_period": {"$regex": r"^\d{4}-\d{2}"}}, {"_id": 0}):
            try:
                year, month = int(r["reporting_period"][:4]), int(r["reporting_period"][5:7])
                tco2e = float(r.get("co2e_emissions") or r.get("total_emissions") or 0)
            except (TypeError, ValueError):
                continue
            rows.append({"id": r["id"], "facility": names.get(r.get("facility_id"), "Organization-level"), "fy": periods.fy_of_month(year, month),
                         "period": r["reporting_period"][:7], "scope": {"scope1": "Scope 1", "scope2": "Scope 2", "scope3": "Scope 3"}.get(r.get("scope"), str(r.get("scope"))),
                         "category": r.get("category") or "", "sub_category": r.get("sub_category") or "", "tco2e": tco2e,
                         "fuel": r.get("fuel_type") or "", **_activity(r), "status": str(r.get("status") or ""),
                         "evidence_url": r.get("evidence_url") or None})
        return rows

    async def own_kpis(self, org_id: str, fy: str, token: str | None = None) -> dict[str, dict]:
        """The organisation's own KPI values for a financial year, from the same services as the dashboards.

        Only KPIs measured in a known unit are returned (emissions tCO2e, water kL, waste tonnes, LTIFR); the rest stay empty, never invented.
        """
        from ..peers.catalog import BY_ID
        from ..peers.units import CANONICAL
        from modules.benchmarking.peer_benchmarking_service import PeerBenchmarkingService

        start, end = FY_DATES(fy)
        svc = PeerBenchmarkingService()
        metrics = await svc.get_all_benchmarking_metrics(org_id, start, end)
        waste = await svc.waste_service.get_metrics(org_id=org_id, facility_ids=None, start_date=start, end_date=end)
        water = await svc.water_service.get_metrics(org_id=org_id, facility_ids=None, start_date=start, end_date=end)
        raw = {"scope1": metrics["scope1"].get("normalizedValue"), "scope2": metrics["scope2"].get("normalizedValue"),
               "water_withdrawal": water.get("withdrawal"), "water_consumption": water.get("consumption"),
               "waste_generated": waste.get("generated"), "waste_recovered": waste.get("recovered"),
               "hazardous_waste": waste.get("hazardous_generated"),
               "ltifr": metrics["ltirEmployee"].get("normalizedValue")}
        out = {}
        for kpi, value in raw.items():
            if value is None or (isinstance(value, (int, float)) and value == 0):
                continue
            unit = CANONICAL[BY_ID[kpi]["kind"]]
            out[kpi] = {"kpi": kpi, "status": "verified", "reason": "", "text": f"{value:,.2f}".rstrip("0").rstrip("."), "value": float(value),
                        "unit_text": unit, "canonical": float(value), "canonical_unit": unit,
                        "source": {"kind": "record", "link": "/dashboard", "title": "SustainRepo data"}, "previous": None}
        return out


async def _own_energy(self, org_id: str, fy: str) -> list[dict]:
    """Energy totals for a financial year from the energy dashboard service: total, renewable, non-renewable and the renewable share."""
    from modules.benchmarking.peer_benchmarking_service import PeerBenchmarkingService

    start, end = FY_DATES(fy)
    e = await PeerBenchmarkingService().energy_service.get_metrics(org_id=org_id, facility_ids=None, start_date=start, end_date=end)
    rows = [("energy_total", "Total energy consumed", e.get("total"), "GJ"), ("energy_renewable", "Renewable energy consumed", e.get("renewable_total"), "GJ"),
            ("energy_non_renewable", "Non-renewable energy consumed", e.get("non_renewable_total"), "GJ"), ("renewable_share", "Renewable share of total energy", e.get("renewable_pct"), "%")]
    return [{"key": k, "label": label, "text": f"{v:,.2f}".rstrip("0").rstrip("."), "unit": unit} for k, label, v, unit in rows if v]


AppAdapter.own_energy = _own_energy


def get_adapter() -> AppAdapter:
    return AppAdapter()
