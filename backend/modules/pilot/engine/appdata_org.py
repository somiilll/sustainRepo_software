"""Organisation profile, facilities, base year, sinks, SBTi targets and reporting progress (BRSR and GRI completion) for Repo-Pilot.

Same rules as the other readers: facts are written by code, the progress percentages come from the app's own progress services, and the AI only quotes them.
"""
from __future__ import annotations

import importlib
from collections import defaultdict

from .appdata_more import MAX_FACTS, _fact, _hit
from .appdata_ops import _day, _n, topic_terms
from .scoped import OrgDB

PROFILE_FIELDS = ["name", "corporate_address", "city", "state", "country", "pincode", "general_description", "mission", "vision", "process_description", "reporting_frequency",
                  "org_boundaries_approach", "org_boundaries_equity_percentage", "base_year", "person_responsible", "report_purpose", "ghg_reduction_initiatives",
                  "control_financial", "control_operational", "organization_size", "other_information"]      # plan, payment, notes and lead fields are never read


def _line(label: str, value) -> str:
    return f"{label}: {value}" if value not in (None, "", [], {}) else ""


async def organization_facts(org_id: str) -> list[dict]:
    o = await OrgDB(org_id).find_one("organizations", None, {k: 1 for k in PROFILE_FIELDS})
    if not o:
        return []
    place = ", ".join(str(o[k]) for k in ("corporate_address", "city", "state", "country", "pincode") if o.get(k))
    groups = [
        ("Organisation profile", [_line("name", o.get("name")), _line("address", place), _line("size", o.get("organization_size")), _line("description", o.get("general_description")),
                                  _line("process description", o.get("process_description")), _line("person responsible", o.get("person_responsible"))]),
        ("Mission and vision", [_line("mission", o.get("mission")), _line("vision", o.get("vision"))]),
        ("Reporting set-up", [_line("reporting frequency", o.get("reporting_frequency")), _line("organisational boundary approach", str(o.get("org_boundaries_approach") or "").replace("_", " ")),
                              _line("equity share reported (%)", o.get("org_boundaries_equity_percentage")), _line("financial control", o.get("control_financial")),
                              _line("operational control", o.get("control_operational")), _line("base year", o.get("base_year")), _line("purpose of the report", o.get("report_purpose")),
                              _line("GHG reduction initiatives", o.get("ghg_reduction_initiatives")), _line("other information", o.get("other_information"))]),
    ]
    return [_fact(f"r:org:{title}", "SustainRepo organisation", f"{title} in SustainRepo: " + "; ".join(x for x in parts if x) + ".", "/organization", [org_id], {"fy": None, "section": "organization"})
            for title, parts in groups if any(parts)]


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
        parts = [_line("address", ", ".join(str(f[k]) for k in ("address", "city", "state", "country", "pincode") if f.get(k))), _line("sector", f.get("sector")), _line("sub-sector", f.get("sub_sector")),
                 _line("products and services", f.get("products_services")), _line("machinery and equipment", f.get("machinery_equipment")), _line("process", str(f.get("process_description") or "").replace("\n", " ")[:400]),
                 _line("responsible person", f.get("responsible_person")), _line("monitoring frequency", f.get("monitoring_frequency")), _line("reporting frequency", f.get("reporting_frequency")),
                 _line("equity share (%)", f.get("equity_share_percentage")), _line("active", f.get("is_active"))]
        facts.append(_fact(f"r:facility:{f['id']}", "SustainRepo facilities", f"Facility {f.get('name')}: " + "; ".join(p for p in parts if p) + ".", "/facilities", [f["id"]], {"fy": None, "section": "facilities"}))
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
        facts.append(_fact(f"r:baseyear:{b['id']}", "SustainRepo base year", text, "/base-year", [b["id"]], {"fy": None, "section": "base_year"}))
        if history:
            evs = sorted([e async for e in db.find("base_year_history_events", {"base_year_record_id": b["id"]})], key=lambda e: str(e.get("occurred_at")))
            if evs:
                facts.append(_fact(f"r:baseyear:history:{b['id']}", "SustainRepo base year history", "Base year history: " + "; ".join(
                    f"version {e.get('version')} {e.get('event_type')} on {_day(e.get('occurred_at'))} by {(e.get('actor') or {}).get('name') or 'a user'}" + (f" ({e['reason']})" if e.get("reason") else "") for e in evs) + ".",
                    "/base-year", [b["id"]], {"fy": None, "section": "base_year"}))
    return facts


