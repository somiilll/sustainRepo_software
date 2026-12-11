"""REST API of the Repo-Pilot add-on. Everything is scoped to the caller's organisation."""
from __future__ import annotations

import asyncio
import time
import re
import shutil

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field

from ..adapters.base import get_adapter
from ..ai import client as ai
from ..core import blobs, credits, db, retention
from ..core.auth import User, assert_access, current_user, require_access, require_role
from ..core.config import settings
from ..engine import answer as answer_mod
from ..engine import evidence
from ..engine import appdata, ingest, proof
from ..engine import appdata_more as more
from ..engine import appdata_ops as ops
from ..engine import appdata_org as org_mod
from ..engine import calc, fields as fields_mod, figures as figures_mod, names as names_mod, periods as periods_mod
from ..engine.dq import chips as quantity_chips
from ..engine.dq import form as quantity_form
from ..engine.dq import flow as quantity_flow
from ..engine.dq import plan as quantity_plan
from ..engine.scoped import OrgDB
from ..engine.search import Index
from .access import can_see

router = APIRouter(prefix="/api/pilot")


# ---------- documents ----------

@router.post("/documents")
async def upload_document(background: BackgroundTasks, file: UploadFile = File(...),
                          feature: str = Query("repo_pilot", pattern="^(repo_pilot|peer_benchmarking)$"),
                          user: User = Depends(require_role("editor"))):
    await assert_access(user.org_id, "repo_pilot.data_retrieval" if feature == "repo_pilot" else "peer_benchmarking")
    await credits.require(user.org_id)
    data = await file.read()
    if not data.startswith(b"%PDF"):
        raise HTTPException(415, "Only PDF files are supported in this version")
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File is larger than {settings.max_upload_mb} MB")
    digest = ingest.sha256(data)
    same = await db.list_docs("documents", user.org_id, {"sha256": digest})
    if same and same[0]["status"] != "failed":
        return {**same[0], "duplicate": True}     # same file again: no second read, no second charge
    doc = await db.insert_doc("documents", user.org_id, {
        "feature": feature, "title": (file.filename or "document.pdf").rsplit(".", 1)[0], "filename": file.filename,
        "sha256": digest, "size_bytes": len(data), "status": "processing",
        "reader": "llamaparse" if settings.llama_cloud_api_key else "text_layer", "reader_tier": settings.reader_tier,
    }, user.email)
    folder = ingest.doc_dir(user.org_id, doc["id"])
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "source.pdf").write_bytes(data)
    await asyncio.to_thread(blobs.push, folder / "source.pdf")
    background.add_task(ingest.ingest, user.org_id, doc["id"], user.email)
    return doc


async def _with_peers(org_id: str, docs: list[dict]) -> list[dict]:
    """Each document, plus `peers`: the peer companies that use it (empty for the organisation's own documents)."""
    links: dict[str, list[dict]] = {}
    async for c in db.col("peer_companies").find({"org_id": org_id}):
        links.setdefault(c["doc_id"], []).append({"id": c["id"], "name": c["name"], "fy": c["fy"]})
    return [{**d, "peers": links.get(d["id"], [])} for d in docs]


@router.get("/documents")
async def list_documents(user: User = Depends(current_user)):
    return await _with_peers(user.org_id, await db.list_docs("documents", user.org_id))


@router.get("/documents/{doc_id}")
async def get_document(doc_id: str, user: User = Depends(current_user)):
    doc = await db.get_doc("documents", user.org_id, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    return (await _with_peers(user.org_id, [doc]))[0]


@router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str, user: User = Depends(require_role("editor"))):
    if not await db.delete_doc("documents", user.org_id, doc_id, user.email):
        raise HTTPException(404, "Document not found")
    await db.col("passages").delete_many({"org_id": user.org_id, "doc_id": doc_id})
    shutil.rmtree(ingest.doc_dir(user.org_id, doc_id), ignore_errors=True)
    await asyncio.to_thread(blobs.remove_folder, ingest.doc_dir(user.org_id, doc_id))
    return {"deleted": True}   # past answers keep their text and sources; their page images are gone


@router.get("/documents/{doc_id}/pages/{page}/image")
async def page_image(doc_id: str, page: int, user: User = Depends(current_user)):
    doc = await db.get_doc("documents", user.org_id, doc_id)
    if not doc or not (1 <= page <= (doc.get("pages") or 0)):
        raise HTTPException(404, "Page not found")
    png = await asyncio.to_thread(proof.render, ingest.pdf_path(user.org_id, doc_id), page, [])
    return Response(png, media_type="image/png")


# ---------- questions ----------

class Ask(BaseModel):
    question: str = Field(min_length=3, max_length=2000)
    doc_ids: list[str] | None = None          # search exactly these documents (peer reports included if named)
    include_app_data: bool = True
    period: str | None = Field(default=None, max_length=120)      # a period picked from a clarifying question, used instead of reading one from the words
    mode: str = Field(default="standard", pattern="^(standard|deep)$")   # reasoning depth: Standard or Deep
    previous_id: str | None = Field(default=None, max_length=40)      # the answer just before this one in the same chat, so "and for Fac2?" keeps the last plan
    session_id: str | None = Field(default=None, max_length=60)      # the chat this question belongs to; History groups by it
    details: list[dict] | None = Field(default=None, max_length=4)      # the answers of the details form: [{key, value}], joined to the question once
    include_peers: bool = False               # with no doc_ids: also search peer reports, not only the organisation's own


