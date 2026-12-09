"""More of SustainRepo's own data for Repo-Pilot: fuel records, social and governance records, BRSR/GRI responses and their version history.

Like appdata.py, everything here is computed by code from the records; the AI only quotes the sentences it is given.
Which records are relevant comes from the words of the question matched against the organisation's own record names
(fuels, categories, field names, question text), and, when the word lists find nothing, from a small AI step that picks data sets.
"""
from __future__ import annotations

import difflib
import re
from collections import defaultdict
from datetime import date

from . import periods
from .scoped import OrgDB

DATASETS = {
    "ghg": "GHG emission records: one row per fuel or activity entered, with category, fuel type, quantity, unit, facility, month and tCO2e. Use for fuel consumed (diesel, petrol, gas, coal), activity data and emissions.",
    "energy": "Energy totals for a financial year: electricity, renewable and non-renewable energy.",
    "water": "Water withdrawal and consumption totals.",
    "waste": "Waste generated and recovered totals.",
    "safety": "Safety: LTIFR and injuries.",
    "environment": "Environment data entries as typed in: energy (electricity, fuel and heating, including renewable and non-renewable), water (withdrawal, discharge, consumption, recycled) and waste (generated, disposed, recovered), each with its quantity and unit, by month.",
    "social": "Social data entries: employees and workers (headcount by gender and type, diversity), training, wages, health and safety, community, human rights, grievances.",
    "governance": "Governance data entries: board, ethics, anti-corruption, policies, procurement, tax and financial governance metrics.",
    "responses": "Answers already written in the BRSR and GRI questionnaires (text and tables) for each financial year.",
    "targets": "ESG targets: target value, goal, baseline, reporting period, status and the version history of each target.",
    "approvals": "Approval requests and their status: who submitted, which level they are at, who approved or rejected, comments and dates.",
    "assignments": "Assignments: who is assigned to fill which category and period, how often, due dates and the approval chain, with assignment history.",
    "evidence": "Evidence files attached to data entries, BRSR/GRI answers and GHG logs: file names, who uploaded and when.",
    "calculation": "How figures are calculated: the formula (methodology), emission factors, calorific value, density, conversion factors and the GWP values used.",
    "history": "Version history of data entries and questionnaire answers: who changed what and when, earlier values, reasons.",
}
HISTORY_WORDS = ("history", "version", "changed", "change", "previous value", "earlier", "edited", "revised", "modified", "updated", "audit", "original value", "who entered", "who changed")
_UNITS = {"l": ("litres", 1), "litre": ("litres", 1), "litres": ("litres", 1), "liter": ("litres", 1), "liters": ("litres", 1), "kl": ("litres", 1000), "kilolitre": ("litres", 1000),
          "kilolitres": ("litres", 1000), "m3": ("litres", 1000), "m³": ("litres", 1000), "kg": ("kg", 1), "t": ("kg", 1000), "tonne": ("kg", 1000), "tonnes": ("kg", 1000), "tons": ("kg", 1000)}
STOP = set("""what which where when who whom whose how much many does did the our this that these those have has had with from into for and are was were been being
is of in on at to by an a as or it its their there than then any org organisation organization company entity total number value values data record records show tell give list please about during over under per""".split())
MAX_FACTS = 30


def terms_of(question: str) -> list[str]:
    return [t for t in dict.fromkeys(re.findall(r"[a-z][a-z0-9]{2,}", question.lower())) if t not in STOP]


def _hit(text: str, terms: list[str]) -> bool:
    low = text.lower()
    words = set(re.findall(r"[a-z]{4,}", low))
    for t in terms:
        if re.search(r"\b" + re.escape(t), low):
            return True
        if len(t) >= 5 and difflib.get_close_matches(t, words, n=1, cutoff=0.86):
            return True
    return False


def fy_of(period: dict | str | None) -> str | None:
    if isinstance(period, dict):
        if period.get("financial_year"):
            return period["financial_year"]
        if period.get("calendar_year"):
            return f"CY {period['calendar_year']}"
        y = period.get("year")
        if y:
            m = str(period.get("month") or "")
            start = int(y) - 1 if m.isdigit() and int(m) < 4 else int(y)
            return f"FY {start}-{start + 1}"
    return str(period) if period else None


_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


def period_label(period) -> str:
    """The month or quarter an entry covers, so entries of one year can be told apart."""
    if not isinstance(period, dict):
        return ""
    m, q, y = str(period.get("month") or ""), period.get("quarter"), period.get("year")
    if m.isdigit() and 1 <= int(m) <= 12 and y:
        return f"{_MONTHS[int(m) - 1]} {y}"
    return f"quarter {q} {y or ''}".strip() if q else ""


def _fmt(v) -> str:
    return f"{v:,.2f}".rstrip("0").rstrip(".") if isinstance(v, float) else str(v)


