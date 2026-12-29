"""An Energy line for a Scope 1/2 energy line, for orgs that do not derive Energy from GHG records: fuels in GJ (quantity x calorific value), electricity/heat/steam/cooling in kWh."""
from __future__ import annotations

import copy
import re

from .units import to_canonical

TJ_PER_KG_TO_GJ = 1000.0
RENEWABLE = re.compile(r"renewable|solar|\bspv\b|wind|hydro", re.I)
KIND_OF = (("steam", "Steam Within Organization", "steam"), ("cool", "Cooling Within Organization", "cooling"), ("heat", "Heating Within Organization", "heating"))


FUEL_TYPES = ["Coal", "Diesel", "Petrol / Gasoline", "Natural Gas", "LPG", "CNG", "LNG", "Fuel Oil", "Furnace Oil", "Kerosene", "Biomass", "Biogas", "Biodiesel", "Wood / Wood Waste", "Other"]
FUEL_RULES = ((r"biodiesel", "Biodiesel"), (r"biogas", "Biogas"), (r"\bcng\b|compressed natural", "CNG"), (r"\blng\b|liquefied natural", "LNG"), (r"\blpg\b|liquefied petroleum|propane|butane", "LPG"),
              (r"natural gas|\bpng\b", "Natural Gas"), (r"furnace oil|\bf\.?o\.?\b", "Furnace Oil"), (r"diesel|\bhsd\b|\bldo\b|gas oil", "Diesel"), (r"petrol|gasoline", "Petrol / Gasoline"),
              (r"kerosene", "Kerosene"), (r"wood", "Wood / Wood Waste"), (r"biomass|bagasse|husk|briquette", "Biomass"), (r"fuel oil|residual", "Fuel Oil"), (r"coal|lignite|coke|anthracite", "Coal"))
ELECTRICITY_SOURCES = [("grid", "Grid electricity"), ("solar", "Solar"), ("wind", "Wind"), ("other_renewable", "Other renewable")]
HEAT_SOURCES = [("non_renewable", "Non-renewable"), ("renewable", "Renewable")]


def fuel_type_of(text: str | None) -> str:
    t = (text or "").lower()
    return next((opt for rx, opt in FUEL_RULES if re.search(rx, t)), "Other")


def source_options(tag: str) -> list[list[str]]:
    return [list(x) for x in (ELECTRICITY_SOURCES if tag == "electricity" else HEAT_SOURCES)]


def is_renewable_label(label: str | None) -> bool:
    """What the classification itself says: 'renewable' and not 'non-renewable' (same rule as the GHG-to-Energy sync)."""
    low = (label or "").lower()
    return "renewable" in low and "non" not in low


def default_source(tag: str, class_label: str, text: str) -> str:
    """Renewable or not comes from the classification; the line's own words only choose the renewable type."""
    if tag == "electricity":
        if not is_renewable_label(class_label):
            return "grid"
        low = text.lower()
        return "solar" if re.search(r"solar|\bspv\b|photovoltaic|rooftop", low) else "wind" if "wind" in low else "other_renewable"
    return "renewable" if is_renewable_label(class_label) else "non_renewable"


def _clean(label: str | None) -> str:
    return re.sub(r"^C\d+ - ", "", label or "").strip().lower()


def _kind(main: dict) -> tuple[str, str] | None:
    g = main.get("ghg") or {}
    cat = _clean(g.get("category_label"))
    if g.get("scope") == "scope_1":
        return ("Fuel Within Organization", "fuel") if cat in {"stationary combustion", "mobile combustion"} else None
    if g.get("scope") == "scope_2":
        text = f"{cat} {_clean(g.get('subcategory_label'))}"
        for word, sub, tag in KIND_OF:
            if word in text:
                return sub, tag
        return "Electricity Within Organization", "electricity"
    return None


def _cv_tj_per_kg(entry: dict) -> float | None:
    from .fuelfit import _tj_per_kg
    cv = entry.get("calorific_value")
    return _tj_per_kg(float(cv), entry.get("calorific_value_unit")) if cv else None


def _fuel_gj(entry: dict | None, qty: float, unit: str) -> tuple[float | None, str | None]:
    q, cu, dim, _ = to_canonical(qty, unit)
    cv = _cv_tj_per_kg(entry) if entry else None
    if q is None or not cu:
        return None, "No quantity to turn into Energy"
    if dim == "energy":
        return q * 0.0036, None
    if not cv:
        return None, "No calorific value for this fuel - add its Energy manually"
    dens = float((entry or {}).get("density") or 0)
    if dim == "mass":
        kg = q
    elif dim in ("volume", "gas_volume") and dens:
        kg = q * (1000 if dim == "gas_volume" else 1) * dens
    else:
        return None, "No density for this fuel, so its volume cannot be turned into Energy - add it manually"
    return kg * cv * TJ_PER_KG_TO_GJ, None