async def _fiscal_start(org_id: str) -> int:
    """First month of the organisation's reporting year, from its details: financial year starts in April, calendar year in January."""
    org = await OrgDB(org_id).find_one("organizations", None, {"reporting_year_type": 1})
    return 1 if (org or {}).get("reporting_year_type") == "calendar_year" else 4


async def _soft(plan: dict, name: str, terms: list[str], run) -> list[dict]:
    """A subject filter never empties the whole answer: when nothing at all matches the words, each chosen data set shows all its records and says so."""
    found = await run(terms)
    if found or not terms or not plan.get("show_all"):
        return found
    found = await run([])
    for f in found:
        f["text"] = f"(No {name} record matches '{', '.join(terms)}', so all {name} records are shown.) " + f["text"]
    if found:
        plan["trace"]["dropped_filters"].append({"dataset": name, "terms": terms})
    return found


async def _facts_for(user: User, plan: dict, terms: list[str], token: str | None, fy: str | None, window: tuple[str, str] | None, label: str = "") -> list[dict]:
    """Everything SustainRepo holds on the question for one financial year, or one window of months; with neither, for all years."""
    plan["show_all"] = False
    facts = await _facts_pass(user, plan, terms, token, fy, window, label)
    if terms and not [f for f in facts if not f["id"].startswith(("r:calc:", "r:resp:"))]:
        plan["show_all"] = True
        facts = await _facts_pass(user, plan, terms, token, fy, window, label)
    return facts


async def _facts_pass(user: User, plan: dict, terms: list[str], token: str | None, fy: str | None, window: tuple[str, str] | None, label: str) -> list[dict]:
    facts = []
    domains, history = plan["domains"], plan["history"]
    if {"ghg", "energy"} & set(domains):
        rows = await get_adapter().ghg_records(user.org_id, token)
        if window:
            rows = [r for r in rows if window[0] <= r["period"] <= window[1]]
        want = plan.get("filters") or {}
        rows = [r for r in rows if (not want.get("facility") or r["facility"] in want["facility"]) and (not want.get("scope") or r["scope"] in want["scope"])]
        rowed = []
        if "ghg" in domains:
            rowed += [f for f in appdata.ghg_facts(rows) if not fy or f["filters"]["fy"] == fy]
        rowed += more.fuel_facts(rows, terms, fy)
        for f in rowed:
            if window:
                f["text"] = f["text"].rstrip(".") + f", {label} only."
        facts += rowed
    names = await more.user_names(user.org_id)
    org = user.org_id
    if "targets" in domains:
        facts += await _soft(plan, "targets", terms, lambda t: ops.target_facts(org, t, fy, names, history))
    if "approvals" in domains:
        facts += await _soft(plan, "approvals", terms, lambda t: ops.approval_facts(org, t, fy, names))
    if "assignments" in domains:
        facts += await _soft(plan, "assignments", terms, lambda t: ops.assignment_facts(org, t, fy, names, history))
    if "evidence" in domains:
        facts += await _soft(plan, "evidence", terms, lambda t: ops.evidence_facts(org, t, fy, names))
    if "calculation" in domains:
        facts += await ops.calculation_facts(org, terms)
    if "organization" in domains:
        facts += await org_mod.organization_facts(org)
    if "facilities" in domains:
        facts += await _soft(plan, "facilities", terms, lambda t: org_mod.facility_facts(org, t))
    if "base_year" in domains:
        facts += await org_mod.base_year_facts(org, history)
    if "sinks" in domains:
        facts += await org_mod.sink_facts(org, terms)
    if "sbti" in domains:
        facts += await org_mod.sbti_facts(org)
    if "reporting_progress" in domains:
        facts += await org_mod.progress_facts(org, fy)
    for section in ("social", "governance", "environment"):
        if section in domains or (section == "environment" and {"energy", "water", "waste"} & set(domains)):
            facts += await _soft(plan, section, terms, lambda t, section=section: more.record_facts(org, section, t, fy, names, window))
    facts += await more.response_facts(org, [*terms, *plan.get("subject", [])], fy, strict="responses" not in domains)
    if history:
        facts += await _soft(plan, "history", terms, lambda t: more.history_facts(org, t, fy, names))
    if fy or not window:
        facts += await appdata.kpi_facts(get_adapter(), user.org_id, domains, fy or appdata.current_fy(), token)
    return facts


def _dated(facts: list[dict], plan: dict | None = None) -> list[dict]:
    """Facts that belong to a year. Questionnaire answers found only by a loose match do not count when the question did not ask for them."""
    return [f for f in facts if (f.get("filters") or {}).get("fy") and (plan is None or "responses" in plan["domains"] or not f["id"].startswith("r:resp:"))]


