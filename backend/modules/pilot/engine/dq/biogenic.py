"""Questions about biogenic emissions: code checks the biogenic option and the biofuel and biomass fuels on the records, and words the answer itself (no AI call)."""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime

from .. import periods as periods_mod
from ..scoped import OrgDB
from .fmt import fmt
from .run import FINAL_EMISSION, LINK

ASKED = re.compile(r"(?<![a-z])bio-?(?:genic|fuels?|mass|gas|diesels?|gasoline|petrol|ethanol|methane)(?![a-z])", re.I)
FUEL = re.compile(r"bio|municipal wastes? \(biomass", re.I)


def _why(r: dict) -> str | None:
    if r.get("biogenic_scope_selection"):
        return "biogenic option selected"
    name = r.get("fuel_type") or r.get("sub_category") or r.get("custom_fuel_name") or ""
    if FUEL.search(name) and "non-biomass" not in name.lower():
        return "biofuel or biomass fuel"
    return None


async def answer(org_id: str, question: str, today, now: datetime) -> dict | None:
    """A finished answer row (without the stored fields) when the question is about biogenic emissions, otherwise None."""
    if not ASKED.search(question):
        return None
    named, _ = periods_mod.parse(question, today)
    span = [(p["start"], p["end"]) for p in named if p.get("start") and p.get("end")]
    label = ", ".join(p["label"] for p in named)
    where = f" in {label}" if label else ""
    checked, hits, drafts, seen = 0, [], 0, set()
    async for r in OrgDB(org_id).find("emission_records", {"is_deleted": {"$ne": True}}):
        month = str(r.get("reporting_period") or "")[:7]
        if not re.match(r"\d{4}-\d{2}", month) or (span and not any(a <= month <= b for a, b in span)):
            continue
        seen.add(r.get("fuel_type") or r.get("sub_category") or r.get("category"))
        if r.get("approval_status") not in FINAL_EMISSION:
            drafts += 1 if _why(r) else 0
            continue
        checked += 1
        if _why(r) and isinstance(r.get("total_emissions"), (int, float)):
            hits.append((r, _why(r)))
    interp = [f"Biogenic emissions{where or ' in all periods'}, approved records only"]
    notes = [f"Data as of {now.strftime('%d %b %Y, %H:%M')}."]
    if drafts:
        notes.append(f"{drafts} biogenic records are not approved yet and are not counted.")
    base = {"interpretation": interp, "notes": notes, "summary_unverified_numbers": [], "choices": [], "note": ""}
    meta = {"path": "biogenic", "outcome": "biogenic_found" if hits else "biogenic_none", "checked": checked, "matched": len(hits)}
    ids = [r["id"] for r, _ in hits]
    src = [{"kind": "record", "passage_id": "dq:1", "status": "verified", "reason": "", "quote": "", "boxes": [], "support_boxes": [], "title": "SustainRepo emission records",
            "evidence": f"{checked} approved emission records checked for the biogenic option and for biofuel or biomass fuels; {len(hits)} matched.", "link": LINK["ghg"],
            "filters": {"fy": None}, "record_count": len(ids), "evidence_count": 0, "evidence_files": []}]
    if not hits:
        fuels = ", ".join(sorted(x for x in seen if x)) or "none"
        text = (f"No biogenic emissions are recorded{where}. None of the {checked} approved emission records{where} uses the biogenic option or a biofuel or biomass fuel. "
                f"Sources recorded: {fuels}.")
        return {**base, "found": False, "status": "not_found", "summary": text, "blocks": [], "sources": src, "internal_data": meta}
    by: dict = defaultdict(lambda: [0, 0.0, set()])
    for r, why in hits:
        g = by[(r.get("fuel_type") or r.get("sub_category") or r.get("category"), why)]
        g[0] += 1
        g[1] += float(r["total_emissions"])
        g[2].add(str(r["reporting_period"])[:7])
    total = sum(g[1] for g in by.values())
    rows = [[name, why, str(g[0]), ", ".join(sorted(g[2])), fmt(g[1], "tCO2e")] for (name, why), g in sorted(by.items())]
    text = (f"Biogenic emissions{where}: {fmt(total, 'tCO2e')} across {len(hits)} records. They are listed here on their own and are not added to any fossil-fuel figure.")
    block = {"type": "table", "title": "Biogenic emissions", "text": "", "columns": ["Source", "Why counted as biogenic", "Records", "Months", "Emissions"], "rows": rows, "sources": [1], "unverified_numbers": []}
    return {**base, "found": True, "status": "verified", "summary": text, "blocks": [block], "sources": src, "internal_data": meta, "record_ids": ids}
