"""The details form: when the planner cannot plan without a missing fact, code builds up to four questions from the organisation's real data, with a default for each."""
from __future__ import annotations

import difflib
import re

from ..scoped import OrgDB
from .plan import ENV, context, norm

PHRASE = {"dataset": "Data", "source": "Item", "measure": "Measure"}
MAX_QUESTIONS = 4
NONE = {"value": "none of these", "label": "None of these"}


async def _datasets(org_id: str) -> list[dict]:
    db, out = OrgDB(org_id), []
    if await db.find_one("emission_records", {"is_deleted": {"$ne": True}}, {"id": 1}):
        out.append({"value": "Emissions", "label": "Emissions (greenhouse gases)"})
    have = {r["category"] async for r in db.find("environment_records", {"is_current": {"$ne": False}, "category": {"$in": list(ENV.values())}}, {"category": 1})}
    out += [{"value": v, "label": v} for v in ENV.values() if v in have]
    return out


def _asked(question: str, options: list[dict]) -> str:
    """A preselected choice only when the words of the question name it; otherwise nothing is preselected."""
    q = norm(question)
    if any(o["value"] == "Emissions" for o in options) and re.search(r"emission|ghg|co2|carbon", q):
        return "Emissions"
    return next((o["value"] for o in options if o["value"] != "Emissions" and norm(o["value"]) in q), "")


def _candidates(ctx: dict, word: str) -> tuple[list[dict], bool]:
    """(every valid item, best match first; whether the word matches any of them closely)."""
    w = norm(word)
    scored = []
    for v in ctx["handles"].values():
        if v["kind"] not in ("fuel", "category", "env"):
            continue
        n = norm(v["name"])
        alias = any(norm(c) == n and w and (w in norm(a) or norm(a) in w) for a, c in ctx["aliases"].items())
        scored.append((max(difflib.SequenceMatcher(None, w, n).ratio(), 0.9 if w and (w in n or n in w) else 0, 0.95 if alias else 0), v))
    scored.sort(key=lambda t: -t[0])
    seen, out = set(), []
    for _, v in scored:
        if v["name"] not in seen:
            seen.add(v["name"])
            out.append({"value": v["name"], "label": f"{v['name']} ({v['category']})" if v["kind"] == "env" else v["name"], "kind": v["kind"], "category": v.get("category")})
    return out, bool(scored) and scored[0][0] >= 0.6


async def unknown_names(org_id: str, question: str) -> str | None:
    """An answer when the question names a facility or scope that does not exist."""
    ctx = await context(org_id)
    facs = sorted(v["name"] for v in ctx["handles"].values() if v["kind"] == "facility")
    scope = re.search(r"scope\s*([4-9]|\d{2,})\b", question, re.I)
    if scope:
        return f"There is no Scope {scope.group(1)}. SustainRepo has Scope 1, Scope 2 and Scope 3."
    for m in re.finditer(r"\b(?:fac(?:ility)?|plant|site|unit|warehouse|office)[\s-]*(\d+)\b", question, re.I):
        if not any(norm(m.group(0)) == norm(f) for f in facs):
            return f"There is no {m.group(0)}. " + (f"Facilities: {', '.join(facs)}." if facs else "No facilities are set up yet.")
    return None


async def none_of_these(org_id: str, question: str) -> str | None:
    """The answer when the user said that none of the offered items is the one they meant."""
    if "Item: none of these" not in question:
        return None
    opts, _ = _candidates(await context(org_id), "")
    return "None of the items matched, so nothing was calculated. Items recorded: " + ", ".join(sorted(o["value"] for o in opts)) + "."


def _relevant(question: str, opts: list[dict]) -> list[dict]:
    """The items worth showing first: fuels for a question about using fuel, otherwise the items of the data kind the words name. The rest stay behind "Show all"."""
    q = norm(question)
    cat = next((c for c, rx in (("Water", r"water|litre|kl\b|withdraw|discharge"), ("Waste", r"waste|disposal|recycl"), ("Energy", r"energy|electric|heat|steam|renewable|kwh|mwh")) if re.search(rx, q)), None)
    keep = [o for o in opts if (o["kind"] == "env" and o["category"] == cat)] if cat else [o for o in opts if o["kind"] == "fuel"]
    keep = keep[:8] or opts[:8]
    names = {o["value"] for o in keep}
    return [*keep, *({**o, "more": True} for o in opts if o["value"] not in names)]


def _picked(ctx: dict, opts: list[dict], handles: list[str]) -> list[dict]:
    """The planner's suggested items, in its order: only real items of this organisation, at most five."""
    by_name = {o["value"]: o for o in opts}
    out: list[dict] = []
    for h in handles:
        v = ctx["handles"].get(h)
        o = by_name.get(v["name"]) if v and v["kind"] in ("fuel", "category", "env") else None
        if o and o not in out:
            out.append(o)
    return out[:5]


async def build(org_id: str, missing: list[dict], question: str) -> dict:
    """{questions: [{key, label, options, default}], none: text | None}. A word that matches nothing gives `none` instead of a guess."""
    ctx, asked, out = await context(org_id), set(), []
    for m in missing:
        field = m.get("field")
        if field in asked or len(out) >= MAX_QUESTIONS:
            continue
        asked.add(field)
        if field == "dataset":
            opts = await _datasets(org_id)
            if len(opts) > 1:
                out.append({"key": "dataset", "label": "Which kind of data do you mean?", "options": opts, "default": _asked(question, opts)})
        elif field == "source":
            word = m.get("word") or question
            opts, close = _candidates(ctx, word)
            picks = _picked(ctx, opts, m.get("candidates") or [])
            if picks:
                opts = [*picks, *({**o, "more": True} for o in opts if o["value"] not in {p["value"] for p in picks})]
            elif close:
                opts = _relevant(question, opts)
            if not picks and not close:
                names = ", ".join(sorted(o["value"] for o in opts))
                return {"questions": [], "none": f"There is no \"{m.get('word') or 'such item'}\" in your SustainRepo data. Items recorded: {names}."}
            out.append({"key": "source", "label": f"Which item is \"{m.get('word') or 'it'}\"?", "options": [*opts, NONE], "default": opts[0]["value"] if _is_exact(ctx, word, opts[0]["value"]) else ""})
        elif field == "measure":
            opts = [{"value": "Emissions", "label": "Emissions (tCO2e)"}, {"value": "Quantity used", "label": "Quantity used (litres, kg, kWh or spend)"}]
            used = re.search(r"consum|\bused?\b|quantity|litre|\bkg\b|kwh|spend|spent", norm(question))
            out.append({"key": "measure", "label": "Do you want emissions or the quantity used?", "options": opts, "default": "Quantity used" if used else "Emissions" if re.search(r"emission|ghg|co2|carbon", norm(question)) else ""})
    return {"questions": out, "none": None}


def _is_exact(ctx: dict, word: str, name: str) -> bool:
    w, n = norm(word), norm(name)
    return bool(w) and (w == n or any(norm(c) == n and norm(a) == w for a, c in ctx["aliases"].items()))


def join(question: str, details: list[dict]) -> str:
    """The original question and the answers, as one question for the planner."""
    parts = [f"{PHRASE[d['key']]}: {d['value']}" for d in details if d.get("key") in PHRASE and str(d.get("value") or "").strip()]
    return f"{question} ({'; '.join(parts)})" if parts else question
