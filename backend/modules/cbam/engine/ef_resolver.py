"""Emission-factor lookup for source streams: the user's own value first, then the organisation's custom factor, then the IPCC / DEFRA fuel library."""
import re

from shared.database.mongo import db as host_db

KG_PER = {"kg": 1.0, "g": 0.001, "t": 1000.0, "tonne": 1000.0, "tonnes": 1000.0}
L_PER = {"l": 1.0, "litre": 1.0, "liter": 1.0, "ml": 0.001, "kl": 1000.0, "m3": 1000.0, "nm3": 1000.0, "cm3": 0.001}
SOURCE_RANK = ("ipcc 2006", "ipcc", "defra", "us epa")
MJ_TO_TJ = 1e-6


def _u(unit: str | None) -> str:
    return (unit or "").strip().lower().replace(" ", "").replace("³", "3")


def _family(unit: str):
    if unit in KG_PER:
        return "mass", KG_PER[unit]
    if unit in L_PER:
        return "vol", L_PER[unit]
    return None, None


def _exact(name: str) -> dict:
    return {"$regex": f"^{re.escape(name.strip())}$", "$options": "i"}


def _rank(doc: dict, country: str | None) -> tuple:
    src = (doc.get("source") or "").lower()
    r = next((i for i, k in enumerate(SOURCE_RANK) if src.startswith(k)), len(SOURCE_RANK))
    local = 0 if country and (doc.get("region") or "").lower() == country.lower() else 1
    return (local, r)


def _custom(doc: dict, unit: str) -> tuple[dict | None, str | None]:
    m = re.match(r"^\s*(kg|t|g)\s*co2e?\s*/\s*(.+?)\s*$", doc.get("unit") or "", re.I)
    if not m:
        return None, f"Custom factor '{doc.get('sub_category')}' has an unit I cannot read ({doc.get('unit')})."
    num_t = {"kg": 0.001, "g": 1e-6, "t": 1.0}[m.group(1).lower()]
    (fam_d, base_d), (fam_s, base_s) = _family(_u(m.group(2))), _family(unit)
    if not fam_d or fam_d != fam_s:
        return None, f"Custom factor '{doc.get('sub_category')}' is in {doc.get('unit')}, but the stream unit is '{unit}'. Use the same unit."
    ef = float(doc["factor"]) * num_t * base_s / base_d
    warn = "Custom factors are CO2e. CBAM counts CO2 for combustion fuels. Check that the factor has no CH4 or N2O."
    return {"kind": "process", "ncv": None, "ef": ef, "tier": "custom",
            "source": f"Custom factor: {doc.get('sub_category') or doc.get('name')} ({doc.get('source') or 'organisation'})", "warning": warn}, None


def _library(doc: dict, unit: str) -> tuple[dict | None, str | None]:
    cv = float(doc["calorific_value"])
    cv_tj_kg = cv * MJ_TO_TJ if (doc.get("calorific_value_unit") or "").upper().startswith("MJ") else cv
    fam, base = _family(unit)
    if fam == "mass":
        ncv = cv_tj_kg * base
    elif fam == "vol":
        if not doc.get("density"):
            return None, f"{doc.get('fuel_name')} has no density in the library, so it cannot be converted to '{unit}'. Use a mass unit (t) or enter the NCV."
        ncv = cv_tj_kg * float(doc["density"]) * base
    else:
        return None, f"Unit '{unit}' is not known. Use kg, t, L, kl or m3."
    region = doc.get("region") or "Global"
    return {"kind": "combustion", "ncv": ncv, "ef": float(doc["emission_factor_co2"]) / 1000.0, "tier": "library",
            "source": f"{doc.get('source') or 'Library'} ({region})", "warning": "Nm3 is treated as m3." if unit == "nm3" else None}, None


async def resolve(org_id: str, fuel: str, unit: str, country: str | None = None) -> dict:
    """One answer for one fuel / material: found + factors + source, or not found + suggestions."""
    out: dict = {"found": False, "fuel": fuel, "unit": unit, "warnings": [], "alternatives": []}
    fuel, u = (fuel or "").strip(), _u(unit)
    if not fuel:
        return out
    customs = await host_db.emission_factors.find({"is_custom": True, "organization_id": org_id,
                                                   "$or": [{"sub_category": _exact(fuel)}, {"name": _exact(fuel)}]}, {"_id": 0}).to_list(20)
    for doc in customs:
        hit, why = _custom(doc, u)
        if hit:
            out.update(found=True, **{k: v for k, v in hit.items() if k != "warning"})
            if hit["warning"]:
                out["warnings"].append(hit["warning"])
            break
        out["warnings"].append(why)
    libs = await host_db.fuel_database.find({"fuel_name": _exact(fuel), "calorific_value": {"$ne": None}, "emission_factor_co2": {"$ne": None}},
                                            {"_id": 0}).to_list(50)
    libs.sort(key=lambda d: _rank(d, country))
    seen = set()
    for doc in libs:
        hit, why = _library(doc, u)
        if not hit:
            if why not in out["warnings"]:
                out["warnings"].append(why)
            continue
        key = (hit["source"], hit["ncv"], hit["ef"])
        if key in seen:
            continue
        seen.add(key)
        if not out["found"]:
            out.update(found=True, **{k: v for k, v in hit.items() if k != "warning"})
            if hit["warning"]:
                out["warnings"].append(hit["warning"])
        else:
            out["alternatives"].append({k: hit[k] for k in ("source", "ncv", "ef")})
    if not out["found"]:
        out["suggestions"] = await list_fuels(org_id, fuel, 8)
    return out


async def list_fuels(org_id: str, q: str = "", limit: int = 30, stationary: bool = False) -> list[str]:
    rx = {"$regex": re.escape(q.strip()), "$options": "i"} if q.strip() else {"$exists": True}
    cq = {"is_custom": True, "organization_id": org_id, "sub_category": rx}
    lq = {"fuel_name": rx, "calorific_value": {"$ne": None}, "emission_factor_co2": {"$ne": None}}
    if stationary:
        cq["category"] = "Stationary Combustion"
        lq["$or"] = [{"category": "Stationary Combustion"}, {"categories": "Stationary Combustion"}]
    names = {n.strip() for n in [*await host_db.emission_factors.distinct("sub_category", cq), *await host_db.fuel_database.distinct("fuel_name", lq)]
             if n and "\n" not in n and len(n) < 60}
    return sorted(names, key=str.lower)[:limit]


def _blank(v) -> bool:
    return v in (None, "")


async def fill_streams(org_id: str, country: str | None, streams: list[dict]) -> None:
    """Fill blank factors of streams that name a fuel. A value the user typed is never replaced."""
    for s in streams or []:
        if not s.get("fuel") or s.get("kind") == "mass_balance":
            continue
        need = _blank(s.get("ef")) or (s.get("kind", "combustion") == "combustion" and _blank(s.get("ncv")))
        if not need:
            continue
        r = await resolve(org_id, s["fuel"], s.get("unit", ""), country)
        if r["found"]:
            s.update(kind=r["kind"], ncv=r["ncv"], ef=r["ef"], ef_source=r["source"], ef_tier=r["tier"])
        else:
            s["ef_source"], s["ef_tier"] = "No factor found", "none"
