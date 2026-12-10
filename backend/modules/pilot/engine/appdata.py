"""Facts from SustainRepo's own data, computed by code so the AI never adds anything up.

Each fact is a passage of kind "record": one sentence with a total, plus the ids of the
records behind it. The AI may quote the sentence; it may not calculate.
"""
from __future__ import annotations

import difflib
import re
from collections import defaultdict
from datetime import date

from . import periods


def fmt(value: float) -> str:
    return f"{value:,.2f}"


def ghg_facts(records: list[dict]) -> list[dict]:
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in records:
        fy, scope, fac, cat = r["fy"], r["scope"], r["facility"], r["category"]
        for key in ((fy, "all scopes", "all facilities", ""), (fy, scope, "all facilities", ""),
                    (fy, "all scopes", fac, ""), (fy, scope, fac, ""), (fy, scope, "all facilities", cat)):
            groups[key].append(r)
    facts = []
    for (fy, scope, fac, cat), rows in sorted(groups.items()):
        total = fmt(sum(r["tco2e"] for r in rows))
        what = f"{scope}{', ' + cat if cat else ''}"
        facts.append({
            "kind": "record", "id": "r:ghg:" + "|".join((fy, scope, fac, cat)),
            "title": "SustainRepo GHG logs",
            "text": f"GHG emissions in SustainRepo, {fy}, {what}, {fac}: {total} tCO2e (sum of {len(rows)} records).",
            "value": total, "unit": "tCO2e",
            "filters": {"fy": fy, "scope": scope, "facility": fac, "category": cat},
            "record_ids": [r["id"] for r in rows],
            "link": "/environment/ghg/logs",
            "evidence_count": sum(1 for r in rows if r.get("evidence_url")),
            "evidence": [{"record_id": r["id"], "url": r["evidence_url"]} for r in rows if r.get("evidence_url")][:25],
        })
    return facts


DOMAINS = {
    "ghg": {"label": "GHG emissions", "words": ["ghg", "emission", "carbon", "co2", "tco2", "scope 1", "scope 2", "scope 3", "scope1", "scope2", "scope3", "footprint", "greenhouse"]},
    "water": {"label": "Water", "words": ["water", "withdrawal", "kilolitre", "kl "]},
    "waste": {"label": "Waste", "words": ["waste", "recycl", "recovered", "landfill", "hazardous"]},
    "safety": {"label": "Safety", "words": ["ltifr", "injur", "safety", "accident", "lost time"]},
    "social": {"label": "Social", "words": ["employee", "worker", "workforce", "female", "women", "gender", "diversity", "headcount", "training hours", "wage", "salary", "human rights", "grievance", "community", "attrition", "new hires"]},
    "governance": {"label": "Governance", "words": ["board", "director", "governance", "ethic", "corruption", "bribery", "whistle", "procurement", "payable", "tax", "polic"]},
    "responses": {"label": "BRSR and GRI responses", "words": ["brsr", "gri ", "gri-", "disclosure", "principle", "questionnaire", "our response", "we reported", "reported in"]},
    "targets": {"label": "Targets", "words": ["target", "baseline", "net zero", "net-zero", "sbti", "reduction goal"]},
    "approvals": {"label": "Approvals", "words": ["approv", "reject", "pending", "awaiting", "sign off", "sign-off"]},
    "assignments": {"label": "Assignments", "words": ["assign", "responsible for", "due date", "reminder", "who is filling", "who fills"]},
    "evidence": {"label": "Evidence", "words": ["evidence", "attachment", "attached", "uploaded file", "supporting file", "proof"]},
    "calculation": {"label": "Calculation", "words": ["emission factor", "gwp", "global warming", "calorific", "density", "methodology", "formula", "calculated", "calculation", "ncv", "gcv"]},
    "environment": {"label": "Environment entries", "words": ["heating", "renewable heating", "discharge", "recycled water", "disposed", "diverted from disposal"]},
    "organization": {"label": "Organisation", "words": ["organisation details", "organization details", "org details", "mission", "vision", "company profile", "boundary approach", "corporate address"]},
    "facilities": {"label": "Facilities", "words": ["facility", "facilities", "how many sites", "our plants"]},
    "base_year": {"label": "Base year", "words": ["base year", "baseline year"]},
    "sinks": {"label": "Sinks", "words": ["sink", "sequestration", "removals"]},
    "sbti": {"label": "SBTi", "words": ["sbti", "science based", "science-based"]},
    "reporting_progress": {"label": "Reporting progress", "words": ["completion", "% complete", "percent complete", "unanswered", "pending questions"]},
    "energy": {"label": "Energy", "words": ["energy", "electricity", "power", "renewable", "solar", "wind", "fuel", "kwh", "mwh", "gigajoule"]},
}
EVIDENCE_WORDS = ("evidence", "proof", "prove", "bill", "invoice", "supporting", "support document", "audit trail", "source file", "receipt", "backup", "verify")
_FY = re.compile(r"(?:fy|financial year)?\s*(20\d{2})\s*[-–/]\s*(\d{2,4})", re.I)
_KPI_BY_DOMAIN = {"water": [("water_withdrawal", "Water withdrawal"), ("water_consumption", "Water consumption")],
                  "waste": [("waste_generated", "Waste generated"), ("waste_recovered", "Waste recovered")],
                  "safety": [("ltifr", "LTIFR (lost time injury frequency rate), employees")]}