def build(main: dict, item: dict, idx) -> dict | None:
    """The linked Energy line of `main`, or None when the line is not an energy one."""
    kind = _kind(main)
    fields = (main.get("calc") or {}).get("fields") or {}
    if main.get("derived") or not kind:
        return None
    sub, tag = kind
    key = "qty" if tag == "fuel" else "qty_energy"
    qty, unit = fields.get(key), fields.get(f"{key}_unit")
    if qty is None or not unit:
        return None
    g = main["ghg"]
    note, value, vunit, fuel = None, None, "GJ", None
    if tag == "fuel":
        entry = idx.fuel_entry(g.get("subcategory_label"), g.get("category_label")) if idx else None
        fuel = (entry or {}).get("name") or g.get("subcategory_label")
        value, note = _fuel_gj(entry, float(qty), unit)
    else:
        q, cu, dim, _ = to_canonical(float(qty), unit)
        value, vunit = (q, "kWh") if dim == "energy" and q is not None else (None, "kWh")
        note = None if value is not None else f"Unit '{unit}' is not an energy unit"
    ok = value is not None
    row = copy.deepcopy(main)
    row.pop("review", None)
    row.pop("shown", None)
    label = f"Energy - {main.get('extracted_item')}"
    row.update(row_id=f"{main['item_id']}-e", parent_id=main["row_id"], derived=True, companion="energy", extracted_item=label, activity_id=None,
               activity_label=None, modules=[], amount=None, spend_amount=None, quantity=round(value, 6) if ok else None, unit=vunit if ok else None,
               dimension="energy" if ok else None)
    row["ghg"] = {"scope": "energy", "category": "energy", "subcategory": sub, "scope_label": "Energy", "category_label": "Energy", "subcategory_label": sub,
                  "category_id": None, "subcategory_id": None}
    row["calc"] = {"formula_id": "energy_direct" if ok else None, "formula_label": "Energy value saved to the Energy module", "ef_method": "activity",
                   "fields": {"energy": round(value, 6), "energy_unit": vunit} if ok else {}, "missing": [] if ok else ["Energy value"], "notes": [note] if note else [],
                   "info": [f"{float(qty):,.2f} {unit} x calorific value = {value:,.2f} GJ"] if ok and tag == "fuel" else [], "status": "ok" if ok else "incomplete",
                   "emergent_formula_id": None}
    class_label = f"{g.get('subcategory_label') or ''} {g.get('category_label') or ''}"
    text = main.get("extracted_item") or ""
    row["energy"] = ({"tag": tag, "field_label": "Fuel type", "fuel_type": fuel_type_of(f"{fuel or ''} {main.get('extracted_item') or ''}"), "options": [[o, o] for o in FUEL_TYPES]} if tag == "fuel"
                     else {"tag": tag, "field_label": "Source", "source": default_source(tag, class_label, text), "options": source_options(tag), "source_basis": "classification"})
    row["decision"] = {**main["decision"], "reason": f"Auto-added Energy line of {main['row_id']}"}
    return row


ENERGY_UNITS = {u.lower(): u for u in ("J", "kJ", "MJ", "GJ", "TJ", "kWh", "MWh", "GWh")}


def set_value(row: dict, qty: float | None, unit: str | None, source: str | None = None) -> None:
    """Reviewer's own Energy value (and fuel type / source) for this line; the unit is one the Energy module accepts."""
    cur = (row.get("calc") or {}).get("fields") or {}
    qty = cur.get("energy") if qty is None else qty
    u = ENERGY_UNITS.get(str(unit or cur.get("energy_unit") or "").lower())
    if qty is None or qty < 0 or not u:
        raise ValueError(f"Enter an Energy value of 0 or more in one of: {', '.join(ENERGY_UNITS.values())}")
    en = row.get("energy") or {}
    if source:
        if source not in {o[0] for o in en.get("options") or []}:
            raise ValueError(f"'{source}' is not an option for {en.get('field_label', 'this line')}")
        row["energy"] = {**en, "fuel_type" if en.get("tag") == "fuel" else "source": source}
    row["calc"] = {**row["calc"], "formula_id": "energy_direct", "fields": {"energy": round(float(qty), 6), "energy_unit": u}, "missing": [], "notes": [],
                   "info": ["Energy value entered by the reviewer"], "status": "ok"}
    row.update(quantity=round(float(qty), 6), unit=u, dimension="energy")


def ensure_options(row: dict, parent: dict | None = None) -> None:
    """Energy lines made before the fuel-type / source choices existed (or with the old renewable guess) get them from the main line's classification."""
    en = row.get("energy")
    if row.get("companion") != "energy" or not en or (en.get("options") and en.get("source_basis") == "classification" or en.get("tag") == "fuel" and en.get("options")):
        return
    g = (parent or {}).get("ghg") or {}
    class_label = f"{g.get('subcategory_label') or ''} {g.get('category_label') or ''}"
    row["energy"] = {**en, "field_label": "Source", "source": default_source(en.get("tag"), class_label, row.get("extracted_item") or ""),
                     "options": source_options(en.get("tag")), "source_basis": "classification"}
    if en.get("tag") == "fuel":
        text = f"{en.get('fuel_type') or ''} {row.get('extracted_item') or ''}"
        row["energy"] = {**en, "field_label": "Fuel type", "fuel_type": fuel_type_of(text), "options": [[o, o] for o in FUEL_TYPES]}
