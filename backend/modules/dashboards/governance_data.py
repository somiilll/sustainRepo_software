"""Governance dashboard data, fetched without a row cap."""
from typing import Any, Dict, List, Optional

from modules.dashboards.record_queries import esg_record_query, fetch_records

_PROJECTION = {"_id": 0, "category": 1, "subcategory": 1, "field_values": 1, "reporting_period": 1, "created_at": 1}


async def fetch_governance_records(
    db, org_id: str, facility_ids: Optional[List[str]] = None
) -> List[Dict[str, Any]]:
    return await fetch_records(db, "governance_records", esg_record_query(org_id, facility_ids), _PROJECTION)
