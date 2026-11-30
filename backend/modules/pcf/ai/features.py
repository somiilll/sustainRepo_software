"""The three AI features, each with a deterministic fallback.

Principle: the AI picks, ranks, explains and extracts – it never produces a footprint number. Every kgCO2e figure
(including the saving of each reduction lever) is computed by the calculation engine.
"""
import base64
import copy
import hashlib
import json
import re

from ..engine.calc import compute
from . import client
from .client import AIUnavailable

MATERIAL_CLASSES = ["metal", "plastic", "paper", "glass", "wood", "mineral", "other"]


# =============================================================================== 1. factor suggestions
SYNONYMS = {
    "mat-al-primary": ["aluminium", "aluminum", "alu", "extrusion", "6063", "6061", "heatsink", "al "],
    "mat-al-recycled": ["recycled aluminium", "secondary aluminium", "recycled aluminum"],
    "mat-steel-bof": ["steel", "sheet", "plate", "galvanised", "galvanized", "bracket", "hot-rolled", "hrc", "crc", "cold-rolled", "screw", "bolt", "nut", "washer"],
    "mat-steel-eaf": ["recycled steel", "eaf", "scrap-based", "rebar"],
    "mat-steel-avg": ["steel", "iron", "fastener"],
    "mat-steel-stainless": ["stainless", "ss304", "ss316", "inox"],
    "mat-copper": ["copper", "wire", "cable", "wiring", "winding", "busbar"],
    "mat-brass": ["brass", "pin", "terminal"],
    "mat-zinc": ["zinc", "galvanising", "die-cast", "zamak"],
    "mat-pp": ["pp", "polypropylene", "housing", "cap", "closure"],
    "mat-hdpe": ["hdpe", "polyethylene", "drum", "canister"],
    "mat-ldpe": ["ldpe", "film", "wrap", "bag", "strap", "stretch"],
    "mat-pet": ["pet", "bottle", "polyester"],
    "mat-pvc": ["pvc", "sheath", "insulation", "vinyl"],
    "mat-ps": ["ps", "eps", "polystyrene", "foam", "insert"],
    "mat-abs": ["abs", "casing", "enclosure"],
    "mat-pc": ["polycarbonate", "pc ", "lens", "cover"],
    "mat-pmma": ["pmma", "acrylic", "diffuser", "light guide", "perspex"],
    "mat-pa6": ["nylon", "pa6", "pa66", "polyamide", "cable tie"],
    "mat-rubber-synth": ["rubber", "gasket", "seal", "o-ring", "epdm", "sbr"],
    "mat-glass-container": ["glass bottle", "jar", "vial"],
    "mat-glass-flat": ["glass", "pane", "window", "panel glass"],
    "mat-corrugated": ["carton", "box", "cardboard", "corrugated", "shipper"],
    "mat-kraft": ["kraft", "paper bag", "wrapping paper"],
    "mat-paper-graphic": ["paper", "manual", "leaflet", "label", "instruction"],
    "mat-wood-softwood": ["wood", "timber", "plank", "crate"],
    "mat-wood-pallet": ["pallet"],
    "mat-cement-cem1": ["cement", "clinker"],
    "mat-concrete": ["concrete"],
}


def _has_word(word: str, text: str) -> bool:
    """Whole-word (or whole-phrase) match, so 'pp' does not match inside 'copper'."""
    return re.search(r"(?<![a-z0-9])" + re.escape(word.strip()) + r"(?![a-z0-9])", text) is not None


def rule_suggestions(name: str, candidates: list[dict], limit: int = 3) -> list[dict]:
    text = f" {name.lower()} "
    scored = []
    for f in candidates:
        words = SYNONYMS.get(f["id"], []) + [w for w in re.findall(r"[a-z0-9]{3,}", f["name"].lower())]
        hits = [w for w in dict.fromkeys(words) if w.strip() and _has_word(w, text)]
        if hits:
            score = sum(len(w) for w in hits) + (6 if f["id"] in SYNONYMS and any(_has_word(w, text) for w in SYNONYMS[f["id"]][:2]) else 0)
            scored.append((score, f, hits))
    scored.sort(key=lambda x: -x[0])
    out = []
    for i, (score, f, hits) in enumerate(scored[:limit]):
        out.append({"factor_id": f["id"], "confidence": "medium" if i == 0 and score >= 8 else "low",
                    "reason": f"Name matches '{', '.join(h.strip() for h in hits[:3])}'"})
    return out


