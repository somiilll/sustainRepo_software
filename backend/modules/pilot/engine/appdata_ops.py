"""SustainRepo's working data for Repo-Pilot: targets, approvals, assignments, evidence, and how figures were calculated (emission factors, density, calorific value, GWP, formulas).

Same rules as appdata_more.py: facts are written by code from the records, and the AI only quotes them.
"""
from __future__ import annotations

import re
from collections import defaultdict

from .fields import fuel_properties as _fuel_props
from .scoped import OrgDB
from .appdata_more import MAX_FACTS, _fact, _hit, _label, fy_of, period_label

ASK_WORDS = {"approval", "approvals", "approved", "approve", "approver", "approvers", "status", "pending", "rejected", "reject", "who", "when", "assigned", "assignment", "assignments",
             "assignee", "target", "targets", "evidence", "uploaded", "attached", "submitted", "history", "emission", "factor", "factors", "gwp", "density", "calorific", "value", "values",
             "facility", "facilities", "sink", "sinks", "organisation", "organization", "base", "year", "sbti", "mission", "vision", "details", "many", "methodology", "formula", "calculation", "calculate", "calculated", "used", "use", "using", "scope", "current", "latest", "global", "warming", "potential"}


def topic_terms(terms: list[str]) -> list[str]:
    """The words of the question that name a subject (a fuel, a category, a KPI), without the words that name the kind of data asked for."""
    return [t for t in terms if t not in ASK_WORDS]


def _n(v) -> str:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return str(v)
    return f"{v:.6g}" if abs(v) < 0.01 or abs(v) >= 1e7 else f"{v:,.6g}"


def _day(v) -> str:
    return str(v or "")[:10]


def _name(users: dict, uid) -> str:
    return users.get(uid) or "a user"


async def target_facts(org_id: str, terms: list[str], fy: str | None, users: dict, history: bool) -> list[dict]:
    topic, facts = topic_terms(terms), []
    rows = [t async for t in OrgDB(org_id).find("esg_targets").sort("updated_at", -1)
            if not topic or _hit(f"{t.get('target_name')} {t.get('kpi_name')} {t.get('category')} {t.get('subcategory')}", topic)]
    in_year = [t for t in rows if not fy or fy in (t.get("reporting_period"), (t.get("baseline") or {}).get("period"), t.get("start_period"), t.get("end_period"))]
    note = "" if in_year or not rows else f"(No target is set for {fy}, so all targets are shown. Progress is the current progress against each target.) "
    for t in in_year or rows:
        goal = " ".join(x for x in (str(t.get("target_type") or ""), str(t.get("goal_type") or "").replace("_", " ")) if x)
        values = ", ".join(f"{_label(k)} {_n(t[k])}" for k in ("target_value", "minimum_value", "maximum_value", "percentage_amount") if t.get(k) is not None)
        base = t.get("baseline") or {}
        text = (f"Target '{t.get('target_name')}': {t.get('kpi_name')} ({t.get('category')} / {t.get('subcategory')}), for {t.get('reporting_period')}: {goal} {values} {t.get('unit') or ''}"
                + (f", {t['percentage_direction']}" if t.get("percentage_direction") else "")
                + (f"; baseline {base.get('period')} {_n(base.get('value'))} {t.get('unit') or ''}" if base.get("value") is not None else "")
                + f"; tracking {t.get('tracking_mode')}; status {t.get('status')}; version {t.get('version')}, last updated by {t.get('updated_by_name') or t.get('created_by_name')} on {_day(t.get('updated_at') or t.get('created_at'))}.")
        if history:
            vs = sorted(await OrgDB(org_id).child("esg_target_versions", "target_id", "esg_targets", t["id"]), key=lambda v: int(v.get("version") or 0))
            lines = []
            for prev, cur in zip([None, *vs[:-1]], vs):
                now, was = cur.get("snapshot") or {}, (prev or {}).get("snapshot") or {}
                diff = [f"{_label(k)} {_n(was.get(k))} to {_n(now.get(k))}" for k in ("target_value", "minimum_value", "maximum_value", "percentage_amount", "reporting_period", "status") if prev and was.get(k) != now.get(k)]
                lines.append(f"version {cur.get('version')} on {_day(cur.get('created_at'))} by {cur.get('created_by_name')}" + (f": {'; '.join(diff)}" if diff else " (first entry)" if not prev else f" (changed: {', '.join(cur.get('changed_fields') or []) or 'no value'})"))
            text += " Version history: " + "; ".join(lines) + "."
        facts.append(_fact(f"r:target:{t['id']}", "SustainRepo targets", note + text, "/targets", [t["id"]], {"fy": t.get("reporting_period"), "section": "targets"}))
    return facts[:MAX_FACTS]


