"""Query building and uncapped fetching shared by every dashboard data module."""
from typing import Any, AsyncIterator, Dict, List, Optional

_BATCH_SIZE = 1000

# Dashboards count a row only when it is approved, or when approval is not required and it is completed.
APPROVED_RECORD_FILTER: Dict[str, Any] = {
    "is_current": {"$ne": False},
    "$and": [{"$or": [
        {"approval_status": "approved"},
        {"approval_status": "not_required", "status": "completed"},
    ]}],
}


def with_approved_records(query: Dict[str, Any]) -> Dict[str, Any]:
    """Restrict any record query to approved (or not-required and completed) rows without clobbering its own $and/$or."""
    return {"$and": [APPROVED_RECORD_FILTER, query]}


def esg_record_query(org_id: str, facility_ids: Optional[List[str]] = None) -> Dict[str, Any]:
    """Approved, current environment/social/governance records of one organization."""
    query: Dict[str, Any] = {"org_id": org_id, **APPROVED_RECORD_FILTER}
    if facility_ids:
        query["facility_id"] = {"$in": facility_ids}
    return query


def emission_period_query(range_start: str, range_end: str) -> Dict[str, Any]:
    """Match every stored reporting_period format (month, year, FY, CY, quarter) inside YYYY-MM bounds."""
    min_year, max_year = int(range_start[:4]), int(range_end[:4])
    years = [str(year) for year in range(min_year, max_year + 1)]
    later_years = [str(year) for year in range(min_year + 1, max_year + 1)]
    return {"$or": [
        {"reporting_period": {"$gte": range_start, "$lte": range_end}},
        {"reporting_period": {"$in": years}},
        {"reporting_period": {"$regex": f"^FY ({'|'.join([str(min_year - 1)] + years)})-"}},
        {"reporting_period": {"$regex": f"^CY ({'|'.join([str(min_year)] + later_years)})$"}},
        {"reporting_period": {"$regex": f"^({'|'.join(years)})-?Q[1-4]"}},
    ]}


async def stream_records(
    db, collection: str, query: Dict[str, Any], projection: Optional[Dict[str, int]] = None
) -> AsyncIterator[Dict[str, Any]]:
    cursor = db[collection].find(query, projection or {"_id": 0}).batch_size(_BATCH_SIZE)
    async for record in cursor:
        yield record


async def fetch_records(
    db, collection: str, query: Dict[str, Any], projection: Optional[Dict[str, int]] = None
) -> List[Dict[str, Any]]:
    return [record async for record in stream_records(db, collection, query, projection)]


async def organization_facility_ids(db, org_id: str, facility_ids: Optional[List[str]] = None) -> List[str]:
    """Selected facilities, or every facility of the organization."""
    if facility_ids:
        return facility_ids
    facilities = await fetch_records(db, "facilities", {"organization_id": org_id}, {"_id": 0, "id": 1})
    return [facility["id"] for facility in facilities]


async def facility_names(db, org_id: str, facility_ids: List[str]) -> Dict[str, str]:
    if not facility_ids:
        return {}
    facilities = await fetch_records(
        db, "facilities", {"organization_id": org_id, "id": {"$in": list(facility_ids)}}, {"_id": 0, "id": 1, "name": 1}
    )
    return {facility["id"]: facility.get("name") or facility["id"] for facility in facilities}
