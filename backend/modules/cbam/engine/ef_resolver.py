"""Emission-factor lookup for source streams: the user's own value first, then the organisation's custom factor, then the IPCC / DEFRA fuel library."""
import re

from shared.database.mongo import db as host_db

KG_PER = {"kg": 1.0, "g": 0.001, "t": 1000.0, "tonne": 1000.0, "tonnes": 1000.0}
L_PER = {"l": 1.0, "litre": 1.0, "liter": 1.0, "ml": 0.001, "kl": 1000.0, "m3": 1000.0, "nm3": 1000.0, "cm3": 0.001}
SOURCE_RANK = ("ipcc 2006", "ipcc", "defra", "us epa")       # best source first; unknown sources come last
CUSTOM_UNIT = re.compile(r"^\s*(kg|t|g)\s*co2e?\s*/\s*(.+?)\s*$", re.I)
T_PER = {"kg": 0.001, "g": 1e-6, "t": 1.0}
MJ_TO_TJ = 1e-6
STATIONARY = "Stationary Combustion"
CUSTOM_WARNING = "Custom factors are CO2e. CBAM counts CO2 for combustion fuels. Check that the factor has no CH4 or N2O."


def normalise_unit(unit: str | None) -> str:
    return (unit or "").strip().lower().replace(" ", "").replace("³", "3")


def _family(unit: str) -> tuple[str | None, float | None]:
    """('mass', kg per unit) or ('vol', litres per unit); (None, None) when the unit is not known."""
    if unit in KG_PER:
        return "mass", KG_PER[unit]
    if unit in L_PER:
        return "vol", L_PER[unit]
    return None, None


def _exact(name: str) -> dict:
    return {"$regex": f"^{re.escape(name.strip())}$", "$options": "i"}


def _library_rank(doc: dict, country: str | None) -> tuple[int, int]:
    """Sort key: factors for the facility's own country first, then by source."""
    src = (doc.get("source") or "").lower()
    source_rank = next((i for i, k in enumerate(SOURCE_RANK) if src.startswith(k)), len(SOURCE_RANK))
    local = 0 if country and (doc.get("region") or "").lower() == country.lower() else 1
    return local, source_rank


def _hit(kind: str, ncv: float | None, ef: float, tier: str, source: str) -> dict:
    return {"kind": kind, "ncv": ncv, "ef": ef, "tier": tier, "source": source}


def custom_factor(doc: dict, unit: str) -> tuple[dict | None, str | None]:
    """An organisation factor in 'kg CO2e/<unit>' as t CO2e per stream unit, or (None, reason)."""
    m = CUSTOM_UNIT.match(doc.get("unit") or "")
    if not m:
        return None, f"Custom factor '{doc.get('sub_category')}' has a unit I cannot read ({doc.get('unit')})."
    (fam_d, base_d), (fam_s, base_s) = _family(normalise_unit(m.group(2))), _family(unit)
    if not fam_d or fam_d != fam_s:
        return None, f"Custom factor '{doc.get('sub_category')}' is in {doc.get('unit')}, but the stream unit is '{unit}'. Use the same unit."
    ef = float(doc["factor"]) * T_PER[m.group(1).lower()] * base_s / base_d
    return _hit("process", None, ef, "custom", f"Custom factor: {doc.get('sub_category') or doc.get('name')} ({doc.get('source') or 'organisation'})"), None


def library_factor(doc: dict, unit: str) -> tuple[dict | None, str | None]:
    """NCV (TJ per stream unit) and EF (t CO2/TJ) of a library fuel, or (None, reason)."""
    cv = float(doc["calorific_value"])
    cv_tj_per_kg = cv * MJ_TO_TJ if (doc.get("calorific_value_unit") or "").upper().startswith("MJ") else cv
    fam, base = _family(unit)
    if fam == "mass":
        ncv = cv_tj_per_kg * base
    elif fam == "vol":
        if not doc.get("density"):
            return None, f"{doc.get('fuel_name')} has no density in the library, so it cannot be converted to '{unit}'. Use a mass unit (t) or enter the NCV."
        ncv = cv_tj_per_kg * float(doc["density"]) * base
    else:
        return None, f"Unit '{unit}' is not known. Use kg, t, L, kl or m3."
    return _hit("combustion", ncv, float(doc["emission_factor_co2"]) / 1000.0, "library", f"{doc.get('source') or 'Library'} ({doc.get('region') or 'Global'})"), None