def current_fy() -> str:
    return periods.fy_label(periods.current_fy_start(date.today()))


def _near(q: str, words: list[str]) -> bool:
    """A word in the question that is a close misspelling of one of the data set's words (emisions, electrcity)."""
    single = [w for w in words if " " not in w and len(w) >= 5]
    known = {w for d in DOMAINS.values() for w in d["words"]}
    return any(difflib.get_close_matches(t, single, n=1, cutoff=0.84) for t in re.findall(r"[a-z]{5,}", q) if t not in known)


def route(question: str) -> dict:
    """Which of SustainRepo's own data sets a question is about, for which year, and whether it asks for evidence. Words only, no AI."""
    q = question.lower() + " "
    m = _FY.search(q)
    fy = f"FY {m.group(1)}-{int(m.group(1)) + 1}" if m else None
    return {"domains": [k for k, d in DOMAINS.items() if any(w in q for w in d["words"]) or _near(q, d["words"])], "fy": fy,
            "wants_evidence": any(w in q for w in EVIDENCE_WORDS),
            "only_app": bool(re.search(r"sustainrepo|\bour (own )?(data|logs|records|figures)\b|\bfrom the (app|platform|system)\b|\bin the (app|platform|system)\b", q))}


async def kpi_facts(adapter, org_id: str, domains: list[str], fy: str, token: str | None) -> list[dict]:
    """Water, waste and safety totals for one year, from the same services as the dashboards."""
    facts = []
    if "energy" in domains:
        for e in await adapter.own_energy(org_id, fy):
            facts.append({"kind": "record", "id": f"r:kpi:{fy}:{e['key']}", "title": "SustainRepo data", "text": f"{e['label']} in SustainRepo, {fy}: {e['text']} {e['unit']}.",
                          "value": e["text"], "unit": e["unit"], "filters": {"fy": fy, "kpi": e["key"]}, "record_ids": [], "link": "/environment/energy",
                          "evidence_count": 0, "evidence": []})
    wanted = [(k, label) for d in domains for k, label in _KPI_BY_DOMAIN.get(d, [])]
    if not wanted:
        return facts
    kpis = await adapter.own_kpis(org_id, fy, token)
    for k, label in wanted:
        v = kpis.get(k)
        if v:
            facts.append({"kind": "record", "id": f"r:kpi:{fy}:{k}", "title": "SustainRepo data", "text": f"{label} in SustainRepo, {fy}: {v['text']} {v['canonical_unit']}.".replace("  ", " "),
                          "value": v["text"], "unit": v["canonical_unit"], "filters": {"fy": fy, "kpi": k}, "record_ids": [], "link": "/dashboard",
                          "evidence_count": 0, "evidence": []})
    return facts
