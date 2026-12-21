"""The only way Repo-Pilot readers reach organisation data: every query gets the organisation filter here, so a new reader cannot forget it.

Shared reference data (fuel library, GWP values, formulas, question wording) is read through `reference`, by name, from a short allowed list.
"""
from __future__ import annotations

from shared.database.mongo import db as app_db

_ORG = "org_id"
_ORGANIZATION = "organization_id"
ORG_FIELD = {
    "social_records": _ORG, "organization_financials": _ORG, "governance_records": _ORG, "environment_records": _ORG, "organization_esg_responses": _ORG,
    "social_record_versions": _ORGANIZATION, "governance_record_versions": _ORGANIZATION, "environment_record_versions": _ORGANIZATION,
    "esg_responses_versions": _ORGANIZATION, "emission_history": _ORGANIZATION, "emission_records": _ORGANIZATION, "esg_targets": _ORGANIZATION,
    "approval_requests": _ORGANIZATION, "approval_history": _ORGANIZATION, "esg_assignments": _ORGANIZATION, "esg_assignment_assignees": _ORGANIZATION,
    "report_evidence": _ORGANIZATION, "users": _ORGANIZATION, "organizations": "id", "facilities": _ORGANIZATION, "base_year_emissions": _ORGANIZATION, "base_year_history_events": _ORGANIZATION, "sinks": _ORGANIZATION, "sbti_targets": _ORGANIZATION, "pilot_aliases": _ORG,
}
REFERENCE = {"gwp_config", "fuel_database", "scope3_ef", "currency_conversion", "ce_variables", "ce_formula_versions", "esg_question_configs"}


__all__ = ["OrgDB", "app_db", "ORG_FIELD", "REFERENCE"]


class OrgDB:
    def __init__(self, org_id: str):
        if not org_id:
            raise ValueError("An organisation is required")
        self.org_id = org_id

    def _query(self, name: str, query: dict | None) -> dict:
        own = {ORG_FIELD[name]: self.org_id}      # a collection that is not listed fails here, so nothing is read by accident
        return {"$and": [own, query]} if query else own

    def find(self, name: str, query: dict | None = None, projection: dict | None = None):
        return app_db[name].find(self._query(name, query), {"_id": 0, **(projection or {})})

    async def find_one(self, name: str, query: dict | None = None, projection: dict | None = None):
        return await app_db[name].find_one(self._query(name, query), {"_id": 0, **(projection or {})})

    def reference(self, name: str, query: dict | None = None, projection: dict | None = None):
        if name not in REFERENCE:
            raise KeyError(f"{name} is not shared reference data")
        return app_db[name].find(query or {}, {"_id": 0, **(projection or {})})

    async def reference_one(self, name: str, query: dict | None = None):
        if name not in REFERENCE:
            raise KeyError(f"{name} is not shared reference data")
        return await app_db[name].find_one(query or {}, {"_id": 0})

    async def child(self, name: str, key: str, parent: str, parent_id: str, sort: tuple[str, int] | None = None, limit: int = 0) -> list[dict]:
        """Rows of a child collection that has no organisation field, only after the parent row is confirmed to belong to the organisation."""
        if not await self.find_one(parent, {"id": parent_id}):
            return []
        cursor = app_db[name].find({key: parent_id}, {"_id": 0})
        if sort:
            cursor = cursor.sort(*sort)
        return [r async for r in (cursor.limit(limit) if limit else cursor)]
