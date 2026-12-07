"""The only way the Materiality module reads other SustainRepo data (organisation and a size/footprint profile)."""
from shared.database.mongo import db as app_db


class AppAdapter:
    async def get_org(self, org_id: str) -> dict:
        org = await app_db.organizations.find_one({"id": org_id}, {"_id": 0, "name": 1, "reporting_year_type": 1}) or {}
        return {"id": org_id, "name": org.get("name") or org_id, "sector": None, "reporting_year_type": org.get("reporting_year_type") or "calendar_year"}

    async def get_profile(self, org_id: str) -> dict:
        facilities = await app_db.facilities.find({"organization_id": org_id}, {"_id": 0, "country": 1, "sector": 1}).to_list(500)
        suppliers = await app_db.supplier_relationships.count_documents({"customer_org_id": org_id})
        countries = sorted({f["country"] for f in facilities if f.get("country")})
        types = sorted({f["sector"] for f in facilities if f.get("sector")})
        return {"sector": None, "suppliers": suppliers, "countries": countries, "facility_types": types}


def get_adapter() -> AppAdapter:
    return AppAdapter()