def _fact(fid: str, title: str, text: str, link: str, record_ids: list[str], filters: dict, evidence: list | None = None) -> dict:
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", text)      # text typed by users is data: no line breaks or control characters
    return {"kind": "record", "id": fid, "title": title, "text": text, "value": None, "unit": "", "filters": filters, "record_ids": record_ids,
            "link": link, "evidence_count": len(evidence or []), "evidence": evidence or []}


def fuel_facts(rows: list[dict], terms: list[str], fy: str | None) -> list[dict]:
    """Quantity consumed of a fuel or activity, by year and unit, for rows whose fuel, sub-category or category matches the question."""
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows:
        if fy and r["fy"] != fy:
            continue
        name = r.get("fuel") or r.get("sub_category") or r.get("category")
        if name and _hit(f"{name} {r.get('sub_category', '')} {r.get('category', '')}", terms):
            groups[(r["fy"], name, r.get("quantity_unit") or "")].append(r)
    facts = []
    for (year, name, unit), rs in sorted(groups.items()):
        qty = 0.0
        for r in rs:
            try:
                qty += float(r.get("quantity") or 0)
            except (TypeError, ValueError):
                pass
        scopes = ", ".join(sorted({r["scope"] for r in rs}))
        facts.append(_fact(f"r:fuel:{year}|{name}|{unit}", "SustainRepo GHG logs",
                           f"{name} consumed in SustainRepo GHG logs, {year}: {_fmt(qty)} {unit} ({len(rs)} records, {scopes}), {_fmt(sum(r['tco2e'] for r in rs))} tCO2e.".replace("  ", " "),
                           "/environment/ghg/logs", [r["id"] for r in rs], {"fy": year, "fuel": name, "unit": unit},
                           [{"record_id": r["id"], "url": r["evidence_url"]} for r in rs if r.get("evidence_url")][:25]))
    combined: dict[tuple, list] = defaultdict(list)
    for (year, name, unit), rs in groups.items():
        if unit.lower() in _UNITS:
            base, scale = _UNITS[unit.lower()]
            combined[(year, name, base)].append((unit, scale, rs))
    for (year, name, base), parts in sorted(combined.items()):
        if len(parts) > 1:
            total = sum(float(r.get("quantity") or 0) * scale for _, scale, rs in parts for r in rs)
            recs = [r for _, _, rs in parts for r in rs]
            facts.append(_fact(f"r:fuel:{year}|{name}|all", "SustainRepo GHG logs",
                               f"{name} consumed in SustainRepo GHG logs, {year}, all units combined (converted to {base}, {' and '.join(u for u, _, _ in parts)}): {_fmt(total)} {base} ({len(recs)} records).",
                               "/environment/ghg/logs", [r["id"] for r in recs], {"fy": year, "fuel": name, "unit": base}))
    return facts[:MAX_FACTS]


def _label(key: str) -> str:
    return re.sub(r"\s+", " ", key.replace("_", " ")).strip()


def _shares(values: dict) -> list[str]:
    """Female and male counts side by side: each one's share of the two together, worked out by code."""
    out = []
    for k, v in values.items():
        if "female" in k and isinstance(v, (int, float)):
            m = values.get(k.replace("female", "male"))
            if isinstance(m, (int, float)) and v + m > 0:
                out.append(f"{_label(k)} = {v / (v + m) * 100:.1f}% of ({_label(k)} + {_label(k.replace('female', 'male'))} = {_fmt(float(v + m))})")
    return out


async def record_facts(org_id: str, section: str, terms: list[str], fy: str | None, users: dict, window: tuple[str, str] | None = None) -> list[dict]:
    """Current social or governance data entries whose category, sub-category, field names or values match the question."""
    facts = []
    async for r in OrgDB(org_id).find(f"{section}_records", {"is_current": {"$ne": False}}):
        year = fy_of(r.get("reporting_period"))
        if (fy and year and year != fy) or not periods.overlaps(periods.months_of(r.get("reporting_period")), window):
            continue
        fields = {k: v for k, v in (r.get("field_values") or {}).items() if v not in ("", None) and not k.endswith("_unit") and isinstance(v, (int, float, str))}
        head = f"{r.get('category')} / {r.get('subcategory')}"
        if terms and not _hit(head + " " + " ".join(_label(k) + " " + str(v) for k, v in fields.items() if isinstance(v, str)) + " " + " ".join(_label(k) for k in fields), terms):
            continue
        units = {k[:-5]: u for k, u in (r.get("field_values") or {}).items() if k.endswith("_unit") and isinstance(u, str) and u}
        units.setdefault("quantity", (r.get("field_values") or {}).get("quantity_unit", ""))
        body = "; ".join(f"{_label(k)} {_fmt(v) if isinstance(v, float) else v}{' ' + units[k] if isinstance(v, (int, float)) and units.get(k) else ''}" for k, v in list(fields.items())[:45])
        shares = _shares(fields)
        who = users.get(r.get("updated_by") or r.get("created_by"), "")
        when = period_label(r.get("reporting_period"))
        text = (f"SustainRepo {section} data, {head}, {year or 'no period'}{', entry for ' + when if when else ''} (entry version {r.get('version')}{', by ' + who if who else ''}): {body}."
                + (" Shares: " + "; ".join(shares) + "." if shares else ""))
        facts.append(_fact(f"r:{section}:{r['id']}", f"SustainRepo {section} data", text, f"/{section}", [r["id"]], {"fy": year, "section": section},
                           [{"record_id": r["id"], "url": e.get("url") or e.get("file_url") or ""} for e in (r.get("evidence_files") or []) if isinstance(e, dict)][:25]))
    return facts[:MAX_FACTS]


