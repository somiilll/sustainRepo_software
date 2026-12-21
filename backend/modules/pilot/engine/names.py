"""The planner: it sees the organisation's real names (never figures) and returns typed filters; code checks each value against those names."""
from __future__ import annotations

import difflib
import hashlib
import json
import re
import time

from .appdata_more import DATASETS, terms_of
from .scoped import OrgDB

CALCULATIONS = ["target_progress", "period_change", "intensity", "share", "ratio", "top_n"]
SCOPES = ["Scope 1", "Scope 2", "Scope 3"]
_CACHE: dict[str, tuple[float, dict]] = {}
_PLANS: dict[str, dict] = {}
PLAN_VERSION = 1      # change when the planner prompt or schema changes, so cached plans are not reused
_KINDS = ("fuel", "facility", "category", "field")


async def catalog(org_id: str) -> dict:
    """Real names in the organisation's data: fuels, facilities, categories, fields and confirmed aliases."""
    hit = _CACHE.get(org_id)
    if hit and time.time() - hit[0] < 300:
        return hit[1]
    db = OrgDB(org_id)
    fuels, cats, fields = set(), set(), set()
    async for r in db.find("emission_records", None, {"fuel_type": 1, "sub_category": 1, "category": 1}):
        fuels.update(x for x in (r.get("fuel_type"), r.get("sub_category")) if x)
        cats.add(r.get("category") or "")
    for section in ("social", "governance", "environment"):
        async for r in db.find(f"{section}_records", {"is_current": {"$ne": False}}, {"category": 1, "subcategory": 1, "field_values": 1}):
            cats.update(x for x in (r.get("category"), r.get("subcategory")) if x)
            fields.update(k.replace("_", " ") for k in (r.get("field_values") or {}) if not k.endswith("_unit"))
    async for t in db.find("esg_targets", None, {"target_name": 1, "kpi_name": 1}):
        cats.update(x for x in (t.get("target_name"), t.get("kpi_name")) if x)
    facilities = [f["name"] async for f in db.find("facilities", None, {"name": 1}) if f.get("name")]
    aliases = {a["alias"].lower(): a["canonical"] async for a in db.find("pilot_aliases")}
    cat = {"fuel": sorted(fuels)[:60], "facility": sorted(facilities)[:40], "category": sorted(c for c in cats if c)[:120], "field": sorted(fields)[:120], "aliases": aliases}
    _CACHE[org_id] = (time.time(), cat)
    return cat


def resolve(value: str, kind: str, cat: dict) -> str | None:
    """A planner value as the real name it stands for, or None when no such name exists."""
    names = cat[kind]
    low = {n.lower(): n for n in names}
    v = value.strip().lower()
    if v in low:
        return low[v]
    if cat["aliases"].get(v) in names:
        return cat["aliases"][v]
    close = difflib.get_close_matches(v, list(low), n=1, cutoff=0.84)
    return low[close[0]] if close else None


def system(cat: dict) -> str:
    lists = "\n".join(f"- {k}: {cat[k]}" for k in _KINDS)
    known = "; ".join(f"{a} = {c}" for a, c in cat["aliases"].items()) or "none"
    return f"""You plan how to answer a question from SustainRepo's own data. You only plan; you never answer.
Return:
- datasets: the keys of every data set that could hold part of the answer. A question that compares things needs a data set for each thing.
- filters: pick values ONLY from the organisation's real names listed below, copied exactly. fuel, facility, category and field name what the question is about. \\
scope is Scope 1, Scope 2 or Scope 3. Words that name the kind of data asked for (progress, status, history, trend, total, change) are never filters. Use an empty list when the question names none.
- subject: up to 5 words naming a topic for the questionnaire answers (BRSR and GRI), for example: anti-corruption, policy.
- aliases: when a word in the question is another name for one of the real names (HSD for Diesel), give the word and the real name. Known aliases: {known}.
- history: true when the question asks who changed something, when, or what the earlier value was.
- calculations: target_progress (how a target is going), period_change (change between years), intensity (per revenue or per employee), share, ratio, top_n. Only the ones the question needs.
- group_by: facility, scope, category, fuel or period when the question asks for a breakdown; otherwise none.
Return an empty datasets list only when no data set can answer.

Real names in this organisation:
{lists}

Data sets:
""" + "\n".join(f"- {k}: {v}" for k, v in DATASETS.items())


