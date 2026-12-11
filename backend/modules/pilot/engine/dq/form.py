"""The details form: when the planner cannot plan without a missing fact, code builds up to four questions from the organisation's real data, with a default for each."""
from __future__ import annotations

import difflib
import re

from ..scoped import OrgDB
from .plan import ENV, context, norm

PHRASE = {"dataset": "Data", "source": "Item", "measure": "Measure"}
MAX_QUESTIONS = 4


async def _datasets(org_id: str) -> list[dict]:
    db, out = OrgDB(org_id), []
    if await db.find_one("emission_records", {"is_deleted": {"$ne": True}}, {"id": 1}):
        out.append({"value": "Emissions", "label": "Emissions (greenhouse gases)"})
    have = {r["category"] async for r in db.find("environment_records", {"is_current": {"$ne": False}, "category": {"$in": list(ENV.values())}}, {"category": 1})}
    out += [{"value": v, "label": v} for v in ENV.values() if v in have]
    return out


def _guess(question: str, options: list[dict]) -> str:
    q = norm(question)
    hit = next((o for o in options if norm(o["value"]) in q or (o["value"] == "Emissions" and re.search(r"emission|ghg|co2|carbon", q))), None)
    return (hit or options[0])["value"]


def _candidates(ctx: dict, word: str) -> list[dict]:
    w = norm(word)
    scored = []
    for v in ctx["handles"].values():
        if v["kind"] not in ("fuel", "category", "env"):
            continue
        n = norm(v["name"])
        alias = any(norm(c) == n and w and (w in norm(a) or norm(a) in w) for a, c in ctx["aliases"].items())
        score = max(difflib.SequenceMatcher(None, w, n).ratio(), 0.9 if w and (w in n or n in w) else 0, 0.95 if alias else 0)
        scored.append((score, v))
    scored.sort(key=lambda t: -t[0])
    close = [t for t in scored if t[0] >= 0.5]
    fuels = [t for t in scored if t[1]["kind"] == "fuel" and t not in close]
    scored = (close + fuels) if len(close) < 2 else close
    seen, out = set(), []
    for _, v in scored:
        if v["name"] not in seen:
            seen.add(v["name"])
            out.append({"value": v["name"], "label": f"{v['name']} ({v['category']})" if v["kind"] == "env" else v["name"]})
    return out[:5]


async def build(org_id: str, missing: list[dict], question: str) -> list[dict]:
    """[{key, label, options: [{value, label}], default}] for the facts the planner could not find."""
    ctx, asked, out = await context(org_id), set(), []
    for m in missing:
        field = m.get("field")
        if field in asked or len(out) >= MAX_QUESTIONS:
            continue
        asked.add(field)
        if field == "dataset":
            opts = await _datasets(org_id)
            if len(opts) > 1:
                out.append({"key": "dataset", "label": "Which kind of data do you mean?", "options": opts, "default": _guess(question, opts)})
        elif field == "source":
            opts = _candidates(ctx, m.get("word") or question)
            if opts:
                out.append({"key": "source", "label": f"Which item is \"{m.get('word') or 'it'}\"?", "options": opts, "default": opts[0]["value"]})
        elif field == "measure":
            opts = [{"value": "Emissions", "label": "Emissions (tCO2e)"}, {"value": "Quantity used", "label": "Quantity used (litres, kg, kWh or spend)"}]
            used = re.search(r"consum|\bused?\b|quantity|litre|\bkg\b|kwh|spend|spent", norm(question))
            out.append({"key": "measure", "label": "Do you want emissions or the quantity used?", "options": opts, "default": "Quantity used" if used else "Emissions"})
    return out


def join(question: str, details: list[dict]) -> str:
    """The original question and the answers, as one question for the planner."""
    parts = [f"{PHRASE[d['key']]}: {d['value']}" for d in details if d.get("key") in PHRASE and str(d.get("value") or "").strip()]
    return f"{question} ({'; '.join(parts)})" if parts else question