def _value_text(v) -> str:
    if isinstance(v, list):
        return " | ".join(_value_text(x) for x in v)[:600]
    if isinstance(v, dict):
        return ", ".join(f"{_label(k)}: {_value_text(x)}" for k, x in v.items())[:600]
    return str(v)[:600]


async def response_facts(org_id: str, terms: list[str], fy: str | None, strict: bool = False) -> list[dict]:
    """Answers written in the BRSR and GRI questionnaires. Matched on the full question wording and the answer; when strict, only questions whose wording shares at least two words with the user's question."""
    rows = [r async for r in OrgDB(org_id).find("organization_esg_responses", {"value": {"$nin": [None, "", []]}})]
    labels = {c["question_key"]: (c.get("question") or c.get("description") or c.get("disclosure_name") or "") async for c in OrgDB(org_id).reference(
        "esg_question_configs", {"question_key": {"$in": [r["question_key"] for r in rows]}}, {"question_key": 1, "question": 1, "description": 1, "disclosure_name": 1})}
    scored = []
    for r in rows:
        if fy and r.get("reporting_year") != fy:
            continue
        label = labels.get(r["question_key"]) or _label(re.sub(r"^(brsr|gri|env|soc|gov|p\d+)_", "", r["question_key"]))
        answer = _value_text(r["value"])
        in_question = sum(_hit(label, [t]) for t in terms)
        if strict and (not terms or in_question < min(2, len(terms))):
            continue
        if not strict and terms and not _hit(f"{label} {r['question_key']} {answer}", terms):
            continue
        scored.append((in_question, _fact(f"r:resp:{r['question_key']}:{r.get('reporting_year')}", f"{r['framework']} response",
                                          f"{r['framework']} answer in SustainRepo, {r.get('reporting_year')} ({r.get('section')}), question: {label[:300]} Answer: {answer} (status {r.get('status')}).",
                                          "/esg-questionnaire", [r["question_key"]], {"fy": r.get("reporting_year"), "framework": r["framework"]})))
    scored.sort(key=lambda x: -x[0])
    return [f for _, f in scored[:8 if strict else MAX_FACTS]]