async def approval_facts(org_id: str, terms: list[str], fy: str | None, users: dict) -> list[dict]:
    """Approval requests with their status, and each step taken (who, level, action, comment, date)."""
    topic, facts = topic_terms(terms), []
    steps: dict[str, list[dict]] = defaultdict(list)
    async for h in OrgDB(org_id).find("approval_history"):
        steps[h["request_id"]].append(h)
    async for r in OrgDB(org_id).find("approval_requests").sort("updated_at", -1):
        snap = r.get("entity_snapshot") or {}
        head = f"{r.get('workflow_name')} {snap.get('category')} {snap.get('subcategory')} {snap.get('sub_subcategory') or ''} {snap.get('kpi_name') or ''}"
        if topic and not _hit(head, topic):
            continue
        done = [f"{_day(h.get('timestamp'))} level {h.get('level')}: {h.get('actor_name') or 'a user'} {h.get('action')} ({h.get('previous_status')} to {h.get('new_status')})" + (f", comment: {h['comment']}" if h.get("comment") else "")
                for h in sorted(steps.get(r["id"], []), key=lambda x: str(x.get("timestamp")))]
        text = (f"Approval request '{r.get('workflow_name')}' for {snap.get('category')} / {snap.get('subcategory')}: status {r.get('status')}, level {r.get('current_level')} of {r.get('total_levels')}; "
                f"submitted by {r.get('submitted_by_name')} on {_day(r.get('submitted_at'))}"
                + (f"; resolved by {_name(users, r.get('resolved_by'))} on {_day(r.get('resolved_at'))}" + (f" ({r['resolution_comment']})" if r.get("resolution_comment") else "") if r.get("resolved_at") else "; awaiting " + (", ".join(_name(users, a) for a in r.get("current_approvers") or []) or "an approver"))
                + ("; the approver modified the submitted values" if r.get("approver_modified") else "") + (". Steps: " + "; ".join(done) if done else "") + ".")
        facts.append(_fact(f"r:approval:{r['id']}", "SustainRepo approvals", text, "/approvals", [r["id"]], {"fy": None, "section": "approvals"}))
    return facts[:MAX_FACTS]


async def assignment_facts(org_id: str, terms: list[str], fy: str | None, users: dict, history: bool) -> list[dict]:
    """Who is assigned to fill which category, for which period, how often, and the approval chain."""
    topic, facts = topic_terms(terms), []
    people: dict[str, list[str]] = defaultdict(list)
    async for a in OrgDB(org_id).find("esg_assignment_assignees", {"removed_at": None}):
        people[a["assignment_id"]].append(f"{_name(users, a.get('user_id'))} ({a.get('role')})")
    async for a in OrgDB(org_id).find("esg_assignments").sort("updated_at", -1):
        head = f"{a.get('category')} {a.get('subcategory')} {a.get('sub_subcategory') or ''} {a.get('entity_id')}"
        if (topic and not _hit(head, topic)) or (fy and a.get("reporting_period") and a["reporting_period"] != fy):
            continue
        due = a.get("due_config") or {}
        text = (f"Assignment {a.get('category')} / {a.get('subcategory')}{' / ' + a['sub_subcategory'] if a.get('sub_subcategory') else ''} ({a.get('assignment_level')} level), {a.get('reporting_period')}: "
                f"assigned to {', '.join(people.get(a['id'], [])) or 'nobody yet'}; filled {a.get('filling_frequency')} ({a.get('start_date')} to {a.get('end_date')}"
                + (f", due {due.get('type')} {due.get('time') or ''}" if due else "") + f"); status {a.get('status')}; "
                + (f"approval chain: {' then '.join(_name(users, x) for x in a.get('approval_chain') or [])}" if a.get("requires_approval") else "no approval needed") + f"; version {a.get('version')}.")
        if history:
            hist = await OrgDB(org_id).child("esg_assignment_history", "assignment_id", "esg_assignments", a["id"], ("created_at", 1), 12)
            if hist:
                text += " History: " + "; ".join(f"{_day(h.get('created_at'))} {h.get('action')} by {_name(users, h.get('changed_by_user_id'))}" + (f" ({_value_diff(h)})" if h.get("new_value") else "") for h in hist) + "."
        facts.append(_fact(f"r:assign:{a['id']}", "SustainRepo assignments", text, "/assignments", [a["id"]], {"fy": a.get("reporting_period"), "section": "assignments"}))
    return facts[:MAX_FACTS]