SCHEMA = {"type": "object", "additionalProperties": False, "required": ["datasets", "filters", "subject", "aliases", "history", "calculations", "group_by"],
          "properties": {"datasets": {"type": "array", "items": {"type": "string", "enum": list(DATASETS)}},
                         "filters": {"type": "object", "additionalProperties": False, "required": ["fuel", "facility", "scope", "category", "field"],
                                     "properties": {**{k: {"type": "array", "items": {"type": "string"}} for k in _KINDS}, "scope": {"type": "array", "items": {"type": "string", "enum": SCOPES}}}},
                         "subject": {"type": "array", "items": {"type": "string"}},
                         "aliases": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["word", "means"], "properties": {"word": {"type": "string"}, "means": {"type": "string"}}}},
                         "history": {"type": "boolean"},
                         "calculations": {"type": "array", "items": {"type": "string", "enum": CALCULATIONS}},
                         "group_by": {"type": "string", "enum": ["none", "facility", "scope", "category", "fuel", "period"]}}}


async def plan(question: str, org_id: str, call_json) -> tuple[dict, dict]:
    """Typed plan checked against the real names: unknown values are dropped and reported, never searched for."""
    cat = await catalog(org_id)
    key = hashlib.sha256(f"{PLAN_VERSION}|{org_id}|{re.sub(r'[^a-z0-9]+', ' ', question.lower()).strip()}|{json.dumps(cat, sort_keys=True)}".encode()).hexdigest()
    if key in _PLANS:      # the same question over the same names gets the same plan, with no AI call and no charge
        return _PLANS[key], None
    plan_, usage = await _plan(question, cat, call_json)
    _PLANS[key] = plan_
    return plan_, usage


async def _plan(question: str, cat: dict, call_json) -> tuple[dict, dict]:
    raw, usage = await call_json(system(cat), f"Question: {question}", SCHEMA, mode="standard", feature="extract")
    kept, dropped, words = {k: [] for k in _KINDS}, [], []
    for kind in _KINDS:
        for value in raw["filters"].get(kind, []):
            real = resolve(value, kind, cat)
            (kept[kind].append(real) if real else dropped.append({"kind": kind, "value": value}))
    for kind in ("fuel", "category", "field"):
        words += [w for v in kept[kind] for w in terms_of(v)]
    found = []
    for a in raw["aliases"]:
        for kind in ("fuel", "facility", "category", "field"):
            real = resolve(a["means"], kind, cat)
            if real and a["word"].strip().lower() != real.lower():
                found.append({"alias": a["word"].strip().lower(), "canonical": real})
                break
    return {"datasets": [d for d in raw["datasets"] if d in DATASETS], "terms": list(dict.fromkeys(words))[:12], "subject": [w for s in raw["subject"] for w in terms_of(s)][:8],
            "facility": kept["facility"], "scope": [s for s in raw["filters"].get("scope", []) if s in SCOPES], "history": bool(raw["history"]),
            "calculations": raw["calculations"], "group_by": raw["group_by"], "dropped": dropped, "aliases": found}, usage


async def remember(org_id: str, aliases: list[dict]) -> None:
    """Keep aliases that led to a verified answer."""
    from .scoped import app_db
    for a in aliases:
        await app_db.pilot_aliases.update_one({"org_id": org_id, "alias": a["alias"]}, {"$set": {"canonical": a["canonical"]}, "$setOnInsert": {"org_id": org_id, "alias": a["alias"]}}, upsert=True)
    if aliases:
        _CACHE.pop(org_id, None)


async def confirm(org_id: str, word: str, canonical: str, user: str) -> None:
    """An alias the user confirmed by choosing it: kept for the organisation with who confirmed it and when."""
    from datetime import datetime, timezone
    from .scoped import app_db
    alias = " ".join(word.strip().lower().split())
    await app_db.pilot_aliases.update_one({"org_id": org_id, "alias": alias}, {"$set": {"canonical": canonical, "confirmed_by": user, "confirmed_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}, "$setOnInsert": {"org_id": org_id, "alias": alias}}, upsert=True)
    _CACHE.pop(org_id, None)