async def _custom_docs(org_id: str, fuel: str) -> list[dict]:
    query = {"is_custom": True, "organization_id": org_id, "$or": [{"sub_category": _exact(fuel)}, {"name": _exact(fuel)}]}
    return await host_db.emission_factors.find(query, {"_id": 0}).to_list(20)


async def _library_docs(fuel: str, country: str | None) -> list[dict]:
    query = {"fuel_name": _exact(fuel), "calorific_value": {"$ne": None}, "emission_factor_co2": {"$ne": None}}
    docs = await host_db.fuel_database.find(query, {"_id": 0}).to_list(50)
    return sorted(docs, key=lambda d: _library_rank(d, country))


async def resolve(org_id: str, fuel: str, unit: str, country: str | None = None) -> dict:
    """One answer for one fuel: found + factors + source, or not found + suggestions. Custom factors win over the library."""
    out: dict = {"found": False, "fuel": fuel, "unit": unit, "warnings": [], "alternatives": []}
    fuel, u = (fuel or "").strip(), normalise_unit(unit)
    if not fuel:
        return out
    hits: list[dict] = []
    for docs, build, note in ((await _custom_docs(org_id, fuel), custom_factor, CUSTOM_WARNING), (await _library_docs(fuel, country), library_factor, None)):
        for doc in docs:
            hit, why = build(doc, u)
            if not hit:
                if why not in out["warnings"]:
                    out["warnings"].append(why)
            elif not any(h["source"] == hit["source"] and h["ef"] == hit["ef"] for h in hits):
                hits.append(hit)
                if note and note not in out["warnings"] and len(hits) == 1:
                    out["warnings"].append(note)
    if hits:
        out.update(found=True, **hits[0])
        out["alternatives"] = [{k: h[k] for k in ("source", "ncv", "ef")} for h in hits[1:]]
        if u == "nm3" and hits[0]["kind"] == "combustion":
            out["warnings"].append("Nm3 is treated as m3.")
    else:
        out["suggestions"] = await list_fuels(org_id, fuel, 8)
    return out


async def list_fuels(org_id: str, q: str = "", limit: int = 30, stationary: bool = False, library_only: bool = False) -> list[str]:
    rx = {"$regex": re.escape(q.strip()), "$options": "i"} if q.strip() else {"$exists": True}
    custom = {"is_custom": True, "organization_id": org_id, "sub_category": rx}
    library = {"fuel_name": rx, "calorific_value": {"$ne": None}, "emission_factor_co2": {"$ne": None}}
    if stationary:
        custom["category"] = STATIONARY
        library["$or"] = [{"category": STATIONARY}, {"categories": STATIONARY}]
    own = [] if library_only else await host_db.emission_factors.distinct("sub_category", custom)
    names = {n.strip() for n in [*own, *await host_db.fuel_database.distinct("fuel_name", library)]
             if n and "\n" not in n and len(n) < 60}
    return sorted(names, key=str.lower)[:limit]


def _blank(v) -> bool:
    return v in (None, "")


async def fill_streams(org_id: str, country: str | None, streams: list[dict]) -> None:
    """Fill blank factors of streams that name a fuel. A value the user typed is never replaced."""
    for s in streams or []:
        if not s.get("fuel") or s.get("kind") == "mass_balance":
            continue
        if not (_blank(s.get("ef")) or (s.get("kind", "combustion") == "combustion" and _blank(s.get("ncv")))):
            continue
        r = await resolve(org_id, s["fuel"], s.get("unit", ""), country)
        if r["found"]:
            s.update(kind=r["kind"], ncv=r["ncv"], ef=r["ef"], ef_source=r["source"], ef_tier=r["tier"])
        else:
            s["ef_source"], s["ef_tier"] = "No factor found", "none"
