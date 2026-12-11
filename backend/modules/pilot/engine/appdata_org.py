"""Organisation profile, facilities, base year, sinks, SBTi targets and reporting progress (BRSR and GRI completion) for Repo-Pilot.

Same rules as the other readers: facts are written by code, the progress percentages come from the app's own progress services, and the AI only quotes them.
"""
from __future__ import annotations

import importlib
from collections import defaultdict

from .appdata_more import MAX_FACTS, _fact, _hit
from .appdata_ops import _day, _n, topic_terms
from .fields import PRIVATE_ORG, flat
from .scoped import OrgDB

PROFILE_GROUPS = [("Mission and vision", ("mission", "vision")),
                  ("Reporting set-up", ("reporting_frequency", "reporting_year_type", "org_boundaries_approach", "org_boundaries_equity_percentage", "control_financial", "control_operational", "base_year", "report_purpose",
                                        "ghg_reduction_initiatives", "other_information", "uncertainty_assessment", "internal_performance_tracking"))]      # only decides which group a field is shown under; fields not listed still appear under "Organisation profile"
PROFILE_LABELS = {"corporate_address": "address", "org_boundaries_approach": "organisational boundary approach", "org_boundaries_equity_percentage": "equity share reported (%)", "report_purpose": "purpose of the report",
                  "control_financial": "financial control", "control_operational": "operational control", "reporting_year_type": "reporting year type"}


async def organization_facts(org_id: str) -> list[dict]:
    """Every readable field of the organisation record, except system fields and payment, plan, contact and internal-note fields."""
    o = await OrgDB(org_id).find_one("organizations")
    if not o:
        return []
    grouped = {k for _, keys in PROFILE_GROUPS for k in keys}
    groups = [(title, flat(o, PRIVATE_ORG, set(o) - set(keys), PROFILE_LABELS, 1500)) for title, keys in PROFILE_GROUPS]
    groups.insert(0, ("Organisation profile", flat(o, PRIVATE_ORG, grouped, PROFILE_LABELS, 1500)))
    return [_fact(f"r:org:{title}", "SustainRepo organisation", f"{title} in SustainRepo: " + "; ".join(parts) + ".", "/organization", [org_id], {"fy": None, "section": "organization"})
            for title, parts in groups if parts]


async def facility_facts(org_id: str, terms: list[str]) -> list[dict]:
    topic = topic_terms(terms)
    rows = [f async for f in OrgDB(org_id).find("facilities").sort("name", 1)]
    active = [f for f in rows if str(f.get("is_active", True)).lower() != "false"]
    facts = [_fact("r:facilities:count", "SustainRepo facilities",
                   f"SustainRepo has {len(rows)} facilities ({len(active)} active): {', '.join(f.get('name') or '' for f in rows)}. The count was made by code from the facility list.", "/facilities",
                   [f["id"] for f in rows], {"fy": None, "section": "facilities"})] if rows else []
    for f in rows:
        if topic and not _hit(f"{f.get('name')} {f.get('city')} {f.get('state')} {f.get('sector')}", topic):
            continue
        facts.append(_fact(f"r:facility:{f['id']}", "SustainRepo facilities", f"Facility {f.get('name')}: " + "; ".join(flat(f, None, {"name"}, {"is_active": "active"}, 400)) + ".", "/facilities", [f["id"]], {"fy": None, "section": "facilities"}))
    return facts[:MAX_FACTS]


async def base_year_facts(org_id: str, history: bool) -> list[dict]:
    """The configured base year, its emissions by scope (added up by code) and what changed in it."""
    facts, db = [], OrgDB(org_id)
    async for b in db.find("base_year_emissions"):
        totals: dict[str, float] = defaultdict(float)
        for e in b.get("emissions_data") or []:
            totals[str(e.get("scope"))] += float(e.get("tco2e") or 0)
        by_scope = "; ".join(f"{s.replace('scope', 'Scope ')} {_n(v)} tCO2e" for s, v in sorted(totals.items()))
        lines = [f"{e.get('scope', '').replace('scope', 'Scope ')}, {e.get('category')}{' / ' + e['subcategory'] if e.get('subcategory') else ''}: {_n(e.get('tco2e'))} tCO2e" for e in b.get("emissions_data") or []]
        text = (f"Base year {b.get('base_year')} ({str(b.get('base_year_type')).replace('_', ' ')}, {b.get('scope_group')}), status {b.get('status')}, version {b.get('version')}: "
                f"emissions by scope: {by_scope}; total {_n(sum(totals.values()))} tCO2e (added up by code); entries: {'; '.join(lines)}"
                + (f"; justification: {b['justification']}" if b.get("justification") else "") + f"; last updated {_day(b.get('updated_at'))} by {b.get('updated_by_name') or 'a user'}.")
        facts.append(_fact(f"r:baseyear:{b['id']}", "SustainRepo base year", text, "/ghg/base-year", [b["id"]], {"fy": None, "section": "base_year"}))
        if history:
            evs = sorted([e async for e in db.find("base_year_history_events", {"base_year_record_id": b["id"]})], key=lambda e: str(e.get("occurred_at")))
            if evs:
                facts.append(_fact(f"r:baseyear:history:{b['id']}", "SustainRepo base year history", "Base year history: " + "; ".join(
                    f"version {e.get('version')} {e.get('event_type')} on {_day(e.get('occurred_at'))} by {(e.get('actor') or {}).get('name') or 'a user'}" + (f" ({e['reason']})" if e.get("reason") else "") for e in evs) + ".",
                    "/ghg/base-year", [b["id"]], {"fy": None, "section": "base_year"}))
    return facts