def _value_diff(h: dict) -> str:
    return f"{str(h.get('previous_value'))[:80]} to {str(h.get('new_value'))[:80]}" if h.get("previous_value") else str(h.get("new_value"))[:100]


async def evidence_facts(org_id: str, terms: list[str], fy: str | None, users: dict) -> list[dict]:
    """Files attached as proof: to social and governance entries, to BRSR/GRI answers and to GHG logs."""
    topic, facts = topic_terms(terms), []
    for section in ("social", "governance", "environment"):
        async for r in OrgDB(org_id).find(f"{section}_records", {"is_current": {"$ne": False}, "evidence_files.0": {"$exists": True}}):
            year, head = fy_of(r.get("reporting_period")), f"{r.get('category')} / {r.get('subcategory')}"
            files = [f for f in r["evidence_files"] if isinstance(f, dict)]
            if (topic and not _hit(head + " " + " ".join(str(f.get("filename")) for f in files), topic)) or (fy and year and year != fy):
                continue
            when = period_label(r.get("reporting_period"))
            facts.append(_fact(f"r:evid:{section}:{r['id']}", f"SustainRepo {section} evidence",
                               f"Evidence attached to {section} data {head}, {year}{', entry for ' + when if when else ''}: " + "; ".join(f"{f.get('filename')} (uploaded {_day(f.get('uploaded_at'))} by {_name(users, f.get('uploaded_by'))})" for f in files) + ".",
                               f"/{section}", [r["id"]], {"fy": year, "section": section}, [{"record_id": r["id"], "url": f.get("upload_url") or ""} for f in files]))
    rows = [e async for e in OrgDB(org_id).find("report_evidence")]
    labels = {c["question_key"]: c.get("question") or "" async for c in OrgDB(org_id).reference("esg_question_configs", {"question_key": {"$in": [e["question_key"] for e in rows]}}, {"question_key": 1, "question": 1})}
    for e in rows:
        label = labels.get(e["question_key"]) or _label(e["question_key"])
        if (topic and not _hit(f"{label} {e.get('filename')}", topic)) or (fy and e.get("reporting_period") != fy):
            continue
        facts.append(_fact(f"r:evid:report:{e['id']}", f"{str(e.get('framework')).upper()} evidence",
                           f"Evidence for the {str(e.get('framework')).upper()} answer '{label[:200]}', {e.get('reporting_period')}: {e.get('filename')} (uploaded {_day(e.get('uploaded_at'))} by {e.get('uploaded_by_name') or _name(users, e.get('uploaded_by'))}).",
                           "/esg-questionnaire", [e["question_key"]], {"fy": e.get("reporting_period")}, [{"record_id": e["id"], "url": e.get("url") or ""}]))
    async for g in OrgDB(org_id).find("emission_records", {"evidence_url": {"$nin": ["", None]}}, {"id": 1, "fuel_type": 1, "sub_category": 1, "category": 1, "reporting_period": 1, "evidence_url": 1}):
        name = g.get("fuel_type") or g.get("sub_category") or g.get("category")
        if (topic and not _hit(f"{name} {g.get('category')}", topic)) or (fy and not _fy_of_month(g.get("reporting_period"), fy)):
            continue
        facts.append(_fact(f"r:evid:ghg:{g['id']}", "SustainRepo GHG evidence", f"Evidence attached to the GHG log {name}, {g.get('reporting_period')}: {g['evidence_url']}.",
                           "/environment/ghg/logs", [g["id"]], {"fy": None}, [{"record_id": g["id"], "url": g["evidence_url"]}]))
    return facts[:MAX_FACTS]


def _fy_of_month(period: str | None, fy: str) -> bool:
    m = re.match(r"(\d{4})-(\d{2})", period or "")
    return bool(m) and f"FY {int(m[1]) - (1 if int(m[2]) < 4 else 0)}-{int(m[1]) + (0 if int(m[2]) < 4 else 1)}" == fy


def _named(expression: str, names: dict) -> str:
    return re.sub(r"[A-Za-z_][A-Za-z0-9_]*", lambda m: f"[{names[m[0]]}]" if m[0] in names else m[0], expression)


def _gwp_fact(g: dict) -> dict:
    vals = "; ".join(f"{_label(k[:-4]).upper()} {_n(v)}" for k, v in g.items() if k.endswith("_gwp") and isinstance(v, (int, float)))
    return _fact(f"r:calc:gwp:{g['id']}", "SustainRepo GWP values", f"Global warming potential (GWP) values used in SustainRepo calculations: {g.get('source_name')} {g.get('source_year')}, {g.get('time_horizon')}: {vals}.",
                 "/environment/ghg", [g["id"]], {"fy": None, "section": "calculation"})