async def _by_period(user: User, body: Ask, plan: dict, terms: list[str], token: str | None) -> list[dict]:
    """Facts for the period named in the question (any style), or a question back when the period is unclear or has no data."""
    periods, alt = periods_mod.parse(body.period or body.question)
    plan["periods"] = [p["label"] for p in periods]
    plan["fy"] = periods[0]["fy"] if len(periods) == 1 and periods[0]["kind"] == "fy" else None
    if not periods:
        return await _facts_for(user, plan, terms, token, None, None)
    if alt:      # a single year such as FY 2025 could be FY 2024-2025 or FY 2025-2026: use the one that has data, ask when both do
        got = {fy: await _facts_for(user, plan, terms, token, fy, None) for fy in alt}
        have = [fy for fy, fs in got.items() if _dated(fs, plan)]
        if len(have) == 2:
            plan["clarify"] = {"message": "That year could mean two financial years, and SustainRepo has data for both. Which one do you mean?",
                               "choices": [{"label": fy, "period": fy} for fy in have]}
            return []
        if have:
            plan["periods"], plan["fy"] = [have[0]], have[0]
            return got[have[0]]
        periods = [{"kind": "fy", "label": fy, "fy": fy} for fy in alt]
    facts = []
    for pr in periods:
        window = (pr["start"], pr["end"]) if pr["kind"] != "fy" and pr.get("start") else None
        facts += await _facts_for(user, plan, terms, token, None if pr["kind"] == "cy" else pr["fy"], window, pr["label"])
    if _dated(facts, plan) or not plan["domains"]:
        return facts
    others = _dated(await _facts_for(user, plan, terms, token, None, None), plan)
    years = sorted({f["filters"]["fy"] for f in others})
    if years:
        plan["clarify"] = {"message": f"SustainRepo has no data on this for {', '.join(p['label'] for p in periods)}. It does have data for {', '.join(years[:6])}. Which period would you like?",
                           "choices": [{"label": y, "period": y} for y in years[:6]]}
        return []
    return facts


async def _candidates(user: User, body: Ask, token: str | None = None) -> tuple[list[dict], dict]:
    docs = {d["id"]: d for d in await _with_peers(user.org_id, await db.list_docs("documents", user.org_id, {"status": "ready"}))}
    if body.include_app_data:      # SustainRepo data switched on: answer from the app's own records only, never from uploaded files
        wanted = []
    elif body.doc_ids:
        wanted = [i for i in body.doc_ids if i in docs]
    else:      # nothing ticked: the organisation's own documents, plus peer reports only when asked for
        wanted = [i for i, d in docs.items() if body.include_peers or not d["peers"]]
    found = []
    if wanted:
        cur = db.col("passages").find({"org_id": user.org_id, "doc_id": {"$in": wanted}})
        found = [db.clean(p) async for p in cur]
        for p in found:
            p["doc_title"] = docs[p["doc_id"]]["title"]
    plan = {"domains": [], "fy": None, "wants_evidence": False}
    if body.include_app_data:
        plan = appdata.route(body.question)
        periods_mod.set_start(await _fiscal_start(user.org_id))
        words = list(plan["domains"])
        terms, planned, calcs, trace = more.terms_of(body.question), [], [], {}
        try:      # a small AI step always plans the question as typed filters over the organisation's real names; the word lists are only a safety net added to its choice
            routed, usage = await names_mod.plan(body.question, user.org_id, ai.call_json)
            if usage:
                await credits.record_ai(user.org_id, user.email, "repo_pilot.ask", usage, "Planning: " + body.question[:100], None)
            planned, terms, calcs = routed["datasets"], routed["terms"], routed["calculations"]
            plan["domains"] = [*planned, *[d for d in words if d not in planned]]
            plan.update({"planned_history": routed["history"], "filters": {"facility": routed["facility"], "scope": routed["scope"]}, "subject": routed["subject"], "alias_candidates": routed["aliases"]})
            trace = {"group_by": routed["group_by"], "unresolved": routed["dropped"], "aliases": routed["aliases"], "net_added": [d for d in words if d not in planned]}
        except ai.AIUnavailable:
            pass
        plan["trace"] = {"from_planner": planned, "from_words": words, "terms": terms, "calculations": calcs, "dropped_filters": [], **trace}
        plan["terms"], plan["history"] = terms, more.wants_history(body.question) or plan.get("planned_history", False) or "history" in plan["domains"]
        plan["calcs"] = calcs
        facts = await _by_period(user, body, plan, terms, token)
        if "targets" in plan["domains"]:
            ids = [i for f in facts if f["id"].startswith("r:target:") for i in f["record_ids"]]
            facts += await calc.target_progress_facts(user.org_id, list(dict.fromkeys(ids)))
        facts += calc.period_changes(facts)
        facts += calc.unavailable(plan["calcs"], facts)
        for f in facts:
            f["wants_evidence"] = plan["wants_evidence"]
        found += facts
    return found, plan