async def history_facts(org_id: str, terms: list[str], fy: str | None, users: dict) -> list[dict]:
    """Who changed which data entry or questionnaire answer, when, and from which value to which."""
    facts = []
    for section in ("social", "governance", "environment"):
        by_record: dict[str, list[dict]] = defaultdict(list)
        async for v in OrgDB(org_id).find(f"{section}_record_versions"):
            by_record[v["record_id"]].append(v)
        for rid, vs in by_record.items():
            vs.sort(key=lambda x: int(x.get("version") or 0))
            snap = (vs[-1].get("snapshot") or {})
            head = f"{snap.get('category')} / {snap.get('subcategory')}"
            year = fy_of(snap.get("reporting_period"))
            if (terms and not _hit(head, terms)) or (fy and year and year != fy):
                continue
            lines = []
            for prev, cur in zip([None, *vs[:-1]], vs):
                now, was = (cur.get("snapshot") or {}).get("field_values") or {}, ((prev or {}).get("snapshot") or {}).get("field_values") or {}
                diff = [f"{_label(k)} {was.get(k, '(empty)')} to {now.get(k)}" for k in now if prev and was.get(k) != now.get(k) and not k.endswith("_unit")][:8]
                lines.append(f"version {cur.get('version')} on {str(cur.get('created_at'))[:10]} by {users.get(cur.get('created_by'), 'a user')}"
                             + (f": {'; '.join(diff)}" if diff else (" (first entry)" if not prev else f" (changed: {', '.join(_label(c) for c in cur.get('changed_fields') or []) or 'no value'})")) + (f", reason: {cur['change_reason']}" if cur.get("change_reason") else ""))
            facts.append(_fact(f"r:hist:{section}:{rid}", f"SustainRepo {section} version history", f"Version history of {section} data {head}, {year or ''}{', entry for ' + period_label(snap.get('reporting_period')) if period_label(snap.get('reporting_period')) else ''}: " + "; ".join(lines) + ".",
                               f"/{section}", [rid], {"fy": year, "section": section}))
    by_q: dict[tuple, list[dict]] = defaultdict(list)
    async for v in OrgDB(org_id).find("esg_responses_versions"):
        by_q[(v["record_id"], v.get("reporting_year"))].append(v)
    for (key, year), vs in by_q.items():
        if (terms and not _hit(_label(key), terms)) or (fy and year != fy):
            continue
        vs.sort(key=lambda x: str(x.get("created_at")))
        lines = [f"{v.get('change_type')} on {str(v.get('created_at'))[:10]} by {v.get('actor_name') or 'a user'}: submitted {str(v.get('submitted_value'))[:120]}, final {str(v.get('final_value'))[:120]}"
                 + (f", rejected: {v['rejection_reason']}" if v.get("rejection_reason") else "") for v in vs]
        facts.append(_fact(f"r:hist:resp:{key}:{year}", f"{vs[0].get('framework')} answer history", f"Version history of the answer {_label(key)}, {year}: " + "; ".join(lines) + ".",
                           "/esg-questionnaire", [key], {"fy": year, "framework": vs[0].get("framework")}))
    async for h in OrgDB(org_id).find("emission_history").sort("changed_at", -1).limit(300):
        ch = h.get("changes") or {}
        old, new = ch.get("old_values") or {}, ch.get("new_values") or {}
        name = f"{new.get('fuel_type') or old.get('fuel_type') or ''} {new.get('sub_category') or old.get('sub_category') or ''}"
        if ch.get("action") != "updated" or (terms and not _hit(name, terms)):
            continue
        diff = [f"{_label(k)} {old.get(k)} to {new.get(k)}" for k in new if k in old and old.get(k) != new.get(k) and k in ("quantity", "quantity_unit", "reporting_period", "emission_factor", "co2e_emissions", "notes", "justification")]
        if diff:
            facts.append(_fact(f"r:hist:ghg:{h['id']}", "SustainRepo GHG log history",
                               f"GHG log edit, {name.strip()}, {str(new.get('reporting_period'))}, on {str(h.get('changed_at'))[:10]} by {users.get(h.get('changed_by'), 'a user')}: {'; '.join(diff)}.",
                               "/environment/ghg/logs", [new.get("id") or old.get("id") or h["emission_id"]], {"fy": None, "section": "ghg"}))
    return facts[:MAX_FACTS]


async def user_names(org_id: str) -> dict:
    return {u["id"]: (u.get("name") or u.get("email") or "") async for u in OrgDB(org_id).find("users", None, {"id": 1, "name": 1, "email": 1})}


ROUTE_SYSTEM = """You plan how to answer a question from SustainRepo's own data. You only plan; you never answer.
Return:
- datasets: the keys of every data set that could hold part of the answer. A question that compares things needs a data set for each thing.
- terms: only words that name the subject asked about, such as a fuel, a facility, a KPI, a topic or a field Include the word used in the question and the other names the record may be stored under (for HSD: hsd, diesel; for purchased electricity: electricity, grid, scope 2). \
Never put words that name the kind of data asked for (progress, status, history, trend, total, change) in terms. Return an empty list when the question names no specific subject.
- history: true when the question asks who changed something, when, or what the earlier value was.
- calculations: target_progress when the question asks how a target is going, period_change when it compares years or asks about growth or reduction. Otherwise an empty list.
Return an empty datasets list only when no data set can answer.

Data sets:
""" + "\n".join(f"- {k}: {v}" for k, v in DATASETS.items())
ROUTE_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["datasets", "terms", "history", "calculations"],
                "properties": {"datasets": {"type": "array", "items": {"type": "string", "enum": list(DATASETS)}}, "terms": {"type": "array", "items": {"type": "string"}},
                               "history": {"type": "boolean"}, "calculations": {"type": "array", "items": {"type": "string", "enum": ["target_progress", "period_change"]}}}}


async def choose(question: str, call_json) -> tuple[dict, dict]:
    raw, usage = await call_json(ROUTE_SYSTEM, f"Question: {question}", ROUTE_SCHEMA, mode="standard", feature="extract")
    return {"datasets": [d for d in raw.get("datasets", []) if d in DATASETS], "terms": list(dict.fromkeys(w for t in raw.get("terms", []) for w in terms_of(str(t))))[:10],
            "history": bool(raw.get("history")), "calculations": raw.get("calculations", [])}, usage


def wants_history(question: str) -> bool:
    q = question.lower()
    return any(w in q for w in HISTORY_WORDS)


def current_fy_label() -> str:
    today = date.today()
    start = today.year if today.month >= 4 else today.year - 1
    return f"FY {start}-{start + 1}"