async def calculation_facts(org_id: str, terms: list[str]) -> list[dict]:
    """How GHG figures are calculated: the formula, the fuel properties it uses (calorific value, density, emission factors) and the GWP values."""
    topic, facts = topic_terms(terms), []
    gwp = await OrgDB(org_id).reference_one("gwp_config", {"is_active": True})
    if gwp:
        facts.append(_gwp_fact(gwp))
    variables = [v async for v in OrgDB(org_id).reference("ce_variables", None, {"key": 1, "label": 1, "default_unit": 1})]
    plain = {v["key"]: v["label"] for v in variables}
    names = {v["key"]: f"{v['label']} ({v['default_unit']})" if v.get("default_unit") else v["label"] for v in variables}
    used: dict[tuple, dict] = {}
    async for r in OrgDB(org_id).find("emission_records", {"reporting_period": {"$regex": r"^\d{4}-\d{2}"}}, {"id": 1, "fuel_type": 1, "sub_category": 1, "category": 1, "scope": 1,
                                                                                                                              "fuel_database_id": 1, "formula_snapshot": 1, "calculation_methodology": 1, "dynamic_field_values": 1, "reporting_period": 1}):
        name = r.get("fuel_type") or r.get("sub_category") or r.get("category")
        if topic and not _hit(f"{name} {r.get('sub_category')} {r.get('category')}", topic):
            continue
        snap = r.get("formula_snapshot") or {}
        key = (name, r.get("fuel_database_id"), snap.get("formula_version_id"), r.get("calculation_methodology"))
        g = used.setdefault(key, {"r": r, "ids": [], "periods": set(), "overrides": set()})
        g["ids"].append(r["id"])
        g["periods"].add(r["reporting_period"])
        for k, v in (r.get("dynamic_field_values") or {}).items():
            if isinstance(v, dict) and v.get("is_override") and v.get("value") is not None:
                g["overrides"].add(f"{plain.get(k) or _label(k)} overridden to {_n(v['value'])} {v.get('unit') or ''} (justification: {v.get('justification') or 'none given'})".strip())
    for (name, fuel_id, version_id, method), g in list(used.items())[:12]:
        snap = g["r"].get("formula_snapshot") or {}
        ver = await OrgDB(org_id).reference_one("ce_formula_versions", {"id": version_id}) if version_id else None
        steps = "; ".join(f"{names.get(s['name'], _label(s['name']))} = {_named(s['expression'], names)}" for s in ((ver or {}).get("definition_snapshot") or {}).get("steps", []) if s.get("expression"))
        fuel = await OrgDB(org_id).reference_one("fuel_database", {"id": fuel_id}) if fuel_id else None
        text = (f"Calculation of {name} ({g['r'].get('category')}, {g['r'].get('scope')}) in SustainRepo: method {_label(str(method or 'not recorded'))}; formula '{snap.get('name')}' version {snap.get('version_number')}"
                + (f": {steps}" if steps else "") + ". "
                + (f"Fuel properties used ({fuel.get('region')}, source {fuel.get('source')}{', ' + str(fuel['year_applicable']) if fuel.get('year_applicable') else ''}): {_fuel_props(fuel)}. " if fuel else "")
                + (f"Overrides on some records: {'; '.join(sorted(g['overrides']))}. " if g["overrides"] else "") + f"Used in {len(g['ids'])} records.")
        facts.append(_fact(f"r:calc:{name}:{version_id}:{fuel_id}", "SustainRepo calculation", text, "/environment/ghg/logs", g["ids"][:50], {"fy": None, "section": "calculation"}))
    if topic:
        async for f in OrgDB(org_id).reference("fuel_database"):
            if _hit(f"{f.get('fuel_name')}", topic) and not any(k[1] == f["id"] for k in used):
                facts.append(_fact(f"r:calc:fuel:{f['id']}", "SustainRepo fuel library", f"{f.get('fuel_name')} in the SustainRepo fuel library ({f.get('region')}, source {f.get('source')}, for {', '.join(f.get('categories') or [f.get('category') or 'any category'])}): {_fuel_props(f)}.",
                                   "/environment/ghg", [f["id"]], {"fy": None, "section": "calculation"}))
    facts += await scope3_facts(org_id, topic)
    return facts[:MAX_FACTS]