async def _store_answer(org_id: str, data: dict, user: str) -> dict:
    return await db.insert_doc("answers", org_id, data, user)


MAX_RECORD_FACTS = 150      # up to this many SustainRepo facts are all shown to the answer; more than this are cut and the answer is told


COVERAGE = ", ".join(k.replace("_", " ") for k in more.DATASETS)


def _ranked_then_rest(ranked: list[tuple[dict, float]], candidates: list[dict]) -> list[dict]:
    """Ranking only orders the facts the readers built; a fact that shares no word with the question still stays."""
    first = [p for p, _ in ranked]
    seen = {p["id"] for p in first}
    return first + [c for c in candidates if c["id"] not in seen]


def pick_passages(ranked: list[tuple[dict, float]], top_k: int) -> list[dict]:
    """The top_k best passages, plus further SustainRepo record totals that score close to the best one.

    Record totals are one line each and come in families (per scope, per facility). Cutting a family
    off at top_k would hide, say, the Scope 3 total while showing Scope 1 and 2.
    """
    shown = [p for p, _ in ranked[:top_k]]
    best = next((score for p, score in ranked if p["kind"] == "record"), None)
    if best is not None:
        for p, score in ranked[top_k:]:
            if sum(1 for x in shown if x["kind"] == "record") >= MAX_RECORD_FACTS:
                break
            if p["kind"] == "record" and score >= 0.6 * best:
                shown.append(p)
    return shown


@router.post("/ask", dependencies=[Depends(require_access("repo_pilot"))])
async def ask(body: Ask, user: User = Depends(current_user)):
    """One question of a chat session: the answer is saved with the session it belongs to."""
    row = await _ask_inner(body, user)
    if body.session_id and isinstance(row, dict) and row.get("id") and not row.get("session_id"):
        await db.update_doc("answers", user.org_id, row["id"], {"session_id": body.session_id}, user.email)
        row = {**row, "session_id": body.session_id}
    return row


async def _ask_inner(body: Ask, user: User):
    await assert_access(user.org_id, "repo_pilot.internal_data_ai" if body.include_app_data else "repo_pilot.data_retrieval")
    await credits.require(user.org_id)
    retention.purge_daily()
    if (body.period or "").startswith("alias:"):      # the user confirmed that a word in the question is another name for one of their real names
        word, _, canonical = body.period[6:].partition("=")
        known = {v["name"] for v in (await quantity_plan.context(user.org_id))["handles"].values()}
        if not word.strip() or canonical not in known:
            raise HTTPException(400, "That name is not in your data")
        await names_mod.confirm(user.org_id, word, canonical, user.email)
        body.period = None
    elif body.period:
        body.question = periods_mod.reword(body.question, body.period)
    if body.details:
        body.question = quantity_form.join(body.question, body.details)[:2000]
    last = None
    if body.previous_id:
        prev = await db.get_doc("answers", user.org_id, body.previous_id)
        last = ((prev or {}).get("internal_data") or {}).get("raw_queries") if prev and can_see(prev, user) else None
    if body.include_app_data:      # quantity questions (totals, changes, shares, ranks) are answered by code from the records; anything else goes on to the other readers
        quick = await quantity_flow.try_answer(body.question, body.mode, user, await _fiscal_start(user.org_id), _store_answer,
                                               {"question": body.question, "title": body.question[:120], "doc_ids": body.doc_ids, "include_app_data": True, "include_peers": body.include_peers, "mode": body.mode, "passages_shown": []}, last)
        if quick:
            return quick
    candidates, plan = await _candidates(user, body)
    ranked = Index(candidates).search(body.question, 60)
    shown = _ranked_then_rest(ranked, candidates)[:MAX_RECORD_FACTS] if body.include_app_data and candidates else pick_passages(ranked, settings.top_k)
    cut = max(len(candidates) - len(shown), 0) if body.include_app_data else 0
    asked_words = set(re.findall(r"[a-z0-9]+", body.question.lower()))
    extra = [t for t in (plan.get("trace") or {}).get("terms", []) if t not in asked_words]
    if plan.get("trace"):
        plan["trace"].update({"facts_built": len(candidates), "facts_shown": len(shown), "partial": bool(cut)})
    base = {"question": body.question, "title": body.question[:120], "doc_ids": body.doc_ids,
            "include_app_data": body.include_app_data, "internal_data": plan, "include_peers": body.include_peers, "mode": body.mode, "passages_shown": [p["id"] for p in shown]}
    if plan.get("clarify"):
        c = plan.pop("clarify")
        result = {"found": False, "status": "needs_choice", "blocks": [], "sources": [], "summary_unverified_numbers": [], "summary": c["message"], "choices": c["choices"]}
        return await _store_answer(user.org_id, {**base, **result, "ai": None}, user.email)
    if not shown:
        result = {"found": False, "status": "not_found", "blocks": [], "sources": [], "summary_unverified_numbers": [],
                  "summary": (f"No SustainRepo data matches this question. SustainRepo data covers: {COVERAGE}; "
                              "documents are not searched while SustainRepo data is on. Switch it off to search your documents.") if body.include_app_data
                  else "Nothing in your documents matches this question."}
        return await _store_answer(user.org_id, {**base, **result, "ai": None}, user.email)
    try:
        tagged, values = figures_mod.tag_passages(shown)
        raw, usage = await ai.call_json(answer_mod.SYSTEM, answer_mod.present(body.question + (f"\n(The planner also searched for these names: {', '.join(extra)}. If you use a fact found under one of them, say in the answer that it was matched by name.)" if extra else "")
        + (f"\n(Only the {len(shown)} most relevant of {len(candidates)} SustainRepo facts are shown. If the answer needs all of them, say that it is partial.)" if cut else ""), tagged), answer_mod.SCHEMA, mode=body.mode, feature="ask")
    except ai.AIUnavailable as exc:
        # No AI answer: hand back the passages themselves so the user can still read the sources.
        result = {"found": False, "status": "ai_unavailable", "summary": str(exc), "blocks": [],
                  "summary_unverified_numbers": [],
                  "sources": [{"kind": p["kind"], "passage_id": p["id"], "status": "not_checked", "quote": "",
                               "evidence": p["text"][:600], "doc_id": p.get("doc_id"), "doc_title": p.get("doc_title"),
                               "page": p.get("page"), "boxes": p.get("boxes") or [], "support_boxes": []} for p in shown]}
        return await _store_answer(user.org_id, {**base, **result, "ai": None}, user.email)

    def words(doc_id: str, page: int) -> list[dict]:
        return ingest.page_words(user.org_id, doc_id, page)

    raw, typed, bad = figures_mod.render(raw, values)
    result = await asyncio.to_thread(answer_mod.check_answer, raw, shown, words)
    result["partial"] = bool(cut)
    if (typed or bad) and result["found"]:
        result["status"] = "check"
        result["notes"] = [*result["notes"], "Some figures were typed by the AI instead of copied by the system: " + ", ".join(typed or bad) + "."]
    row = await _store_answer(user.org_id, {**base, **result, "ai": usage}, user.email)
    event = await credits.record_ai(user.org_id, user.email, "repo_pilot.ask", usage, body.question, row["id"])
    return {**row, "credits": event["credits"] if event else 0}


