"""Energy metrics: approved Energy rows of environment_records (GHG-derived energy is stored there too)."""
from typing import Optional, List, Dict, Any


class EnergyMetricsService:
    CATEGORY = "Energy"
    SUBCATEGORIES = ["Electricity", "Fuel", "Other Sources"]
    
    def __init__(self, db):
        self.db = db

    async def get_metrics(
        self,
        org_id: str,
        facility_ids: Optional[List[str]] = None,
        financial_year: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None
    ) -> Dict[str, Any]:
        """Aggregated energy with renewable / non-renewable breakdown, from approved environment_records only."""
        from modules.dashboards.environment_data import energy_mwh_split, fetch_energy_records  # lazy: avoids a package import cycle

        records = await fetch_energy_records(self.db, org_id, start_date, end_date, facility_ids)

        result = {
            "fuel": {"renewable": 0, "non_renewable": 0, "total": 0},
            "electricity": {"renewable": 0, "non_renewable": 0, "total": 0},
            "other_sources": {"renewable": 0, "non_renewable": 0, "total": 0},
            "total": 0,
            "renewable_total": 0,
            "non_renewable_total": 0,
        }
        for record in records:
            renewable, total = energy_mwh_split(record)
            bucket = result[self._source_bucket(record.get("subcategory"))]
            bucket["total"] += total
            bucket["renewable"] += renewable
            bucket["non_renewable"] += total - renewable
            result["total"] += total
            result["renewable_total"] += renewable
            result["non_renewable_total"] += total - renewable

        for key in ("fuel", "electricity", "other_sources"):
            result[key] = {name: round(value, 2) for name, value in result[key].items()}
        for key in ("total", "renewable_total", "non_renewable_total"):
            result[key] = round(result[key], 2)
        renewable_pct = result["renewable_total"] / result["total"] * 100 if result["total"] > 0 else 0

        return {**result, "esg_records": result, "renewable_pct": round(renewable_pct, 2)}

    @staticmethod
    def _source_bucket(subcategory: Optional[str]) -> str:
        sub = (subcategory or "").lower()
        if "fuel" in sub:
            return "fuel"
        if "electricity" in sub:
            return "electricity"
        return "other_sources"
