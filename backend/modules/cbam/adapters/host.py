"""Facilities and GHG records read from the SustainRepo database the CBAM add-on runs inside. The mock data stays as a fallback."""
from .mock import MockAdapter


def _facility(f: dict) -> dict:
    place = [f.get(k) for k in ("address", "city", "state", "pincode", "country") if f.get(k)]
    contact = [f.get(k) for k in ("responsible_person", "responsible_person_designation", "responsible_person_contact") if f.get(k)]
    return {"id": f["id"], "name": f.get("name", ""), "country": f.get("country", ""), "city": f.get("address", ""), "type": f.get("sector", ""),
            "full_address": ", ".join(place), "contact": ", ".join(contact)}


def _quantity(r: dict) -> tuple:
    """Older records keep quantity and unit on the record. Formula records keep them under the formula's first input."""
    if r.get("quantity") is not None:
        return r["quantity"], r.get("unit") or r.get("quantity_unit") or ""
    inputs = ((r.get("formula_snapshot") or {}).get("definition") or {}).get("inputs") or []
    field = (r.get("dynamic_field_values") or {}).get(inputs[0]["variable"], {}) if inputs else {}
    return field.get("value"), field.get("unit") or ""


def _density(r: dict, library: dict) -> float | None:
    """kg/L: the value entered on the record, else the fuel database's."""
    field = (r.get("dynamic_field_values") or {}).get("density") or {}
    if field.get("value") and field.get("unit") == "kg/L":
        return field["value"]
    return library.get(r.get("fuel_database_id"))


def _record(r: dict, library: dict) -> dict:
    qty, unit = _quantity(r)
    scope = str(r.get("scope", ""))
    return {"id": r["id"], "scope": f"Scope {scope[-1]}" if scope.startswith("scope") else scope, "category": r.get("category", ""),
            "sub_category": r.get("sub_category") or r.get("fuel_type") or "", "period": r.get("reporting_period", ""),
            "quantity": qty, "unit": unit, "density": _density(r, library), "tco2e": r.get("co2e_emissions", r.get("total_emissions"))}


class HostAdapter(MockAdapter):
    async def list_facilities(self, org_id: str) -> list[dict]:
        from shared.database.mongo import db as host_db

        real = await host_db.facilities.find({"organization_id": org_id}, {"_id": 0}).to_list(500)
        return [_facility(f) for f in real] or await super().list_facilities(org_id)

    async def get_facility(self, org_id: str, facility_id: str) -> dict | None:
        from shared.database.mongo import db as host_db

        real = await host_db.facilities.find_one({"id": facility_id, "organization_id": org_id}, {"_id": 0})
        return _facility(real) if real else await super().get_facility(org_id, facility_id)

    async def list_emission_records(self, org_id: str, facility_id: str, fy: str | None = None) -> list[dict]:
        from shared.database.mongo import db as host_db

        if not await host_db.facilities.find_one({"id": facility_id, "organization_id": org_id}, {"_id": 1}):
            return await super().list_emission_records(org_id, facility_id, fy)
        rows = await host_db.emission_records.find({"facility_id": facility_id, "organization_id": org_id}, {"_id": 0}).to_list(5000)
        ids = list({r["fuel_database_id"] for r in rows if r.get("fuel_database_id")})
        fuels = await host_db.fuel_database.find({"id": {"$in": ids}, "density_unit": "kg/L", "density": {"$gt": 0}}, {"_id": 0, "id": 1, "density": 1}).to_list(len(ids) or 1)
        return [_record(r, {f["id"]: f["density"] for f in fuels}) for r in rows]

    async def list_suppliers(self, org_id: str) -> list[dict]:
        """The suppliers of the organisation's Supplier Assessment."""
        from shared.database.mongo import db as host_db

        rows = await host_db.supplier_relationships.find({"customer_org_id": org_id, "is_active": {"$ne": False}}, {"_id": 0}).to_list(1000)
        return [{"id": r["id"], "name": r.get("company_name", ""), "email": r.get("contact_email", ""), "country": "", "installation": r.get("plant_location") or ""}
                for r in rows if r.get("contact_email")]
