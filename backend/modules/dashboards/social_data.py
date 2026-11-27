"""Social dashboard data, fetched without a row cap."""
from typing import Any, Dict, List, Optional

from modules.dashboards.record_queries import esg_record_query, fetch_records

EMPLOYEE_DIVERSITY = "Employee Diversity"
BOARD_DIVERSITY = "Board of Directors Diversity"
TRAINING_SUBCATEGORIES = ("General Training", "Training on BRSR Principles")
EMPLOYEE_TURNOVER = "Employee Turnover"
COMPLAINT_SUBCATEGORIES = ("Internal Complaints", "Consumer Complaints", "Complaints on Principles")
HEALTH_SAFETY = "Health & Safety Incidents"

_DETAIL_PROJECTION = {"_id": 0, "category": 1, "subcategory": 1, "field_values": 1, "reporting_period": 1}
_ANALYTICS_PROJECTION = {"_id": 0, "subcategory": 1, "field_values": 1, "reporting_period": 1, "created_at": 1}


async def fetch_social_records(
    db, org_id: str, facility_ids: Optional[List[str]] = None, analytics: bool = False,
    period_conditions: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    projection = _ANALYTICS_PROJECTION if analytics else _DETAIL_PROJECTION
    query = esg_record_query(org_id, facility_ids)
    if period_conditions:
        query = {"$and": [query, {"$or": period_conditions}]}
    return await fetch_records(db, "social_records", query, projection)


def subcategory_in(subcategory: Optional[str], *names: str) -> bool:
    """Exact (case-insensitive) match against the subcategory names from the record category setup."""
    return (subcategory or "").strip().lower() in {name.lower() for name in names}


async def fetch_employee_diversity_totals(
    db, org_id: str, period_conditions: Optional[List[Dict[str, Any]]] = None,
    facility_ids: Optional[List[str]] = None,
) -> Dict[str, int]:
    """Employees, male and female headcount summed over approved Employee Diversity records."""
    query: Dict[str, Any] = {
        **esg_record_query(org_id, facility_ids),
        "subcategory": EMPLOYEE_DIVERSITY,
    }
    if period_conditions:
        query = {"$and": [query, {"$or": period_conditions}]}
    records = await fetch_records(db, "social_records", query, {"_id": 0, "field_values": 1})
    totals = {"employees": 0, "male": 0, "female": 0}
    for record in records:
        values = record.get("field_values") or {}
        totals["employees"] += int(values.get("no_of_employees") or 0)
        totals["male"] += int(values.get("no_of_male") or 0)
        totals["female"] += int(values.get("no_of_female") or 0)
    return totals