async def sink_facts(org_id: str, terms: list[str]) -> list[dict]:
    db, facts = OrgDB(org_id), []
    names = {f["id"]: f.get("name") for f in [x async for x in db.find("facilities", None, {"id": 1, "name": 1})]}
    async for s in db.find("sinks").sort("reporting_period", 1):
        files = [f.get("name") for f in s.get("evidence_files") or [] if isinstance(f, dict)]
        parts = flat(s, None, {"evidence_files", "monthly_data"}, {"total_emissions_reduced": "emissions reduced (tCO2e)"}, 400)
        facts.append(_fact(f"r:sink:{s['id']}", "SustainRepo sinks", f"Sink (emissions removed or reduced), {names.get(s.get('facility_id'), 'a facility')}: " + "; ".join(parts)
                           + (f"; evidence: {', '.join(files)}" if files else "") + ".", "/sinks", [s["id"]], {"fy": None, "section": "sinks"}))
    return facts[:MAX_FACTS]


async def sbti_facts(org_id: str) -> list[dict]:
    facts = []
    async for t in OrgDB(org_id).find("sbti_targets").sort("created_at", 1):
        facts.append(_fact(f"r:sbti:{t['id']}", "SustainRepo SBTi targets", f"SBTi target '{t.get('target_name')}': " + "; ".join(flat(t, None, {"target_name"}, {"growth_rate": "growth rate (%)", "reduction_percentage": "reduction (%)"}, 400)) + ".",
                           "/targets/sbti", [t["id"]], {"fy": None, "section": "sbti"}))
    return facts or [_fact("r:sbti:none", "SustainRepo SBTi targets", "No SBTi target is set up in SustainRepo.", "/targets/sbti", [], {"fy": None, "section": "sbti"})]


async def progress_facts(org_id: str, fy: str | None) -> list[dict]:
    """Completion of the BRSR and GRI questionnaires, from the Workflow tracker's own service, so the figures match the Workflow page."""
    tracker = importlib.import_module("modules.esg_tracking.service").tracking_service
    domain = importlib.import_module("modules.esg_tracking.models").TrackingDomain.ALL
    years = {(r["framework"].upper(), r["reporting_year"]) async for r in OrgDB(org_id).find("organization_esg_responses", None, {"framework": 1, "reporting_year": 1}) if r.get("reporting_year")}
    facts = []
    for framework, year in sorted(years):
        if fy and year != fy:
            continue
        try:
            summary = next((s for s in await tracker.get_frameworks_summary(org_id, domain, year) if s.framework_id.lower() == framework.lower()), None)
            sections = await tracker.get_framework_sections(org_id, domain, framework, year)
        except Exception:
            continue
        if not summary:
            continue
        per = "; ".join(f"{s.section_name} {s.completed_disclosures} of {s.total_disclosures} ({s.completion_percentage:g}%)" for s in sections)
        facts.append(_fact(f"r:progress:{framework}:{year}", f"{framework} completion",
                           f"{framework} reporting completion in the Workflow tracker, {year}: {summary.completed_disclosures} of {summary.total_disclosures} disclosures complete ({summary.completion_percentage:g}%); "
                           f"{summary.pending_disclosures} pending, {summary.assigned_disclosures} assigned, {summary.unassigned_disclosures} unassigned, {summary.overdue_count} overdue; by section: {per}.",
                           "/workflow/tracker", [], {"fy": year, "section": "progress"}))
    return facts
