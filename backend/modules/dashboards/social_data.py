"""Social dashboard data, fetched without a row cap."""
from typing import Any, Dict, List, Optional

from modules.dashboards.record_queries import esg_record_query, fetch_records

_DETAIL_PROJECTION = {"_id": 0, "category": 1, "subcategory": 1, "field_values": 1, "reporting_period": 1}
_ANALYTICS_PROJECTION = {"_id": 0, "field_values": 1, "reporting_period": 1, "created_at": 1}


async def fetch_social_records(
    db, org_id: str, facility_ids: Optional[List[str]] = None, analytics: bool = False
) -> List[Dict[str, Any]]:
    projection = _ANALYTICS_PROJECTION if analytics else _DETAIL_PROJECTION
    return await fetch_records(db, "social_records", esg_record_query(org_id, facility_ids), projection)
