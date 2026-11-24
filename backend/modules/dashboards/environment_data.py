"""Environment dashboard data: emissions, water, waste, sinks and production, fetched without a row cap."""
from typing import Any, Dict, List, Optional

from modules.dashboards.ghg_data import fetch_emission_records
from modules.dashboards.record_queries import (
    emission_period_query, esg_record_query, fetch_records, organization_facility_ids,
)
from modules.esg_records.services.dashboard.date_utils import build_date_filter

_DETAIL_EMISSION_FIELDS = ("sub_category", "total_emissions", "co2e_emissions")
_ANALYTICS_EMISSION_FIELDS = (*_DETAIL_EMISSION_FIELDS, "dynamic_field_values", "fuel_database_id")
_RESOURCE_PROJECTION = {"_id": 0, "subcategory": 1, "field_values": 1, "reporting_period": 1}
_ANALYTICS_PROJECTION = {"_id": 0, "category": 1, "subcategory": 1, "field_values": 1, "reporting_period": 1}


async def fetch_environment_emissions(
    db, org_id: str, range_start: str, range_end: str, facility_ids: Optional[List[str]] = None,
    analytics: bool = False,
) -> List[Dict[str, Any]]:
    facilities = await organization_facility_ids(db, org_id, facility_ids)
    query = {"facility_id": {"$in": facilities}, **emission_period_query(range_start, range_end)}
    return await fetch_emission_records(db, query, _ANALYTICS_EMISSION_FIELDS if analytics else _DETAIL_EMISSION_FIELDS)


async def fetch_resource_records(
    db, org_id: str, category: str, start_date: str, end_date: str, facility_ids: Optional[List[str]] = None
) -> List[Dict[str, Any]]:
    """Water or Waste rows of environment_records for the selected period."""
    base = {**esg_record_query(org_id, facility_ids), "category": category}
    period = build_date_filter(start_date, end_date)
    query = {"$and": [base, {"$or": period}]} if period else base
    return await fetch_records(db, "environment_records", query, _RESOURCE_PROJECTION)


async def fetch_environment_records(
    db, org_id: str, facility_ids: Optional[List[str]] = None
) -> List[Dict[str, Any]]:
    return await fetch_records(db, "environment_records", esg_record_query(org_id, facility_ids), _ANALYTICS_PROJECTION)


async def fetch_sinks(db, query: Dict[str, Any]) -> List[Dict[str, Any]]:
    return await fetch_records(db, "sinks", query)


async def fetch_production_quantities(db, query: Dict[str, Any]) -> List[Dict[str, Any]]:
    return await fetch_records(db, "production_quantities", query, {"_id": 0, "quantity": 1})
