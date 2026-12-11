"""Questions about base year emissions: code reads the configured base year record and the SBTi base values and words the answer itself (no AI call)."""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime

from ..scoped import OrgDB
from .fmt import fmt

ASKED = re.compile(r"base[\s-]?year|baseline[\s-]?year", re.I)
AMOUNT = re.compile(r"emission|ghg|co2|footprint|total|how much|what (?:is|was|were)|value|figure", re.I)
OTHER = re.compile(r"histor|chang|justif|why|when|who |status|recalculat|version|approv|set up|configured on", re.I)
SCOPE = re.compile(r"scope\s*([123])(?:\s*(?:and|&|,|\+)\s*(?:scope\s*)?([123]))?", re.I)


async def answer(org_id: str, question: str, now: datetime) -> dict | None:
    """A finished answer row (without the stored fields) when the question asks for base year emissions, otherwise None."""
    if not ASKED.search(question) or not AMOUNT.search(question) or OTHER.search(question):
        return None
    db = OrgDB(org_id)
    asked = sorted({f"scope{n}" for m in SCOPE.finditer(question) for n in m.groups() if n})
    facs = {f["id"]: f["name"] async for f in db.find("facilities", None, {"id": 1, "name": 1})}
    recs = [b async for b in db.find("base_year_emissions")]
    interp = [f"Base year emissions, {', '.join(s.replace('scope', 'Scope ') for s in asked) or 'all scopes'}, as set up on the Base Year page"]
    notes = [f"Data as of {now.strftime('%d %b %Y, %H:%M')}."]
    meta = {"path": "base_year", "outcome": "base_year_answered"}
    base = {"interpretation": interp, "notes": notes, "summary_unverified_numbers": [], "choices": [], "note": "", "internal_data": meta}
    if not recs:
        meta["outcome"] = "base_year_none"
        return {**base, "found": False, "status": "not_found", "sources": [], "blocks": [], "summary": "No base year is configured in SustainRepo yet, so there are no base year emissions to report."}
    rows, parts, totals = [], [], defaultdict(float)
    for b in recs:
        who = facs.get(b.get("facility_id")) or "Whole organisation"
        for e in b.get("emissions_data") or []:
            scope = str(e.get("scope") or "").lower()
            if asked and scope not in asked:
                continue
            rows.append([who, b.get("base_year"), str(e.get("scope")).replace("scope", "Scope "), e.get("category") or "", e.get("subcategory") or "", fmt(float(e.get("tco2e") or 0), "tCO2e")])
            totals[scope] += float(e.get("tco2e") or 0)
        parts.append(f"{b.get('base_year')} ({str(b.get('base_year_type')).replace('_', ' ')}, {who}, status {b.get('status')}, version {b.get('version')})")
    src = [{"kind": "record", "passage_id": "dq:1", "status": "verified", "reason": "", "quote": "", "boxes": [], "support_boxes": [], "title": "SustainRepo base year",
            "evidence": f"Base year record: {'; '.join(parts)}.", "link": "/ghg/base-year", "filters": {"fy": None}, "record_count": len(recs), "evidence_count": 0, "evidence_files": []}]
    scopes_present = {str(e.get("scope") or "").lower() for b in recs for e in b.get("emissions_data") or []}
    if not rows:
        missing = ", ".join(s.replace("scope", "Scope ") for s in asked)
        covered = ", ".join(sorted(s.replace("scope", "Scope ") for s in scopes_present)) or "no scopes"
        meta["outcome"] = "base_year_scope_missing"
        return {**base, "found": False, "status": "not_found", "sources": src, "blocks": [], "summary": f"The base year record has no {missing} emissions. It covers {covered}."}
    by_scope = "; ".join(f"{s.replace('scope', 'Scope ')} {fmt(v, 'tCO2e')}" for s, v in sorted(totals.items()) if s.startswith("scope"))
    years = ", ".join(dict.fromkeys(str(b.get("base_year")) for b in recs))
    text = f"Base year emissions ({years}): {by_scope or fmt(sum(totals.values()), 'tCO2e')}. These are the figures entered on the Base Year page, not calculated from your current emission records."
    sinks = totals.get("sinks")
    if sinks and not asked:
        text += f" Sinks are listed separately at {fmt(sinks, 'tCO2e')}."
    for n in asked or ["scope1", "scope2"]:
        key = f"ghg_{n}_total"
        async for t in db.find("sbti_targets", {"kpi_id": key}):
            v = t.get("base_year_value")
            if isinstance(v, (int, float)) and abs(v - totals.get(n, 0)) > 0.5:
                notes.append(f"The SBTi target '{t.get('target_name')}' ({n.replace('scope', 'Scope ')}) stores its own base year value of {fmt(float(v), t.get('unit') or 'tCO2e')} ({t.get('base_year')}). It is a separate stored figure and differs from the Base Year page.")
    block = {"type": "table", "title": "Base year emissions", "text": "", "columns": ["Level", "Base year", "Scope", "Category", "Source", "Emissions"], "rows": rows, "sources": [1], "unverified_numbers": []}
    return {**base, "found": True, "status": "verified", "sources": src, "blocks": [block], "summary": text}