async def sink_facts(org_id: str, terms: list[str]) -> list[dict]:
    db, facts = OrgDB(org_id), []
    names = {f["id"]: f.get("name") for f in [x async for x in db.find("facilities", None, {"id": 1, "name": 1})]}
    async for s in db.find("sinks").sort("reporting_period", 1):
        files = [f.get("name") for f in s.get("evidence_files") or [] if isinstance(f, dict)]
        facts.append(_fact(f"r:sink:{s['id']}", "SustainRepo sinks", f"Sink (emissions removed or reduced), {names.get(s.get('facility_id'), 'a facility')}, {s.get('reporting_period')} ({s.get('frequency_type')}): "
                           f"{_n(float(s.get('total_emissions_reduced') or 0))} tCO2e reduced" + (f"; {s['description']}" if s.get("description") else "") + (f"; evidence: {', '.join(files)}" if files else "") + ".",
                           "/sinks", [s["id"]], {"fy": None, "section": "sinks"}))
    return facts[:MAX_FACTS]


async def sbti_facts(org_id: str) -> list[dict]:
    facts = []
    async for t in OrgDB(org_id).find("sbti_targets").sort("created_at", 1):
        text = (f"SBTi target '{t.get('target_name')}' ({str(t.get('term_type')).replace('_', ' ')}): {t.get('kpi_name')}, base year {t.get('base_year')} ({_n(t.get('base_year_value'))} {t.get('unit')}), "
                f"target year {t.get('target_year')}, {t.get('target_type')} {t.get('goal_type')} target of {_n(t.get('target_value'))} {t.get('unit')}"
                + (f", reduction {_n(t['reduction_percentage'])}%" if t.get("reduction_percentage") is not None else "") + f"; tracking {t.get('tracking_mode')}; status {t.get('status')}; created {_day(t.get('created_at'))}.")
        facts.append(_fact(f"r:sbti:{t['id']}", "SustainRepo SBTi targets", text, "/sbti", [t["id"]], {"fy": None, "section": "sbti"}))
    return facts or [_fact("r:sbti:none", "SustainRepo SBTi targets", "No SBTi target is set up in SustainRepo.", "/sbti", [], {"fy": None, "section": "sbti"})]


async def progress_facts(org_id: str, fy: str | None) -> list[dict]:
    """Completion of the BRSR and GRI questionnaires, from the same progress services as the reporting pages."""
    years = {(r["framework"].upper(), r["reporting_year"]) async for r in OrgDB(org_id).find("organization_esg_responses", None, {"framework": 1, "reporting_year": 1}) if r.get("reporting_year")}
    user = {"organization_id": org_id, "id": "repo-pilot", "role": "admin"}
    facts = []
    for framework, year in sorted(years):
        if fy and year != fy:
            continue
        try:
            if framework == "BRSR":
                data = await importlib.import_module("modules.brsr_report.progress_service").brsr_progress(org_id, year)
            elif framework == "GRI":
                data = await importlib.import_module("modules.esg_questionnaire.router").get_gri_progress(reporting_period=year, material_only=True, current_user=user)
            else:
                continue
        except Exception:
            continue
        sections = data.get("sections") or {}
        total, answered = sum(s.get("total", 0) for s in sections.values()), sum(s.get("answered", 0) for s in sections.values())
        per = "; ".join(f"{name} {s.get('answered')} of {s.get('total')} ({s.get('percent')}%)" for name, s in sections.items())
        counts: dict[str, int] = defaultdict(int)
        for s in sections.values():
            for k, v in (s.get("counts") or {}).items():
                counts[k] += v
        facts.append(_fact(f"r:progress:{framework}:{year}", f"{framework} completion",
                           f"{framework} reporting completion, {year}: {answered} of {total} questions completed or approved ({round(answered / total * 100) if total else 0}% overall, worked out by code from the progress service); by section: {per}; "
                           f"by status: {', '.join(f'{k} {v}' for k, v in counts.items() if v)}.", "/esg-questionnaire", [], {"fy": year, "section": "progress"}))
    return facts
