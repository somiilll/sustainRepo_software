"""One quantity question from start to answer: plan, check, calculate, word, store. Returns None when the question is not a quantity question, so the other readers handle it."""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from ...ai import client as ai
from ...core import credits, db
from .. import periods as periods_mod
from ..scoped import OrgDB
from . import baseyear, biogenic
from . import form as dqform
from . import peers_answer
from . import chips as dqchips
from . import plan as dqplan
from . import run as dqrun
from . import s3cat
from . import speak

log = logging.getLogger(__name__)
DEFAULT_TZ = "Asia/Kolkata"      # used only when the organisation has no time zone saved
ANSWER_SECONDS = 60      # time limit for the wording step; the planner has its own limit


async def _metric(org: str, user: str, question: str, outcome: str, started: float, usage: list, **extra) -> None:
    """One row per question for the clarify, disagreement, retry and out-of-scope rates, and for cost and time."""
    try:
        await db.col("metrics").insert_one({"id": db.new_id(), "org_id": org, "created_by": user, "created_at": db.now(), "question": question[:200], "outcome": outcome,
                                            "elapsed_ms": int((time.monotonic() - started) * 1000), "input_tokens": sum((u or {}).get("input_tokens", 0) for u in usage),
                                            "output_tokens": sum((u or {}).get("output_tokens", 0) for u in usage), **extra})
    except Exception:
        log.exception("metric not saved")


async def try_answer(question: str, mode: str, user, fiscal_start: int, store, base: dict, last: list | None = None) -> dict | None:
    org, started = user.org_id, time.monotonic()
    tz = ((await OrgDB(org).find_one("organizations", None, {"timezone": 1})) or {}).get("timezone") or DEFAULT_TZ
    now, tz = clock(tz)
    periods_mod.set_start(fiscal_start)
    gone = await s3cat.missing(org, question) or await dqform.unknown_names(org, question) or await dqform.none_of_these(org, question)
    if gone:
        row = await store(org, {**base, "found": False, "status": "not_found", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": gone, "choices": [],
                                "internal_data": {"path": "quantity", "outcome": "scope3_category_missing"}, "ai": None}, user.email)
        await _metric(org, user.email, question, "scope3_category_missing", started, [], answer_id=row["id"])
        return row
    bio = await baseyear.answer(org, question, now) or await biogenic.answer(org, question, now.date(), now) or await peers_answer.answer(org, user.org_name, question, now.date(), now)
    if bio:
        bio.pop("record_ids", None)
        row = await store(org, {**base, **bio, "ai": None}, user.email)
        await _metric(org, user.email, question, bio["internal_data"]["outcome"], started, [], answer_id=row["id"])
        return row
    try:
        made = await dqplan.make(question, org, now.date(), fiscal_start, tz, ai.call_json, last, bool(re.search(r"\((?:Data|Item|Measure): ", question)))
    except Exception as exc:      # the planner failed or was too slow: the other readers still try
        log.warning("quantity planner failed: %s", exc)
        await _metric(org, user.email, question, "planner_failed", started, [])
        return None
    for u in made["usage"]:
        await credits.record_ai(org, user.email, "repo_pilot.ask", u, "Planning: " + question[:100], None)
    retries, plan = made.get("retries", 0), made.get("plan")
    if not plan:
        ask = made.get("clarify")
        built = await dqform.build(org, made.get("missing") or [], question) if ask and not ask["choices"] else {"questions": [], "none": None}
        fields = built["questions"]
        if built["none"]:
            row = await store(org, {**base, "found": False, "status": "not_found", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": built["none"], "choices": [],
                                    "internal_data": {"path": "quantity", "outcome": "unknown_item"}, "ai": None}, user.email)
            await _metric(org, user.email, question, "unknown_item", started, made["usage"], retries=retries, answer_id=row["id"])
            return row
        if fields:
            row = await store(org, {**base, "found": False, "status": "needs_input", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": "A few details will help me answer this.",
                                    "choices": [], "form": fields, "internal_data": {"path": "quantity", "outcome": "form"}, "ai": None}, user.email)
            await _metric(org, user.email, question, "form", started, made["usage"], retries=retries, answer_id=row["id"])
            return row
        if not ask:
            await _metric(org, user.email, question, "out_of_scope", started, made["usage"], retries=retries)
            return None
        row = await store(org, {**base, "found": False, "status": "needs_choice", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": ask["message"], "choices": ask["choices"],
                                "internal_data": {"path": "quantity", "outcome": "clarify"}, "ai": None}, user.email)
        await _metric(org, user.email, question, "clarify", started, made["usage"], retries=retries, answer_id=row["id"])
        return row
    days = re.search(r"\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?!\d)", question, re.I)
    fixes = dqplan.align_periods(question, plan, periods_mod.parse, fiscal_start, now.date(), last)
    if days:
        fixes.append("SustainRepo stores data by month, so whole months are used, not the exact days you named.")
    try:
        result, usage = await compute(question, mode, org, plan["queries"], now, fiscal_start, fixes)
    except Exception:      # a fault in the new path must never leave the user without an answer: the other readers try
        log.exception("quantity path failed")
        await _metric(org, user.email, question, "path_failed", started, made["usage"], retries=retries)
        return None
    return await save(question, user, store, base, plan["queries"], result, usage, made["usage"], retries, started, made["raw"])


def clock(tz: str | None) -> tuple[datetime, str]:
    try:
        return datetime.now(ZoneInfo(tz or DEFAULT_TZ)), tz or DEFAULT_TZ
    except Exception:
        return datetime.now(ZoneInfo(DEFAULT_TZ)), DEFAULT_TZ


async def compute(question: str, mode: str, org: str, queries: list[dict], now: datetime, fiscal_start: int, extra: list[str] | None = None) -> tuple[dict, list]:
    """Records, figures and words for checked queries, and the chips for the answer."""
    runs = [await dqrun.run(org, q, now.date()) for q in queries]
    result, usage = await asyncio.wait_for(speak.answer(question, runs, ai.call_json, mode, now, extra), ANSWER_SECONDS)
    return {**result, "chips": await dqchips.build(org, queries, fiscal_start, now.date())}, usage


async def save(question: str, user, store, base: dict, queries: list[dict], result: dict, usage: list, usage_before: list, retries: int, started: float, raw: list | None) -> dict:
    org = user.org_id
    unsure = [e["name"] for q in queries for e in q["facilities"] + q["sources"] if e["confidence"] != "high" and not e["exact"]]
    meta = {"path": "quantity", "outcome": "answered" if result["found"] else "no_data", "operations": [q["operation"] for q in queries], "datasets": [q["dataset"] for q in queries],
            "interpretation": result["interpretation"], "unsure_entities": unsure, "raw_queries": raw, "plan": queries, "text_by_code": result.pop("text_by_code", False)}
    row = await store(org, {**base, **result, "internal_data": meta, "ai": usage[-1] if usage else None}, user.email)
    event = await credits.record_ai(org, user.email, "repo_pilot.ask", usage[-1] if usage else None, question, row["id"])
    await _metric(org, user.email, question, meta["outcome"] if raw is not None else "chip_edit", started, [*usage_before, *usage], retries=retries, answer_id=row["id"], unsure=bool(unsure), text_by_code=meta["text_by_code"])
    return {**row, "credits": event["credits"] if event else 0}
