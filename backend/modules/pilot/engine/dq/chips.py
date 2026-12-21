"""The chips above an answer. Each chip is one part of the plan the user can change; changing it edits the plan in code and runs the question again without the planner."""
from __future__ import annotations

import copy
from datetime import date

from ...peers import units as pu
from . import checks
from . import periods as dqp
from .plan import ENV, context
from .run import CANON, OP_WORDS

SWITCH = ["sum", "average", "trend", "breakdown"]


def _src(ctx: dict, dataset: str) -> list[dict]:
    kinds = {"fuel", "category"} if dataset == "ghg" else {"env"}
    return [v for v in ctx["handles"].values() if v["kind"] in kinds and (dataset == "ghg" or v["category"] == ENV[dataset])]


def _years(today: date, start: int) -> list[int]:
    cur = today.year if today.month >= start else today.year - 1
    return [cur - i for i in range(4)]


UNITS = {"ghg": ["tCO2e", "kgCO2e"], "energy": ["GJ", "MWh", "kWh", "TJ"], "water": ["kL", "Litres", "m3", "ML"], "waste": ["tonnes", "kg"]}
KIND = {"ghg": "ghg", "energy": "energy", "water": "water", "waste": "mass"}
GROUP_LABEL = {"none": "No grouping", "facility": "By facility", "source": "By source", "month": "By month", "scope": "By scope", "category": "By category"}
KEEP = "__keep__"


def _chip(key: str, label: str, options: list[dict] | None, hint: str = "", default: bool = False) -> dict:
    """options None means read-only. The current choice is always in the list under the same label as the chip."""
    if options is not None and all(o["label"] != label for o in options):
        options = [{"value": KEEP, "label": label}, *options]
    return {"key": key, "label": label, "options": options, "hint": hint, "default": default}


async def build(org_id: str, queries: list[dict], start: int, today: date) -> list[list[dict]]:
    """For each query: [{key, label, options, hint}], with options None for a chip that cannot be changed."""
    ctx = await context(org_id)
    facs = [v for v in ctx["handles"].values() if v["kind"] == "facility"]
    out = []
    for q in queries:
        ds = q["dataset"]
        chips = [] if ds == "ghg" else [_chip("dataset", {"energy": "Energy", "water": "Water", "waste": "Waste"}[ds], None)]
        if facs:
            chips.append(_chip("facility", ", ".join(e["name"] for e in q["facilities"]) or "All facilities", [{"value": "", "label": "All facilities"}, *({"value": f["id"], "label": f["name"]} for f in facs)], default=not q["facilities"]))
        srcs = _src(ctx, ds)
        if srcs:
            every = "All sources" if ds == "ghg" else f"All {ds}"
            chips.append(_chip("source", ", ".join(e["name"] for e in q["sources"]) or every, [{"value": "", "label": every}, *({"value": s["name"], "label": s["name"]} for s in srcs)], default=not q["sources"]))
        if ds == "ghg":
            chips.append(_chip("scope", ", ".join(q["scopes"]) or "All scopes", [{"value": "", "label": "All scopes"}, *({"value": s, "label": s} for s in ("Scope 1", "Scope 2", "Scope 3"))], default=not q["scopes"]))
            chips.append(_chip("measure", "Quantity used" if q.get("measure") == "activity" else "Emissions", [{"value": "emissions", "label": "Emissions"}, {"value": "activity", "label": "Quantity used"}]))
        for i, p in enumerate(q["periods"]):
            opts = [{"value": f"fy:{y}", "label": dqp.resolve({"type": "fy", "year": y}, today, start)["label"]} for y in _years(today, start)]
            chips.append(_chip(f"period{i}", p["label"], [*opts, {"value": "all", "label": "All periods"}], p["text"] if p["months"] else ""))
        chips.append(_chip("operation", OP_WORDS[q["operation"]], None))
        if q["operation"] in SWITCH:
            groups = ["none", "facility", "source", "month", *(["scope", "category"] if ds == "ghg" else [])]
            chips.append(_chip("group", GROUP_LABEL[q["group_by"]] if q["group_by"] in GROUP_LABEL else "No grouping", [{"value": g, "label": GROUP_LABEL[g]} for g in groups], default=q["group_by"] == "none"))
        elif q["operation"] == "breakdown" and q.get("group_by2", "none") != "none":
            chips.append(_chip("group", GROUP_LABEL[q["group_by"]], None))
            chips.append(_chip("group2", f"then {GROUP_LABEL[q['group_by2']].lower()}", None))
        shown = q.get("display_unit") or CANON[ds]
        ukey = next((g for g, v in UNITS.items() if shown in v), None) if ds == "ghg" and q.get("measure") == "activity" else ds
        ok = [u for u in UNITS[ukey] if pu.unit_factor(KIND[ukey], u)] if ukey else []
        chips.append(_chip("unit", shown, [{"value": u, "label": u} for u in ok] if ok else None, default=shown == CANON[ds] and not q.get("unit")))
        chips.append(_chip("status", "Approved and draft records" if q.get("include_drafts") else "Approved records", [{"value": "approved", "label": "Approved records"}, {"value": "drafts", "label": "Approved and draft records"}], default=not q.get("include_drafts")))
        out.append(chips)
    return out


async def apply(org_id: str, queries: list[dict], index: int, key: str, value: str, start: int, today: date) -> list[dict]:
    """The plan with one chip changed. Raises ValueError for a value that is not in the organisation's data."""
    ctx, queries = await context(org_id), copy.deepcopy(queries)
    q = queries[index]
    if value == KEEP:
        return queries
    if key == "facility":
        real = next((v for v in ctx["handles"].values() if v["kind"] == "facility" and v["id"] == value), None)
        if value and not real:
            raise ValueError("Unknown facility")
        q["facilities"] = [{**real, "confidence": "high", "exact": True}] if real else []
    elif key == "source":
        real = next((v for v in _src(ctx, q["dataset"]) if v["name"] == value), None)
        if value and not real:
            raise ValueError("Unknown source")
        q["sources"] = [{**real, "confidence": "high", "exact": True}] if real else []
    elif key == "scope":
        if value not in ("", "Scope 1", "Scope 2", "Scope 3"):
            raise ValueError("Unknown scope")
        q["scopes"] = [value] if value else []
    elif key.startswith("period") and key[6:].isdigit() and int(key[6:]) < len(q["periods"]):
        p = {"type": "all"} if value == "all" else {"type": "fy", "year": int(value[3:])} if value.startswith("fy:") and value[3:].isdigit() else None
        done = dqp.resolve(p, today, start) if p else {"error": "Unknown period"}
        if done.get("error"):
            raise ValueError(done["error"])
        q["periods"][int(key[6:])] = done
    elif key == "group" and q["operation"] in SWITCH and value in GROUP_LABEL and (value in ("none", "facility", "source", "month") or q["dataset"] == "ghg"):
        q["group_by"], q["group_by2"] = value, "none"
        q["operation"] = ("average" if q["operation"] == "average" else "sum") if value == "none" else "trend" if value == "month" else "breakdown"
    elif key == "unit" and any(checks.unit_name(value) in group for group in UNITS.values()):
        q["unit"] = checks.unit_name(value)
    elif key == "measure" and value in ("emissions", "activity") and q["dataset"] == "ghg":
        q["measure"] = value
    elif key == "status" and value in ("approved", "drafts"):
        q["include_drafts"] = value == "drafts"
    else:
        raise ValueError("That chip cannot be changed")
    return queries