class ChipChange(BaseModel):
    query_index: int = Field(default=0, ge=0, le=2)
    key: str = Field(max_length=20)
    value: str = Field(default="", max_length=120)


class ChipEdit(BaseModel):
    answer_id: str = Field(max_length=40)
    changes: list[ChipChange] = Field(min_length=1, max_length=12)      # every chip the user changed; the question runs once with all of them


@router.post("/ask/chip", dependencies=[Depends(require_access("repo_pilot"))])
async def edit_chip(body: ChipEdit, user: User = Depends(current_user)):
    """The user changed one or more chips of an answer and pressed Run. Code edits the plan and runs it once; the planner is not called."""
    await assert_access(user.org_id, "repo_pilot.internal_data_ai")
    await credits.require(user.org_id)
    prev = await db.get_doc("answers", user.org_id, body.answer_id)
    queries = ((prev or {}).get("internal_data") or {}).get("plan")
    if not prev or not can_see(prev, user) or not queries or any(c.query_index >= len(queries) for c in body.changes):
        raise HTTPException(404, "Answer not found")
    start = await _fiscal_start(user.org_id)
    tz = ((await OrgDB(user.org_id).find_one("organizations", None, {"timezone": 1})) or {}).get("timezone")
    now, _ = quantity_flow.clock(tz)
    try:
        edited = queries
        for c in body.changes:
            edited = await quantity_chips.apply(user.org_id, edited, c.query_index, c.key, c.value, start, now.date())
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    started = time.monotonic()
    result, usage = await quantity_flow.compute(prev["question"], prev.get("mode") or "standard", user.org_id, edited, now, start)
    base = {"question": prev["question"], "title": prev["question"][:100] + " (edited)", "doc_ids": None, "include_app_data": True, "include_peers": False, "mode": prev.get("mode") or "standard", "passages_shown": []}
    row = await quantity_flow.save(prev["question"], user, _store_answer, base, edited, result, usage, [], 0, started, None)
    if isinstance(row, dict) and row.get("id") and prev.get("session_id"):
        await db.update_doc("answers", user.org_id, row["id"], {"session_id": prev["session_id"]}, user.email)
        row = {**row, "session_id": prev["session_id"]}
    return row


# ---------- feedback, aliases, metrics ----------

class Feedback(BaseModel):
    verdict: str = Field(pattern="^(correct|wrong)$")
    comment: str | None = Field(default=None, max_length=1000)


@router.post("/answers/{answer_id}/feedback", dependencies=[Depends(require_access("repo_pilot"))])
async def give_feedback(answer_id: str, body: Feedback, user: User = Depends(current_user)):
    """The user marks an answer Correct or Wrong. Wrong answers are collected for the evaluation set."""
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user):
        raise HTTPException(404, "Answer not found")
    await db.update_doc("answers", user.org_id, answer_id, {"feedback": {"verdict": body.verdict, "comment": body.comment, "by": user.email, "at": db.now()}}, user.email)
    return {"verdict": body.verdict}