async def suggest_factors(item: dict, candidates: list[dict]) -> dict:
    """item: {name, type, origin, description}. candidates: per-kg material factors (builtin + custom)."""
    ids = [c["id"] for c in candidates]
    by_id = {c["id"]: c for c in candidates}
    if client.enabled():
        lines = "\n".join(f"{c['id']} | {c['name']} | {c.get('region', '')} | {c['co2e']:g} kgCO2e/kg | {c.get('quality', '')}" for c in candidates)
        schema = {
            "type": "object", "additionalProperties": False,
            "required": ["suggestions", "material_class", "cbam_relevant", "cn_code", "note"],
            "properties": {
                "suggestions": {"type": "array", "items": {
                    "type": "object", "additionalProperties": False, "required": ["factor_id", "confidence", "reason"],
                    "properties": {"factor_id": {"type": "string", "enum": ids},
                                   "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
                                   "reason": {"type": "string"}}}},
                "material_class": {"type": "string", "enum": MATERIAL_CLASSES},
                "cbam_relevant": {"type": "boolean"},
                "cn_code": {"type": "string"},
                "note": {"type": "string"},
            },
        }
        system = ("You match bill-of-materials lines to cradle-to-gate emission factors for an ISO 14067 product carbon footprint. "
                  "Pick up to 3 factors from the candidate list only, best first. Judge by the material the part is made of, "
                  "not its function. Be honest with confidence: 'high' only when the material is explicit in the name. "
                  "Keep each reason under 20 words. cbam_relevant is true when the part is iron/steel, aluminium, cement, "
                  "fertiliser or hydrogen; then give the most likely 4-8 digit CN code, otherwise an empty string. "
                  "Use note (under 25 words) for caveats such as electronics or composites that no single factor fits.")
        prompt = (f"Component: {item.get('name', '')}\nType: {item.get('type', 'component')}\nOrigin: {item.get('origin', '')}\n"
                  f"Extra context: {item.get('description', '')}\n\nCandidate factors (id | name | region | value | quality):\n{lines}")
        try:
            r = await client.call_json(system, prompt, schema, effort="low", max_tokens=2000)
            sugg = [s for s in r["suggestions"] if s["factor_id"] in by_id][:3]
            return {"source": "ai", "suggestions": [{**s, "factor": by_id[s["factor_id"]]} for s in sugg],
                    "material_class": r["material_class"], "cbam_relevant": r["cbam_relevant"],
                    "cn_code": r["cn_code"].replace(" ", ""), "note": r["note"]}
        except AIUnavailable as e:
            fallback_reason = str(e)
    else:
        fallback_reason = "AI is not configured"
    sugg = rule_suggestions(item.get("name", ""), candidates)
    return {"source": "rules", "fallback_reason": fallback_reason,
            "suggestions": [{**s, "factor": by_id[s["factor_id"]]} for s in sugg],
            "material_class": (by_id[sugg[0]["factor_id"]].get("material_class") if sugg else None) or "other",
            "cbam_relevant": False, "cn_code": "", "note": "" if sugg else "No keyword match – pick a factor manually."}


# =============================================================================== 2. reduction levers + insights
ALTERNATIVE = {
    "mat-al-primary": ("mat-al-recycled", "Switch to recycled aluminium"),
    "mat-steel-bof": ("mat-steel-eaf", "Source EAF (scrap-based) steel"),
    "mat-steel-avg": ("mat-steel-eaf", "Source EAF (scrap-based) steel"),
    "mat-paper-graphic": ("mat-kraft", "Use kraft / recycled-content paper"),
}
SECTOR_ALT = {"Aluminium": ("mat-al-recycled", "Switch to recycled aluminium"), "Iron and steel": ("mat-steel-eaf", "Source EAF (scrap-based) steel")}


def _lever_id(kind: str, section: str, line_id: str) -> str:
    return hashlib.sha1(f"{kind}:{section}:{line_id}".encode()).hexdigest()[:10]


