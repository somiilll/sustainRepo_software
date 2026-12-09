"""Reporting scope: which GRI disclosures SustainRepo should ask for after an assessment is approved."""
from __future__ import annotations

from ..reference import gri_catalog as gri

# Indicative mapping of BRSR Core attributes to GRI disclosures (flagged in the UI as indicative).
BRSR_CORE_PRESET = [
    "305-1: 2016", "305-2: 2016", "305-3: 2016", "305-4: 2016",
    "302-1: 2016", "302-3: 2016", "303-3: 2018", "303-4: 2018", "303-5: 2018",
    "306-3: 2020", "306-4: 2020", "306-5: 2020",
    "401-1: 2016", "403-9: 2018", "403-10: 2018", "405-1: 2016", "413-1: 2016", "204-1: 2016", "205-3: 2016",
]


def mandatory_ids(always_on: list[str] | None = None, brsr_core: bool = False) -> list[tuple[str, str]]:
    """(disclosure id, why) pairs that are asked regardless of materiality."""
    out = [(d["id"], "GRI 2 General disclosures") for d in gri.GENERAL["GRI 2"]["disclosures"]]
    out += [("3-1: 2021", "GRI 3 requires the process to be reported"), ("3-2: 2021", "GRI 3 requires the list of material topics")]
    if brsr_core:
        out += [(i, "BRSR Core (indicative mapping)") for i in BRSR_CORE_PRESET]
    out += [(i, "Always-on in organisation settings") for i in (always_on or [])]
    return out


def _title_index() -> dict[str, tuple[str, str]]:
    idx: dict[str, tuple[str, str]] = {}
    for g in gri.GENERAL.values():
        for d in g["disclosures"]:
            idx[d["id"]] = (d["title"], "GRI " + d["no"].split("-")[0])
    for fam in gri.FAMILIES.values():
        for v in fam["versions"]:
            for d in v["disclosures"]:
                idx[d["id"]] = (d["title"], v["standard"])
    return idx


def build_scope(material_topics: list[dict], fy: str, always_on: list[str] | None = None, brsr_core: bool = False,
                overrides: list[dict] | None = None) -> dict:
    """material_topics: [{id, family, name}] (custom topics have family=None and carry `disclosures`).

    Returns {fy, items[], match_ids[], counts}. Each item:
      {id, title, standard, topic, reason: material|mandatory|override, why, legacy}
    `legacy` marks disclosures of a superseded standard that stay in scope because the replacement's disclosure list
    is not loaded yet (so no KPI silently disappears).
    """
    end = gri.fy_end(fy)  # reports are published after year end, so the standards in force at FY end apply
    titles = _title_index()
    items: dict[str, dict] = {}

    def put(did: str, topic: str | None, reason: str, why: str, legacy: bool = False):
        if did in items and items[did]["reason"] == "material":
            return
        t, std = titles.get(did, (did, "Custom"))
        if did.startswith("MA-") and topic:
            t, std = topic, "Custom topic"
        items[did] = {"id": did, "title": t, "standard": std, "topic": topic, "reason": reason, "why": why, "legacy": legacy}

    for did, why in mandatory_ids(always_on, brsr_core):
        put(did, None, "mandatory", why)
    for t in material_topics:
        fams = [f for f in (gri.remap(t["families"], fy) if t.get("families") else [t["family"]] if t.get("family") else []) if f in gri.FAMILIES]
        for fam in fams:
            std = gri.standard_for(fam, end)
            superseded = std is not gri.FAMILIES[fam]["versions"][0]
            for d in std["disclosures"]:
                put(d["id"], t["name"], "material", f"Material topic: {t['name']}" + (f" ({std['standard']} in force for {fy})" if superseded else ""))
            if superseded:
                keep = set(gri.RETAINED.get(fam, []))
                for d in gri.legacy_disclosures(fam):
                    if d["no"] in keep:  # still valid under the old standard (e.g. 305-6, 305-7)
                        put(d["id"], t["name"], "material", f"Material topic: {t['name']}")
                    else:  # keep the old ids so a KPI master still on the previous standard keeps matching
                        put(d["id"], t["name"], "material", f"Material topic: {t['name']}", True)
        if fams:
            # GRI 3-3 (management approach) is asked once per material topic
            items[f"3-3: 2021 | {t['name']}"] = {"id": "3-3: 2021", "title": f"Management of material topic: {t['name']}", "standard": "GRI 3",
                                                 "topic": t["name"], "reason": "material", "why": "GRI 3-3 per material topic", "legacy": False}
        else:
            for did in t.get("disclosures") or []:
                put(did, t["name"], "material", f"Material custom topic: {t['name']}")
            items[f"3-3: 2021 | {t['name']}"] = {"id": "3-3: 2021", "title": f"Management of material topic: {t['name']}", "standard": "GRI 3",
                                                 "topic": t["name"], "reason": "material", "why": "GRI 3-3 per material topic", "legacy": False}
    for o in overrides or []:
        did = o["disclosure"]
        if o["action"] == "include":
            put(did, None, "override", f"Added by admin: {o['reason']}")
        elif o["action"] == "exclude" and did in items and items[did]["reason"] != "mandatory":
            del items[did]
    flat = sorted(items.values(), key=lambda i: (i["reason"] != "mandatory", i["id"], i["topic"] or ""))
    counts = {r: sum(1 for i in flat if i["reason"] == r) for r in ("material", "mandatory", "override")}
    return {"fy": fy, "items": flat, "match_ids": sorted({i["id"] for i in flat}), "counts": counts}