@router.get("/feedback/wrong", dependencies=[Depends(require_access("repo_pilot"))])
async def wrong_answers(user: User = Depends(require_role())):
    """Questions marked Wrong, with the plan that was used, for adding to the evaluation set."""
    rows = await db.list_docs("answers", user.org_id, {"feedback.verdict": "wrong"})
    return [{"id": r["id"], "question": r["question"], "comment": r["feedback"].get("comment"), "by": r["feedback"].get("by"), "plan": (r.get("internal_data") or {}).get("raw_queries"), "summary": r.get("summary")} for r in rows]


@router.get("/aliases", dependencies=[Depends(require_access("repo_pilot"))])
async def list_aliases(user: User = Depends(require_role())):
    return [a async for a in OrgDB(user.org_id).find("pilot_aliases")]


@router.delete("/aliases/{alias}", dependencies=[Depends(require_access("repo_pilot"))])
async def remove_alias(alias: str, user: User = Depends(require_role())):
    """Undo a saved alias."""
    gone = await db.col("aliases").delete_one({"org_id": user.org_id, "alias": alias.strip().lower()})
    names_mod._CACHE.pop(user.org_id, None)
    if not gone.deleted_count:
        raise HTTPException(404, "Alias not found")
    return {"deleted": True}


@router.get("/metrics", dependencies=[Depends(require_access("repo_pilot"))])
async def metrics(user: User = Depends(require_role())):
    """Rates for the questions of this organisation: clarify, disagreement, retry, out-of-scope, Wrong, and average time and tokens."""
    rows = await db.list_docs("metrics", user.org_id)
    n = len(rows) or 1
    rate = lambda f: round(sum(1 for r in rows if f(r)) / n, 3)
    answers = await db.list_docs("answers", user.org_id, {"feedback": {"$exists": True}})
    return {"questions": len(rows), "clarify_rate": rate(lambda r: r["outcome"] == "clarify"), "disagreement_rate": rate(lambda r: r["outcome"] == "period_disagreement"),
            "retry_rate": rate(lambda r: r.get("retries")), "out_of_scope_rate": rate(lambda r: r["outcome"] == "out_of_scope"), "path_failed_rate": rate(lambda r: r["outcome"] in ("path_failed", "planner_failed")),
            "text_by_code_rate": rate(lambda r: r.get("text_by_code")), "answered_while_unsure_rate": rate(lambda r: r.get("unsure")),
            "wrong_rate": round(sum(1 for a in answers if a["feedback"]["verdict"] == "wrong") / (len(answers) or 1), 3), "feedback_count": len(answers),
            "avg_seconds": round(sum(r["elapsed_ms"] for r in rows) / n / 1000, 1), "avg_tokens": round(sum(r.get("input_tokens", 0) + r.get("output_tokens", 0) for r in rows) / n)}


# ---------- credits ----------

@router.get("/usage")
async def usage_summary(user: User = Depends(current_user)):
    return await credits.summary(user.org_id)


RECORD_COLLECTIONS = {"emission": "emission_records", "environment": "environment_records"}


@router.get("/record", dependencies=[Depends(require_access("repo_pilot"))])
async def one_record(col: str = Query(max_length=20), id: str = Query(max_length=60), user: User = Depends(current_user)):
    """The stored fields of one record that an answer cites. Only records of the caller's organisation are readable."""
    if col not in RECORD_COLLECTIONS:
        raise HTTPException(400, "Unknown record type.")
    rec = await OrgDB(user.org_id).find_one(RECORD_COLLECTIONS[col], {"id": id})
    if not rec:
        raise HTTPException(404, "Record not found.")
    pairs = [p.split(": ", 1) for p in fields_mod.flat(rec, skip={"organization_id", "facility_id"}, limit=300)]
    facility = await OrgDB(user.org_id).find_one("facilities", {"id": rec.get("facility_id")}, {"name": 1}) if rec.get("facility_id") else None
    rows = ([{"label": "facility", "value": facility["name"]}] if facility else []) + [{"label": a, "value": b} for a, b in pairs if len(a) < 80][:45]
    return {"id": id, "col": col, "fields": rows}


@router.get("/answers", dependencies=[Depends(require_access("repo_pilot"))])
async def list_answers(deleted: bool = False, user: User = Depends(current_user)):
    """History. Administrators see the whole organisation's questions; everyone else sees their own.

    `deleted=true` (administrators only) lists the chats people deleted, which are kept for audit.
    """
    if deleted and user.role != "admin":
        raise HTTPException(403, "Only administrators can see deleted chats")
    rows = [r for r in await db.list_docs("answers", user.org_id, sort="created_at")
            if (user.role == "admin" or r.get("created_by") == user.email) and bool(r.get("deleted_at")) == deleted]
    return [{**{k: r.get(k) for k in ("id", "question", "summary", "status", "found", "created_by", "created_at", "deleted_at", "deleted_by")},
             "title": r.get("title") or r["question"][:120], "pinned": bool(r.get("pinned"))} for r in rows]


