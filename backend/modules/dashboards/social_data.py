"""Social dashboard data, fetched without a row cap."""
from typing import Any, Dict, List, Optional

from modules.dashboards.record_queries import esg_record_query, fetch_records

EMPLOYEE_DIVERSITY_REGEX = "diversity|employee"

_DETAIL_PROJECTION = {"_id": 0, "category": 1, "subcategory": 1, "field_values": 1, "reporting_period": 1}
_ANALYTICS_PROJECTION = {"_id": 0, "field_values": 1, "reporting_period": 1, "created_at": 1}


async def fetch_social_records(
    db, org_id: str, facility_ids: Optional[List[str]] = None, analytics: bool = False,
    period_conditions: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    projection = _ANALYTICS_PROJECTION if analytics else _DETAIL_PROJECTION
    query = esg_record_query(org_id, facility_ids)
    if period_conditions:
        query = {"$and": [query, {"$or": period_conditions}]}
    return await fetch_records(db, "social_records", query, projection)


def is_employee_diversity(subcategory: Optional[str]) -> bool:
    sub = (subcategory or "").lower()
    return "diversity" in sub or "employee" in sub


async def fetch_employee_diversity_totals(
    db, org_id: str, period_conditions: Optional[List[Dict[str, Any]]] = None,
    facility_ids: Optional[List[str]] = None,
) -> Dict[str, int]:
    """Employees, male and female headcount summed over approved Employee Diversity records."""
    query: Dict[str, Any] = {
        **esg_record_query(org_id, facility_ids),
        "subcategory": {"$regex": EMPLOYEE_DIVERSITY_REGEX, "$options": "i"},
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
