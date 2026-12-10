"""One quantity question from start to answer: plan, check, calculate, word, store. Returns None when the question is not a quantity question, so the other readers handle it."""
from __future__ import annotations

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from ...ai import client as ai
from ...core import credits
from .. import periods as periods_mod
from ..scoped import OrgDB
from . import plan as dqplan
from . import run as dqrun
from . import speak

log = logging.getLogger(__name__)
DEFAULT_TZ = "Asia/Kolkata"      # used only when the organisation has no time zone saved


async def try_answer(question: str, mode: str, user, fiscal_start: int, store, base: dict) -> dict | None:
    org = user.org_id
    tz = ((await OrgDB(org).find_one("organizations", None, {"timezone": 1})) or {}).get("timezone") or DEFAULT_TZ
    try:
        now = datetime.now(ZoneInfo(tz))
    except Exception:
        tz, now = DEFAULT_TZ, datetime.now(ZoneInfo(DEFAULT_TZ))
    periods_mod.set_start(fiscal_start)
    try:
        made = await dqplan.make(question, org, now.date(), fiscal_start, tz, ai.call_json)
    except Exception as exc:      # the planner failed: the other readers still try
        log.warning("quantity planner failed: %s", exc)
        return None
    for u in made["usage"]:
        await credits.record_ai(org, user.email, "repo_pilot.ask", u, "Planning: " + question[:100], None)
    plan = made.get("plan")
    if not plan:
        if not made.get("clarify"):
            return None
        return await store(org, {**base, "found": False, "status": "needs_choice", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": made["clarify"], "choices": [],
                                 "internal_data": {"path": "quantity", "outcome": "clarify"}, "ai": None}, user.email)
    choices = dqplan.cross_check(question, plan, periods_mod.parse, fiscal_start, now.date())
    if choices:
        msg = f"Do you mean {choices[0]['label']} or {choices[1]['label']}?"
        return await store(org, {**base, "found": False, "status": "needs_choice", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": msg, "choices": choices,
                                 "internal_data": {"path": "quantity", "outcome": "period_disagreement"}, "ai": None}, user.email)
    try:
        runs = [await dqrun.run(org, q, now.date()) for q in plan["queries"]]
        result, usage = await speak.answer(question, runs, ai.call_json, mode, now)
    except Exception:      # a fault in the new path must never leave the user without an answer: the other readers try
        log.exception("quantity path failed")
        return None
    meta = {"path": "quantity", "outcome": "answered" if result["found"] else "no_data", "operations": [q["operation"] for q in plan["queries"]], "datasets": [q["dataset"] for q in plan["queries"]],
            "interpretation": result["interpretation"], "unsure_entities": [e["name"] for q in plan["queries"] for e in q["facilities"] + q["sources"] if e["confidence"] != "high" and not e["exact"]]}
    row = await store(org, {**base, **result, "internal_data": meta, "ai": usage[-1] if usage else None}, user.email)
    event = await credits.record_ai(org, user.email, "repo_pilot.ask", usage[-1] if usage else None, question, row["id"])
    return {**row, "credits": event["credits"] if event else 0}