class Edit(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    pinned: bool | None = None


def _sid(r: dict) -> str:
    return r.get("session_id") or r["id"]


async def _session_rows(user: User, sid: str, deleted: bool = False) -> list[dict]:
    rows = await db.list_docs("answers", user.org_id, sort="created_at")
    return [r for r in rows if _sid(r) == sid and (user.role == "admin" or r.get("created_by") == user.email) and bool(r.get("deleted_at")) == deleted]


@router.get("/sessions", dependencies=[Depends(require_access("repo_pilot"))])
async def list_sessions(deleted: bool = False, user: User = Depends(current_user)):
    """History as chat sessions, each holding its questions. Administrators see the whole organisation; everyone else sees their own."""
    if deleted and user.role != "admin":
        raise HTTPException(403, "Only administrators can see deleted chats")
    rows = [r for r in await db.list_docs("answers", user.org_id, sort="created_at")
            if (user.role == "admin" or r.get("created_by") == user.email) and bool(r.get("deleted_at")) == deleted]
    grouped: dict = {}
    for r in rows:
        grouped.setdefault(_sid(r), []).append(r)
    out = []
    for sid, items in grouped.items():
        first, last = items[0], items[-1]
        out.append({"id": sid, "title": first.get("title") or first["question"][:120], "pinned": any(i.get("pinned") for i in items), "created_by": first["created_by"], "created_at": first["created_at"],
                    "updated_at": last["created_at"], "deleted_at": last.get("deleted_at"), "deleted_by": last.get("deleted_by"), "last_answer_id": last["id"],
                    "questions": [{"id": i["id"], "question": i["question"], "status": i.get("status"), "found": i.get("found"), "created_at": i["created_at"]} for i in items]})
    return sorted(out, key=lambda s: s["updated_at"], reverse=True)


@router.get("/sessions/{sid}", dependencies=[Depends(require_access("repo_pilot"))])
async def get_session(sid: str, user: User = Depends(current_user)):
    """Every question of one chat, in the order asked."""
    rows = await _session_rows(user, sid)
    if not rows:
        raise HTTPException(404, "Chat not found")
    return {"id": sid, "answers": [{**r, "title": r.get("title") or r["question"][:120]} for r in rows]}


@router.patch("/sessions/{sid}", dependencies=[Depends(require_access("repo_pilot"))])
async def edit_session(sid: str, body: Edit, user: User = Depends(current_user)):
    """Rename a chat (the name is kept on its first question) and/or pin it to the top of History."""
    rows = await _session_rows(user, sid)
    if not rows:
        raise HTTPException(404, "Chat not found")
    if body.title is None and body.pinned is None:
        raise HTTPException(422, "Nothing to change")
    title = " ".join((body.title or "").split())
    if body.title is not None and not title:
        raise HTTPException(400, "The name cannot be empty")
    for n, r in enumerate(rows):
        change = {**({"title": title} if body.title is not None and n == 0 else {}), **({"pinned": body.pinned} if body.pinned is not None else {})}
        if change:
            await db.update_doc("answers", user.org_id, r["id"], change, user.email)
    return {"id": sid}


@router.delete("/sessions/{sid}", dependencies=[Depends(require_access("repo_pilot"))])
async def delete_session(sid: str, user: User = Depends(current_user)):
    """Remove a chat from History. Its questions are kept for the administrators (audit) and can be restored by them."""
    rows = await _session_rows(user, sid)
    if not rows:
        raise HTTPException(404, "Chat not found")
    for r in rows:
        await db.update_doc("answers", user.org_id, r["id"], {"deleted_at": db.now(), "deleted_by": user.email, "pinned": False}, user.email)
    return {"deleted": True}


@router.post("/sessions/{sid}/restore", dependencies=[Depends(require_access("repo_pilot"))])
async def restore_session(sid: str, user: User = Depends(require_role())):
    rows = await _session_rows(user, sid, deleted=True)
    if not rows:
        raise HTTPException(404, "Deleted chat not found")
    for r in rows:
        await db.update_doc("answers", user.org_id, r["id"], {"deleted_at": None, "deleted_by": None}, user.email)
    return {"restored": True}


@router.get("/answers/{answer_id}", dependencies=[Depends(require_access("repo_pilot"))])
async def get_answer(answer_id: str, user: User = Depends(current_user)):
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user):
        raise HTTPException(404, "Answer not found")
    return {**row, "title": row.get("title") or row["question"][:120]}


@router.patch("/answers/{answer_id}", dependencies=[Depends(require_access("repo_pilot"))])
async def edit_answer(answer_id: str, body: Edit, user: User = Depends(current_user)):
    """Rename a chat and/or pin it to the top of History. The question and answer are not changed."""
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user):
        raise HTTPException(404, "Answer not found")
    if body.title is None and body.pinned is None:
        raise HTTPException(422, "Nothing to change")
    change: dict = {}
    if body.title is not None:
        title = " ".join(body.title.split())
        if not title:
            raise HTTPException(400, "The name cannot be empty")
        change["title"] = title
    if body.pinned is not None:
        change["pinned"] = body.pinned
    row = await db.update_doc("answers", user.org_id, answer_id, change, user.email)
    return {"id": answer_id, "title": row.get("title") or row["question"][:120], "pinned": bool(row.get("pinned"))}