def _pick_rate(rows: list[dict], period: str) -> tuple[float, str] | None:
    """The standard exchange rate saved for the period: the month first, then the financial year, then the calendar year."""
    y, m = int(period[:4]), int(period[5:7])
    fy = y if m >= 4 else y - 1
    for kind, ok in (("monthly rate", lambda r: r.get("period_key") == period), ("financial-year rate", lambda r: r.get("applicability_type") == "financial_year" and r.get("financial_year_start") == fy),
                     ("calendar-year rate", lambda r: r.get("applicability_type") == "calendar_year" and r.get("year_applicable") == y)):
        row = next((r for r in rows if ok(r)), None)
        if row:
            return float(row["exchange_rate"]), f"{kind} {row.get('period_key')}, source {row.get('source')}"
    return None


async def scope3_facts(org_id: str, topic: list[str]) -> list[dict]:
    """The factor behind each Scope 3 activity: the factor table row the record points to, the exchange rate for spend-based records, and one worked example from a real record."""
    db, groups, facts = OrgDB(org_id), {}, []
    async for r in db.find("emission_records", {"scope": "scope3", "is_deleted": {"$ne": True}, "reporting_period": {"$regex": r"^\d{4}-\d{2}"}}):
        name = r.get("sub_category") or r.get("scope3_activity") or r.get("category")
        if topic and not _hit(f"{name} {r.get('category')}", topic):
            continue
        groups.setdefault((r.get("scope3_ef_id"), name, r.get("category"), r.get("calculation_method_scope3")), []).append(r)
    for (ef_id, name, cat, method), rows in list(groups.items())[:10]:
        ef = await db.reference_one("scope3_ef", {"id": ef_id}) if ef_id else None
        ex = rows[0]
        dyn = ex.get("dynamic_field_values") or {}
        snap = ex.get("formula_snapshot") or {}
        text = f"Scope 3 calculation for {name} ({cat}) in SustainRepo: method {_label(str(method or 'not recorded'))}; formula '{snap.get('name')}' version {snap.get('version_number')}; used in {len(rows)} records. "
        if ef:
            text += f"Emission factor from the Scope 3 factor table: {_n(ef['emission_factor'])} {ef.get('unit')} (source {ef.get('source')}, year {ef.get('year_applicable')}, region {ef.get('region')}). "
        else:
            others = "; ".join(f"{_label(k)} {_n(v['value'])} {v.get('unit') or ''}".strip() for k, v in dyn.items() if isinstance(v, dict) and isinstance(v.get("value"), (int, float)) and not isinstance(v["value"], bool))
            text += f"No factor-table entry is linked to these records; values entered on the first record: {others or 'none'}. "
        spent = dyn.get("spent_value") or {}
        if ef and method in ("spend_basis", "spend_based") and isinstance(spent.get("value"), (int, float)):
            cur = spent.get("unit") or "INR"
            table = [d async for d in db.reference("currency_conversion", {"source_currency": cur, "conversion_method": "standard", "is_active": True, "exchange_rate": {"$ne": None}})] if cur != "USD" else []
            rates = {p: (_pick_rate(table, p) if table else (1.0, "USD needs no conversion")) for p in sorted({r["reporting_period"] for r in rows})}
            known = [f"{p}: {_n(v[0])} {cur} per USD ({v[1]})" for p, v in rates.items() if v]
            text += f"Standard exchange rates saved in Currency Conversion for these months: {'; '.join(known) or 'none found'}. "
            rate = (rates.get(ex["reporting_period"]) or (None,))[0]
            if rate and isinstance(ex.get("total_emissions"), (int, float)):
                calc = spent["value"] * ef["emission_factor"] / (1000 * rate)
                text += (f"Worked example, record of {ex['reporting_period']}: {spent['value']:,.2f} {cur} × {_n(ef['emission_factor'])} {ef.get('unit')} ÷ (1000 × {_n(rate)} {cur} per USD) = {_n(calc)} tCO2e; "
                         f"the saved result is {_n(ex['total_emissions'])} tCO2e. ")
        elif ef and isinstance(ex.get("total_emissions"), (int, float)):
            act = dyn.get("activity_value") or {}
            if isinstance(act.get("value"), (int, float)):
                text += f"Worked example, record of {ex['reporting_period']}: activity {_n(act['value'])} {act.get('unit') or ''} with the factor above gives the saved result {_n(ex['total_emissions'])} tCO2e. "
        facts.append(_fact(f"r:scope3ef:{name}:{ef_id}", "SustainRepo Scope 3 factors", text.strip(), "/environment/ghg/logs", [r["id"] for r in rows][:50], {"fy": None, "section": "calculation"}))
    return facts