def candidate_levers(p: dict, r: dict) -> list[dict]:
    """What-if changes the engine can simulate. Each carries the exact field updates to apply."""
    out = []
    inc = {(l["section"], l["id"]): l for l in r["lines"] if not l["excluded"]}
    for c in p.get("components", []):
        l = inc.get(("components", c["id"]))
        if not l or l["co2e"] <= 0:
            continue
        alt = None
        if (c.get("ef_source") or "library") == "library" and c.get("ef_id") in ALTERNATIVE:
            alt = ALTERNATIVE[c["ef_id"]]
        elif c.get("ef_source") == "cbam_dv":
            alt = SECTOR_ALT.get((c.get("factor_meta") or {}).get("sector", ""))
        if alt:
            out.append({"kind": "switch_material", "section": "components", "line_id": c["id"], "title": f"{alt[1]} – {c['name']}",
                        "change": {"ef_source": "library", "ef_id": alt[0], "factor_value": None, "factor_ref": None, "factor_meta": {}}})
        if l["share"] >= 0.05:
            out.append({"kind": "lightweight", "section": "components", "line_id": c["id"], "title": f"Lightweight {c['name']} by 10%",
                        "change": {"unit_mass": round(float(c.get("unit_mass") or 0) * 0.9, 6)}})
        if float(c.get("waste_pct") or 0) >= 5:
            out.append({"kind": "scrap", "section": "components", "line_id": c["id"], "title": f"Halve production scrap on {c['name']}",
                        "change": {"waste_pct": round(float(c["waste_pct"]) / 2, 2)}})
    for m in p.get("manufacturing", []):
        l = inc.get(("manufacturing", m["id"]))
        if l and m.get("kind") == "electricity" and l["co2e"] > 0 and m.get("contract_ef") in (None, ""):
            out.append({"kind": "renewable", "section": "manufacturing", "line_id": m["id"], "title": f"Renewable electricity (PPA / I-REC) – {m['name']}",
                        "change": {"contract_ef": 0, "contract_label": "Renewable PPA / I-REC", "td_loss_pct": 0}})
    for u in p.get("use", []):
        l = inc.get(("use", u["id"]))
        if l and l["co2e"] > 0:
            out.append({"kind": "efficiency", "section": "use", "line_id": u["id"], "title": f"Cut use-phase consumption 20% – {u['name']}",
                        "change": {"amount": round(float(u.get("amount") or 0) * 0.8, 6)}})
    return out


def simulate(p: dict, lever: dict, lookup, st) -> float:
    q = copy.deepcopy(p)
    for line in q.get(lever["section"], []):
        if line["id"] == lever["line_id"]:
            line.update(lever["change"])
    return compute(q, lookup, st)["total"]


def levers_with_savings(p: dict, r: dict, lookup, st) -> list[dict]:
    base = r["total"]
    out = []
    for lv in candidate_levers(p, r):
        new = simulate(p, lv, lookup, st)
        saving = base - new
        if saving > 1e-9:
            out.append({**lv, "id": _lever_id(lv["kind"], lv["section"], lv["line_id"]), "saving_kg": saving,
                        "saving_pct": saving / base if base else 0, "new_total": new})
    return sorted(out, key=lambda x: -x["saving_kg"])


def _rule_summary(p: dict, r: dict) -> tuple[str, list[str]]:
    stages = sorted([s for s in r["stages"] if s["in_boundary"]], key=lambda s: -s["co2e"])
    top = stages[0] if stages else None
    hot = r["hotspots"][0] if r["hotspots"] else None
    unit = "kg" if r["declared_unit"] == "kg" else "unit"
    summary = (f"{p['name']} has a footprint of {r['total']:.2f} kgCO2e per {unit}"
               + (f", driven mainly by {top['label'].lower()} ({top['share'] * 100:.0f}%)" if top else "") + "."
               + (f" The largest single line is {hot['name']} ({hot['share'] * 100:.0f}%)." if hot else ""))
    points = [f"Primary data share is {r['primary_data_share'] * 100:.0f}%.",
              f"Data quality: {(r['dqr'] or {}).get('rating', 'n/a')}.", f"{len(r['warnings'])} open point(s) to resolve."]
    return summary, points


def _kg(v: float) -> float:
    """Readable precision for the model: 2 decimals from 1 kg up, 3 significant figures below."""
    return round(v, 2) if abs(v) >= 1 else float(f"{v:.3g}")


def _context(p: dict, r: dict, levers: list[dict]) -> str:
    lines = sorted([l for l in r["lines"] if not l["excluded"]], key=lambda l: -l["co2e"])[:10]
    ctx = {
        "product": {k: p.get(k) for k in ("name", "category", "manufacturing_location", "boundary", "declared_unit", "reference_year", "status")},
        "total_kgco2e": _kg(r["total"]), "intensity_per_kg": r["intensity_per_kg"] and round(r["intensity_per_kg"], 3),
        "stages": [{"stage": s["label"], "kgco2e": _kg(s["co2e"]), "share_pct": round(s["share"] * 100, 1)} for s in r["stages"] if s["in_boundary"]],
        "top_lines": [{"name": l["name"], "section": l["section"], "kgco2e": _kg(l["co2e"]), "share_pct": round(l["share"] * 100, 1),
                       "factor": (l["ef"] or {}).get("name"), "factor_quality": (l["ef"] or {}).get("quality"), "primary_data": l["primary"]} for l in lines],
        "primary_data_share_pct": round(r["primary_data_share"] * 100, 1),
        "data_quality": r["dqr"] and {"rating": r["dqr"]["rating"], "overall_1_best_3_worst": r["dqr"]["overall"],
                                      "technological": r["dqr"]["te"], "geographical": r["dqr"]["ge"], "temporal": r["dqr"]["ti"]},
        "open_points": r["warnings"][:8],
        "reduction_options": [{"lever_id": lv["id"], "title": lv["title"], "saving_kgco2e": _kg(lv["saving_kg"]),
                               "saving_pct": round(lv["saving_pct"] * 100, 1)} for lv in levers],
    }
    return json.dumps(ctx, ensure_ascii=False)


