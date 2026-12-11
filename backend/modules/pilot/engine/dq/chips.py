"""The chips above an answer. Each chip is one part of the plan the user can change; changing it edits the plan in code and runs the question again without the planner."""
from __future__ import annotations

import copy
from datetime import date

from . import periods as dqp
from .plan import ENV, context
from .run import CANON, OP_WORDS

SWITCH = ["sum", "average", "trend", "breakdown"]
ALL = {"value": "", "label": "All"}


def _src(ctx: dict, dataset: str) -> list[dict]:
    kinds = {"fuel", "category"} if dataset == "ghg" else {"env"}
    return [v for v in ctx["handles"].values() if v["kind"] in kinds and (dataset == "ghg" or v["category"] == ENV[dataset])]


def _years(today: date, start: int) -> list[int]:
    cur = today.year if today.month >= start else today.year - 1
    return [cur - i for i in range(4)]


async def build(org_id: str, queries: list[dict], start: int, today: date) -> list[list[dict]]:
    """For each query: [{key, label, options}], with options None for a chip that cannot be changed."""
    ctx = await context(org_id)
    facs = [v for v in ctx["handles"].values() if v["kind"] == "facility"]
    out = []
    for q in queries:
        chips = []
        if facs:
            chips.append({"key": "facility", "label": ", ".join(e["name"] for e in q["facilities"]) or "All facilities", "options": [{"value": "", "label": "All facilities"}, *({"value": f["id"], "label": f["name"]} for f in facs)]})
        srcs = _src(ctx, q["dataset"])
        if srcs:
            chips.append({"key": "source", "label": ", ".join(e["name"] for e in q["sources"]) or {"ghg": "All emission sources"}.get(q["dataset"], f"All {q['dataset']}"),
                          "options": [{"value": "", "label": "All sources" if q["dataset"] == "ghg" else f"All {q['dataset']}"}, *({"value": s["name"], "label": s["name"]} for s in srcs)]})
        if q["dataset"] == "ghg":
            chips.append({"key": "scope", "label": ", ".join(q["scopes"]) or "All scopes", "options": [{"value": "", "label": "All scopes"}, *({"value": s, "label": s} for s in ("Scope 1", "Scope 2", "Scope 3"))]})
        if q["dataset"] == "ghg":
            chips.append({"key": "measure", "label": "Quantity used" if q.get("measure") == "activity" else "Emissions", "options": [{"value": "emissions", "label": "Emissions"}, {"value": "activity", "label": "Quantity used (litres, kg, kWh, spend)"}]})
        for i, p in enumerate(q["periods"]):
            opts = [{"value": f"fy:{y}", "label": dqp.resolve({"type": "fy", "year": y}, today, start)["label"]} for y in _years(today, start)]
            chips.append({"key": f"period{i}", "label": f"{p['label']} ({p['text']})" if p["months"] else p["label"], "options": [*opts, {"value": "all", "label": "All periods"}]})
        chips.append({"key": "operation", "label": OP_WORDS[q["operation"]] + (f" by {q['group_by']}" if q["group_by"] not in ("none", "month") else ""),
                      "options": [{"value": o, "label": OP_WORDS[o] + (" by facility" if o == "breakdown" else "")} for o in SWITCH] if q["operation"] in SWITCH else None})
        chips.append({"key": "unit", "label": q.get("display_unit") or CANON[q["dataset"]], "options": None})
        chips.append({"key": "status", "label": "Approved and draft records" if q.get("include_drafts") else "Approved records",
                      "options": [{"value": "approved", "label": "Approved records"}, {"value": "drafts", "label": "Approved and draft records"}]})
        out.append(chips)
    return out


async def apply(org_id: str, queries: list[dict], index: int, key: str, value: str, start: int, today: date) -> list[dict]:
    """The plan with one chip changed. Raises ValueError for a value that is not in the organisation's data."""
    ctx, queries = await context(org_id), copy.deepcopy(queries)
    q = queries[index]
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
    elif key == "operation" and value in SWITCH and q["operation"] in SWITCH:
        q["operation"] = value
        q["group_by"] = {"sum": "none", "average": "none", "trend": "month", "breakdown": q["group_by"] if q["group_by"] not in ("none", "month") else "facility"}[value]
    elif key == "measure" and value in ("emissions", "activity") and q["dataset"] == "ghg":
        q["measure"] = value
    elif key == "status" and value in ("approved", "drafts"):
        q["include_drafts"] = value == "drafts"
    else:
        raise ValueError("That chip cannot be changed")
    return queries
