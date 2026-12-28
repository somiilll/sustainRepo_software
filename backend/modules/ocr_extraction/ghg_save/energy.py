"""Approved OCR Energy lines -> Environment > Energy records (one monthly record per row and period), for orgs that do not derive Energy from GHG records."""
from __future__ import annotations

from modules.esg_records.contracts import CreateRecordRequest, ReportingPeriod
from modules.esg_records.service import esg_records_service

from .saver import SaveError
from .water import evidence_files

PARTS = {"Steam Within Organization": ("non_renewable_steam", "renewable_steam"), "Cooling Within Organization": ("non_renewable_cooling", "renewable_cooling"),
         "Heating Within Organization": ("non_renewable_heating", "renewable_heating")}


def field_values(sub: str, info: dict, value: float, unit: str) -> dict:
    v = round(value, 6)
    if sub == "Fuel Within Organization":
        return {"quantity": v, "quantity_unit": unit, "fuel_types": [{"fuel_type": info.get("fuel_type") or "Other", "energy": v, "energy_unit": unit}]}
    src = info.get("source")
    if sub == "Electricity Within Organization":
        parts = {"grid": ["grid_electricity"], "solar": ["renewable_electricity", "solar_electricity"], "wind": ["renewable_electricity", "wind_electricity"],
                 "other_renewable": ["renewable_electricity", "other_renewable_electricity"]}.get(src or "grid", ["grid_electricity"])
    else:
        parts = [PARTS[sub][1 if src == "renewable" else 0]]
    out = {"quantity": v, "quantity_unit": unit}
    for p in parts:
        out[p] = v
        out[f"{p}_unit"] = unit
    return out


async def save_energy_record(db, org: str, user: dict, rec: dict, file_key: str | None, cache: dict) -> list[str]:
    if not rec.get("facility_id"):
        raise SaveError("Needs a facility before it can be saved")
    f = rec.get("fields") or {}
    sub = rec.get("subcategory")
    if f.get("energy") is None or sub not in ("Fuel Within Organization", "Electricity Within Organization", *PARTS):
        raise SaveError("This line has no Energy value to save. Reject it and add the Energy manually.")
    cat = await db.esg_record_categories.find_one({"section": "environment", "category": "Energy", "subcategory": sub, "is_active": {"$ne": False}}, {"_id": 0, "id": 1})
    if not cat:
        raise SaveError(f"Energy > {sub} is not set up in this system")
    facility = await db.facilities.find_one({"id": rec["facility_id"], "organization_id": org, "is_deleted": {"$ne": True}}, {"_id": 0, "id": 1})
    if not facility:
        raise SaveError("The facility on this row no longer exists. Pick another in Edit.")
    is_admin = user.get("role") in ("admin", "super_admin")
    alloc = rec.get("period_allocation") or [{"period": rec["reporting_period"], "share": 1.0}]
    evidence = await evidence_files(db, org, user, file_key, (rec.get("evidence") or {}).get("file") or "document", cache)
    ids = []
    for part in alloc:
        year, month = (int(x) for x in part["period"].split("-"))
        data = CreateRecordRequest(
            facility_id=facility["id"], record_level="facility", category_id=cat["id"], category="Energy", subcategory=sub,
            reporting_period=ReportingPeriod(reporting_type="monthly", year=year, month=str(month)),
            field_values=field_values(sub, rec.get("energy") or {}, float(f["energy"]) * part["share"], f.get("energy_unit") or "GJ"), evidence_files=evidence,
            source_of_information="OCR Invoice Upload", notes=f"OCR extraction row {rec['row_id']}. {rec.get('description') or ''}".strip(), status="completed")
        try:
            record = await esg_records_service.create_record(section="environment", org_id=org, user_id=user.get("id"), data=data,
                                                              allow_without_assignment=is_admin, is_admin=is_admin)
        except ValueError as e:
            raise SaveError(str(e)) from e
        except Exception as e:  # noqa: BLE001
            raise SaveError(getattr(e, "detail", None) or str(e)) from e
        ids.append(record["id"])
    return ids