async def insights(p: dict, r: dict, lookup, st) -> dict:
    levers = levers_with_savings(p, r, lookup, st)
    by_id = {lv["id"]: lv for lv in levers}
    if client.enabled() and r["total"] > 0:
        schema = {
            "type": "object", "additionalProperties": False, "required": ["summary", "key_points", "levers", "data_actions"],
            "properties": {
                "summary": {"type": "string"},
                "key_points": {"type": "array", "items": {"type": "string"}},
                "levers": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["lever_id", "why"],
                                                      "properties": {"lever_id": {"type": "string", "enum": list(by_id) or ["none"]},
                                                                     "why": {"type": "string"}}}},
                "data_actions": {"type": "array", "items": {"type": "string"}},
            },
        }
        system = ("You are a product carbon footprint analyst writing for a sustainability manager. You receive one ISO 14067 "
                  "footprint as JSON. Write: summary – 2 to 3 plain sentences on what drives the footprint; key_points – 3 to 4 "
                  "short observations a reviewer would care about (data quality, primary data, open points, boundary); levers – "
                  "pick and rank up to 4 of the given reduction_options by practicality and impact, each with a one-sentence why "
                  "(feasibility, cost, supplier dependency); data_actions – up to 3 concrete next steps to improve data quality. "
                  "Only use numbers that appear in the JSON. Never invent a saving or a factor value. No markdown.")
        try:
            out = await client.call_json(system, _context(p, r, levers), schema, effort="medium", max_tokens=6000)
            chosen = []
            for x in out["levers"]:
                if x["lever_id"] in by_id and x["lever_id"] not in {c["id"] for c in chosen}:
                    chosen.append({**by_id[x["lever_id"]], "why": x["why"]})
            return {"source": "ai", "summary": out["summary"], "key_points": out["key_points"][:5],
                    "levers": chosen[:4], "data_actions": out["data_actions"][:3], "all_levers": len(levers)}
        except AIUnavailable as e:
            reason = str(e)
    else:
        reason = "AI is not configured" if not client.enabled() else "No emissions yet"
    summary, points = _rule_summary(p, r)
    return {"source": "rules", "fallback_reason": reason, "summary": summary, "key_points": points,
            "levers": [{**lv, "why": ""} for lv in levers[:4]], "data_actions": [], "all_levers": len(levers)}


# =============================================================================== 3. supplier PCF / EPD extraction
PCF_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["found", "document_type", "supplier_name", "product_name", "pcf_value", "pcf_unit", "declared_unit",
                 "declared_unit_mass_kg", "boundary", "standard", "gwp_source", "reference_year", "biogenic_included",
                 "primary_data_share_pct", "third_party_verified", "verifier", "evidence", "notes"],
    "properties": {
        "found": {"type": "boolean"},
        "document_type": {"type": "string", "enum": ["PCF report", "EPD", "PACT footprint", "LCA study", "other"]},
        "supplier_name": {"type": "string"},
        "product_name": {"type": "string"},
        "pcf_value": {"anyOf": [{"type": "number"}, {"type": "null"}]},
        "pcf_unit": {"type": "string"},
        "declared_unit": {"type": "string"},
        "declared_unit_mass_kg": {"anyOf": [{"type": "number"}, {"type": "null"}]},
        "boundary": {"type": "string", "enum": ["cradle-to-gate", "cradle-to-grave", "gate-to-gate", "unknown"]},
        "standard": {"type": "string"},
        "gwp_source": {"type": "string", "enum": ["AR6", "AR5", "AR4", "unknown"]},
        "reference_year": {"anyOf": [{"type": "integer"}, {"type": "null"}]},
        "biogenic_included": {"anyOf": [{"type": "boolean"}, {"type": "null"}]},
        "primary_data_share_pct": {"anyOf": [{"type": "number"}, {"type": "null"}]},
        "third_party_verified": {"anyOf": [{"type": "boolean"}, {"type": "null"}]},
        "verifier": {"type": "string"},
        "evidence": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["field", "quote", "page"],
                                                 "properties": {"field": {"type": "string"}, "quote": {"type": "string"},
                                                                "page": {"anyOf": [{"type": "integer"}, {"type": "null"}]}}}},
        "notes": {"type": "string"},
    },
}


