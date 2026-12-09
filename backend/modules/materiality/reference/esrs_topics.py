"""ESRS-style topic list for double-materiality assessments that want to speak the EU standards' language (E1 ... G1).

Each ESRS topic is linked to the GRI topic standards that cover the same ground, so the KPI switching-on still runs on GRI
disclosure numbers. The links were checked against the GRI-ESRS Interoperability Index (GRI and EFRAG, v1, 22 November 2024),
read from the document itself. Where this file goes beyond the index it says so in INDEX_NOTES:
- GRI 206 (anti-competitive behaviour) and GRI 207 (tax) are NOT covered by the ESRS list of sustainability matters; the index treats
  them as entity-specific. They are kept under G1 here so that an organisation can still assess and report them.
- GRI 414 (supplier social assessment) sits under G1 (G1-2, supplier relationships) in the index; it is also kept under S2 here
  because it is the main GRI standard about workers in the value chain.
- GRI 204, 402, 407 and 410 are covered only as entity-specific disclosures under the ESRS topic shown.
The index is non-authoritative guidance, and it maps the ESRS as adopted in 2023 (Set 1). The European Commission adopted revised,
simplified ESRS on 3 July 2026 (still under Parliament and Council scrutiny when this was written); the ten topical standards E1 to G1
are assumed unchanged as a list, but that was not checked against the adopted annexes. Check before an EU filing.
"""
from __future__ import annotations

TOPICS: list[dict] = [
    {"code": "E1", "title": "Climate change", "theme": "Environment", "gri": ["305", "302", "201"],
     "description": "Greenhouse gas emissions, energy use, and how the climate transition and physical climate effects affect the organisation."},
    {"code": "E2", "title": "Pollution", "theme": "Environment", "gri": ["305", "303"],
     "description": "Pollution of air, water and soil, and substances of concern released by operations and products."},
    {"code": "E3", "title": "Water and marine resources", "theme": "Environment", "gri": ["303"],
     "description": "Water withdrawn, consumed and discharged, and effects on water-stressed areas and marine resources."},
    {"code": "E4", "title": "Biodiversity and ecosystems", "theme": "Environment", "gri": ["304"],
     "description": "Effects on habitats, species and ecosystems, and the organisation's dependence on nature."},
    {"code": "E5", "title": "Resource use and circular economy", "theme": "Environment", "gri": ["301", "306"],
     "description": "Raw materials used, how products are designed for reuse and recycling, and the waste that is generated."},
    {"code": "S1", "title": "Own workforce", "theme": "Social", "gri": ["401", "402", "403", "404", "405", "406", "202", "407", "408", "409"],
     "description": "The organisation's own employees and workers: conditions, health and safety, training, equal treatment and pay."},
    {"code": "S2", "title": "Workers in the value chain", "theme": "Social", "gri": ["414", "407", "408", "409"],
     "description": "Workers at suppliers and other business partners: labour conditions, child and forced labour, freedom of association."},
    {"code": "S3", "title": "Affected communities", "theme": "Social", "gri": ["413", "411", "203", "410", "204"],
     "description": "People living near operations or affected by them: livelihoods, land and rights, security and local development."},
    {"code": "S4", "title": "Consumers and end-users", "theme": "Social", "gri": ["416", "417", "418"],
     "description": "People who buy or use products and services: safety, honest information and privacy of their data."},
    {"code": "G1", "title": "Business conduct", "theme": "Governance", "gri": ["205", "308", "414", "415", "206", "207"],
     "description": "Ethics and anti-corruption, how suppliers are chosen and managed, lobbying, fair competition and tax."},
]
INDEX_NOTES = {"206": "Not in the ESRS list of sustainability matters: entity-specific", "207": "Not in the ESRS list of sustainability matters: entity-specific",
               "414": "G1-2 in the index; kept under S2 as well (own addition)", "204": "Entity-specific under S3", "402": "Entity-specific under S1",
               "407": "Entity-specific under S1 and S2", "410": "Entity-specific under S3"}
BY_CODE = {t["code"]: t for t in TOPICS}


def topic_doc_fields(code: str) -> dict:
    t = BY_CODE[code]
    return {"family": None, "esrs_code": code, "name": t["title"], "theme": t["theme"], "esrs": [code], "families": list(t["gri"]), "description": t["description"], "disclosures": []}


def suggest(gri_suggestions: list[dict]) -> list[dict]:
    """Rank the ESRS topics by the strongest GRI suggestion behind each (the same sector and organisation rules, grouped)."""
    by = {e["family"]: e for e in gri_suggestions}
    out = []
    for t in TOPICS:
        hits = [by[f] for f in t["gri"] if f in by]
        if not hits:
            continue
        top = max(hits, key=lambda e: e["score"])
        reasons = list(dict.fromkeys(r for h in sorted(hits, key=lambda e: -e["score"]) for r in h["reasons"] if r != "Applies to most organisations"))[:4] or ["Applies to most organisations"]
        sources = sorted({s for h in hits for s in h["sources"]})
        out.append({"family": t["code"], "score": top["score"], "level": top["level"], "reasons": reasons, "sources": sources, "title": t["title"], "theme": t["theme"],
                    "standard": f"ESRS {t['code']}", "esrs": [t["code"]], "description": t["description"], "gri": t["gri"]})
    return sorted(out, key=lambda e: (-e["score"], e["family"]))
