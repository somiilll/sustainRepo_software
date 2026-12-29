"""What an OCR Scope 1/2 line will add to ESG Energy once saved (same rules as the GHG-to-Energy sync)."""
import re

from modules.esg_records.ghg_integration import _cv_to_tj_per_kg

MWH_TO_GJ = 3.6
TJ_TO_GJ = 1000.0
SUBCATEGORY = {"Fuel": "Fuel Within Organization", "Electricity": "Electricity Within Organization", "Heat or steam": "Heating Within Organization"}


def _clean(label: str | None) -> str:
    return re.sub(r"^C\d+ - ", "", label or "").strip().lower()


def _kind(row: dict) -> str | None:
    g = row.get("ghg") or {}
    cat = _clean(g.get("category_label"))
    if g.get("scope") == "scope_1":
        return "Fuel" if cat in {"stationary combustion", "mobile combustion"} else None
    if g.get("scope") == "scope_2":
        return "Heat or steam" if ("steam" in cat or "heat" in cat) else "Electricity"
    return None


def _mwh(value: float, unit: str) -> float:
    unit = (unit or "").lower()
    if "gwh" in unit:
        return value * 1000
    if "mwh" in unit:
        return value
    return value / 1000


async def _fuel_gj(db, org: str, row: dict, chosen: dict | None) -> tuple[float | None, str | None]:
    from extractor_core.export import to_record
    from .ghg_save import saver
    fields = (row.get("calc") or {}).get("fields") or {}
    qty, unit = float(fields.get("qty") or 0), (fields.get("qty_unit") or "").lower()
    doc = None
    try:
        rec = to_record(row)
        factor = await saver.resolve_factor(db, org, rec, await saver.resolve_category(db, rec), chosen)
        if factor.get("collection") == "fuel_database":
            doc = await db.fuel_database.find_one({"id": factor["id"]}, {"_id": 0, "calorific_value": 1, "calorific_value_unit": 1, "density": 1})
    except Exception:  # noqa: BLE001
        doc = None
    if not doc or not doc.get("calorific_value") or qty <= 0:
        return None, "No calorific value for this fuel"
    cv = _cv_to_tj_per_kg(float(doc["calorific_value"]), (doc.get("calorific_value_unit") or "TJ/kg").lower())
    density = float(doc["density"]) if doc.get("density") else 0.85
    kg = qty * 1000 if ("tonne" in unit or unit == "t") else qty * density if ("litre" in unit or unit == "l") else qty
    return kg * cv * TJ_TO_GJ, None


async def build(db, org: str, rows: list[dict], chosen_by_row: dict | None = None) -> dict:
    todo = [(r, _kind(r)) for r in rows if not r.get("derived") and (r.get("facility") or {}).get("id")]
    todo = [(r, k) for r, k in todo if k]
    if not todo:
        return {}
    fac_ids = list({r["facility"]["id"] for r, _ in todo})
    equity = {f["id"]: (f.get("equity_share_percentage") or 100) / 100
              async for f in db.facilities.find({"id": {"$in": fac_ids}, "organization_id": org}, {"_id": 0, "id": 1, "equity_share_percentage": 1})}
    manual = {}
    async for m in db.environment_records.find({"org_id": org, "category": "Energy", "facility_id": {"$in": fac_ids}, "source_type": {"$ne": "ghg_derived"},
                                                "is_current": {"$ne": False}}, {"_id": 0, "facility_id": 1, "subcategory": 1, "reporting_period": 1}):
        p = m.get("reporting_period") or {}
        manual[(m["facility_id"], m.get("subcategory"), str(p.get("year")), str(p.get("month") or "").lstrip("0"))] = True
    out = {}
    for row, kind in todo:
        fields = (row.get("calc") or {}).get("fields") or {}
        if kind == "Fuel":
            gj, note = await _fuel_gj(db, org, row, (chosen_by_row or {}).get(row["row_id"]))
        else:
            qty = float(fields.get("qty_energy") or 0)
            gj, note = (_mwh(qty, fields.get("qty_energy_unit") or "") * MWH_TO_GJ, None) if qty > 0 else (None, "No quantity to add to Energy")
        fac = row["facility"]["id"]
        if gj is not None:
            gj *= equity.get(fac, 1.0)
        period = str(row.get("reporting_period") or "")
        year, month = (period[:4], period[5:7].lstrip("0")) if re.fullmatch(r"\d{4}-\d{2}", period) else ("", "")
        out[row["row_id"]] = {"kind": kind, "gj": round(gj, 3) if gj is not None else None, "note": note,
                              "manual_exists": bool(year and manual.get((fac, SUBCATEGORY[kind], year, month)))}
    return out