def _co2_mass_kg(unit: str) -> float | None:
    """kg of CO2e represented by one unit of the value: tCO2e -> 1000, kgCO2e -> 1, gCO2e -> 0.001."""
    u = unit.replace(" ", "").lower()
    if re.search(r"(^|[^k])tco2|tonnes?co2|tco₂", u):
        return 1000.0
    if "kgco2" in u or "kgco₂" in u:
        return 1.0
    if re.search(r"(^|[^k])gco2|gco₂", u):
        return 0.001
    return None


def _per_mass_kg(text: str) -> float | None:
    """Mass of the denominator if the unit is per mass: '/kg', 'per kg', '1 kg' -> 1; '/t', 'per tonne' -> 1000."""
    t = " ".join(text.lower().split())
    if re.search(r"(/|(?<![a-z])per|(?<![0-9.])1)\s*(kg|kilogram)s?(?![a-z])", t):
        return 1.0
    if re.search(r"(/|(?<![a-z])per|(?<![0-9.])1)\s*(t|tonne|ton|metric ton)s?(?![a-z])", t):
        return 1000.0
    return None


def check_extraction(x: dict, our_year: int) -> dict:
    """Turn an extraction into a kgCO2e-per-kg value plus method-compatibility warnings (pure, testable)."""
    warnings, per_kg = [], None
    v = x.get("pcf_value")
    unit = x.get("pcf_unit") or ""
    if v is not None:
        num = _co2_mass_kg(unit)
        den = _per_mass_kg(unit) or _per_mass_kg(x.get("declared_unit") or "")
        mass = x.get("declared_unit_mass_kg")
        if num is None:
            warnings.append(f"Unit '{unit}' not recognised – check the value per kg yourself")
        elif den:
            per_kg = v * num / den
        elif mass:
            per_kg = v * num / mass
            warnings.append(f"Declared unit is '{x.get('declared_unit')}' – converted using {mass:g} kg per declared unit")
        else:
            warnings.append(f"Declared unit '{x.get('declared_unit')}' is not per kg and no mass was found – enter the value per kg yourself")
    else:
        warnings.append("No footprint value found in the document")
    b = x.get("boundary")
    if b == "unknown" or not b:
        warnings.append("System boundary not stated – confirm it is cradle-to-gate")
    elif b != "cradle-to-gate":
        warnings.append(f"Boundary is {b} – for a purchased component you need the cradle-to-gate value")
    if x.get("gwp_source") != "AR6":
        warnings.append(f"GWP basis is {x.get('gwp_source') or 'unknown'} – this footprint uses IPCC AR6")
    if x.get("reference_year") and our_year - int(x["reference_year"]) > 3:
        warnings.append(f"Data is from {x['reference_year']} – more than 3 years older than the reference year {our_year}")
    if x.get("third_party_verified") is False:
        warnings.append("Not third-party verified")
    return {"value_per_kg": per_kg, "warnings": warnings}


async def extract_pcf(pdf: bytes, our_year: int) -> dict:
    if not client.enabled():
        raise AIUnavailable("Reading supplier documents needs AI – set ANTHROPIC_API_KEY in backend/.env")
    system = ("You extract product carbon footprint data from supplier documents (PCF reports, EPDs, PACT exports, LCA "
              "summaries). Report only what the document states; use null or 'unknown' when it is not stated – never "
              "estimate. pcf_value is the total GWP (climate change, GWP100) for the cradle-to-gate stages (A1–A3 in an EPD) "
              "when available, otherwise the headline total; copy its unit exactly into pcf_unit. Add 2–5 evidence quotes "
              "(under 25 words each) with page numbers for the value, unit, boundary and standard. Set found=false if the "
              "document has no carbon footprint at all.")
    content = [{"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": base64.b64encode(pdf).decode()}},
               {"type": "text", "text": "Extract the carbon footprint data from this document."}]
    x = await client.call_json(system, content, PCF_SCHEMA, effort="medium", max_tokens=8000)
    return {"source": "ai", "extracted": x, **check_extraction(x, our_year)}