@router.delete("/answers/{answer_id}", dependencies=[Depends(require_access("repo_pilot"))])
async def delete_answer(answer_id: str, user: User = Depends(current_user)):
    """Remove a chat from History. It is kept for the administrators (audit) and can be restored by them."""
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user):
        raise HTTPException(404, "Answer not found")
    row = await db.update_doc("answers", user.org_id, answer_id, {"deleted_at": db.now(), "deleted_by": user.email, "pinned": False}, user.email)
    return {"deleted": True}


@router.post("/answers/{answer_id}/restore", dependencies=[Depends(require_access("repo_pilot"))])
async def restore_answer(answer_id: str, user: User = Depends(require_role())):
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not row or not row.get("deleted_at"):
        raise HTTPException(404, "Deleted chat not found")
    row = await db.update_doc("answers", user.org_id, answer_id, {"deleted_at": None, "deleted_by": None}, user.email)
    return {"restored": True}


@router.get("/answers/{answer_id}/sources/image", dependencies=[Depends(require_access("repo_pilot"))])
async def group_image(answer_id: str, ns: str = Query(pattern=r"^\d+(,\d+)*$"), crop: bool = Query(True), user: User = Depends(current_user)):
    """One page screenshot with several cited sources highlighted together (all must be on the same page)."""
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user):
        raise HTTPException(404, "Answer not found")
    numbers = [int(x) for x in ns.split(",")]
    if any(not (1 <= n <= len(row["sources"])) for n in numbers):
        raise HTTPException(404, "Source not found")
    picked = [row["sources"][n - 1] for n in numbers]
    if any(s.get("kind") == "record" or not s.get("doc_id") for s in picked):
        raise HTTPException(404, "These sources are SustainRepo records, not document pages")
    if len({(s["doc_id"], s["page"]) for s in picked}) != 1:
        raise HTTPException(400, "The sources are not all on the same page")
    path = ingest.pdf_path(user.org_id, picked[0]["doc_id"])
    if not path.exists():
        raise HTTPException(410, "The document behind this source was deleted")
    main, support = evidence.group_boxes(row["sources"], numbers)
    png = await asyncio.to_thread(proof.render, path, picked[0]["page"], main, support, crop and bool(main))
    return Response(png, media_type="image/png")


@router.get("/answers/{answer_id}/evidence.pdf", dependencies=[Depends(require_access("repo_pilot"))])
async def evidence_pack(answer_id: str, user: User = Depends(current_user)):
    """The answer as a PDF for audit: answer, charts, every cited page highlighted, checks and file fingerprints."""
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user):
        raise HTTPException(404, "Answer not found")
    docs = {}
    for s in row["sources"]:
        if s.get("doc_id") and s["doc_id"] not in docs:
            d = await db.get_doc("documents", user.org_id, s["doc_id"])
            if d:
                docs[s["doc_id"]] = d

    def build() -> bytes:
        images = {}
        for g in evidence.group_sources(row["sources"]):
            path = ingest.pdf_path(user.org_id, g["doc_id"]) if g["doc_id"] else None
            if path and path.exists():
                main, support = evidence.group_boxes(row["sources"], g["ns"])
                images[g["key"]] = proof.render_sized(path, g["page"], main, support, bool(main))
        return evidence.build_pdf(row, user.org_name, docs, images, user.email, db.now())

    pdf = await asyncio.to_thread(build)
    await db.audit(user.org_id, user.email, "answers", answer_id, "export_evidence_pack", None, None)
    name = "".join(c if c.isalnum() else "-" for c in (row.get("title") or row["question"])[:50]).strip("-").lower() or "answer"
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="evidence-pack-{name}-{answer_id}.pdf"'})


@router.get("/answers/{answer_id}/sources/{n}/image", dependencies=[Depends(require_access("repo_pilot"))])
async def source_image(answer_id: str, n: int, crop: bool = Query(True), user: User = Depends(current_user)):
    """The proof screenshot for source n (1-based) of an answer."""
    row = await db.get_doc("answers", user.org_id, answer_id)
    if not can_see(row, user) or not (1 <= n <= len(row["sources"])):
        raise HTTPException(404, "Source not found")
    src = row["sources"][n - 1]
    if src.get("kind") == "record" or not src.get("doc_id"):
        raise HTTPException(404, "This source is a SustainRepo record, not a document page")
    path = ingest.pdf_path(user.org_id, src["doc_id"])
    if not path.exists():
        raise HTTPException(410, "The document behind this source was deleted")
    png = await asyncio.to_thread(proof.render, path, src["page"], src.get("boxes") or [], src.get("support_boxes") or [],
                                  crop and bool(src.get("boxes")))
    return Response(png, media_type="image/png")
