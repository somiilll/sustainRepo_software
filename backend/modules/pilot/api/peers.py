"""REST API for Peer Benchmarking. Shares the document engine with Repo-Pilot; scoped to the caller's organisation."""
from __future__ import annotations

import asyncio
from functools import partial
import json
import logging

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator

from ..adapters.base import get_adapter
from ..ai import client as ai
from ..core import credits, db
from ..core.auth import User, current_user, require_access, require_role
from ..core.config import settings
from ..engine import ingest, proof
from ..peers import briefing as briefing_mod
from ..peers import briefing_pdf
from ..peers import compare as compare_mod
from ..peers import export as export_mod
from ..peers import extract as extract_mod
from ..peers.catalog import BY_ID, DERIVED, EXTRACTED
from ..peers.units import CANONICAL, to_canonical

router = APIRouter(prefix="/api/peers", dependencies=[Depends(require_access("peer_benchmarking"))])
log = logging.getLogger("pilot.peers")


def _save(company: dict) -> None:
    """Test version: keep a copy on disk so peers survive a restart of the in-memory database."""
    folder = settings.data_dir / company["org_id"] / "_peers"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{company['id']}.json").write_text(json.dumps(company), encoding="utf-8")


async def _update(org_id: str, company_id: str, data: dict, user: str) -> dict:
    row = await db.update_doc("peer_companies", org_id, company_id, data, user)
    _save(row)
    return row


async def _wait_until_read(org_id: str, doc_id: str, limit_s: int = 900) -> None:
    """A peer can be added while its report is still being read. Wait for the reading to finish."""
    for _ in range(limit_s // 2):
        doc = await db.get_doc("documents", org_id, doc_id)
        if not doc:
            raise RuntimeError("The document was deleted")
        if doc["status"] == "ready":
            return
        if doc["status"] == "failed":
            raise RuntimeError(f"The document could not be read: {doc.get('error') or 'unknown error'}")
        await asyncio.sleep(2)
    raise RuntimeError("Reading the document took too long")


async def run_extraction(org_id: str, company_id: str, user: str, only_missing: bool = False, mode: str = "standard") -> None:
    company = await db.get_doc("peer_companies", org_id, company_id)
    try:
        await _wait_until_read(org_id, company["doc_id"])
        existing = company.get("values") or {}
        # "only missing": KPIs never read, or read without a usable result. Verified and confirmed values are never touched.
        only = {k for k in BY_ID if k not in existing or existing[k].get("status") in ("missing", "check")} if only_missing else None
        if only is not None and not only:
            await _update(org_id, company_id, {"status": "ready", "error": None}, user)
            return
        cur = db.col("passages").find({"org_id": org_id, "doc_id": company["doc_id"]})
        passages = [{**db.clean(p), "doc_title": company.get("doc_title") or company["name"]} async for p in cur]
        if not passages:
            raise RuntimeError("The document has no readable passages")
        values, usage = await extract_mod.extract(
            passages, company["name"], company["fy"],
            lambda doc_id, page: ingest.page_words(org_id, doc_id, page), partial(ai.call_json, mode=mode, feature="extract"), only,
            company.get("basis") or "consolidated")
        if only is not None:
            for k, v in values.items():          # a second failed read must not erase the figure the first one found
                if v["status"] == "missing" and (existing.get(k) or {}).get("status") == "check":
                    values[k] = existing[k]
            values = {**existing, **values}      # everything else read before is kept exactly as it was, including reviews
        extract_mod.plausibility(values)
        if usage["calls"] == 0:
            raise RuntimeError(usage["errors"][0] if usage["errors"] else "No KPI tables were found in the document")
        event = await credits.record_ai(org_id, user, "peers.extract", {**usage, "model": ai.model_for(mode, "extract")[0], "mode": mode},
                                        f"{company['name']} {company['fy']}", company_id)
        spent = (event["credits"] if event else 0) + (company.get("credits") or 0 if only is not None else 0)
        other_basis = sum(1 for v in values.values() if v.get("other_basis"))
        await _update(org_id, company_id, {"status": "ready", "values": values, "ai": {**usage, "mode": mode}, "error": None, "credits": round(spent, 2),
                                           "other_basis": other_basis, "basis_confirmed": bool(company.get("basis_confirmed"))}, user)
    except Exception as exc:   # leave a visible status, never a peer stuck on "processing"
        log.exception("peer extraction failed for %s", company_id)
        await _update(org_id, company_id, {"status": "failed", "error": str(exc)[:300]}, user)


@router.get("/kpis")
async def kpis(user: User = Depends(current_user)):
    return {"extracted": [{**k, "unit": CANONICAL[k["kind"]]} for k in EXTRACTED], "derived": DERIVED}


class NewPeer(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    fy: str = Field(pattern=r"^FY \d{4}-(\d{2}|\d{4})$")
    @field_validator("fy")
    @classmethod
    def _long_fy(cls, v: str) -> str:
        return compare_mod.norm_fy(v)
    doc_id: str
    mode: str = Field(default="standard", pattern="^(standard|deep)$")


@router.post("/companies")
async def add_company(body: NewPeer, background: BackgroundTasks, user: User = Depends(require_role("editor"))):
    await credits.require(user.org_id)
    doc = await db.get_doc("documents", user.org_id, body.doc_id)
    if not doc or doc["status"] == "failed":
        raise HTTPException(400, "Choose a document that could be read")
    same = await db.list_docs("peer_companies", user.org_id, {"doc_id": body.doc_id, "fy": body.fy})
    if same:
        raise HTTPException(409, f"{same[0]['name']} already uses this document for {body.fy}")
    row = await db.insert_doc("peer_companies", user.org_id, {
        "name": body.name.strip(), "fy": body.fy, "doc_id": body.doc_id, "doc_title": doc["title"],
        "status": "processing", "values": {}, "source_type": "pdf"}, user.email)
    _save({**row, "org_id": user.org_id})
    background.add_task(run_extraction, user.org_id, row["id"], user.email, False, body.mode)
    return row


@router.get("/companies")
async def list_companies(user: User = Depends(current_user)):
    return await db.list_docs("peer_companies", user.org_id, sort="created_at")


@router.post("/companies/{company_id}/extract")
async def rerun(company_id: str, background: BackgroundTasks, only_missing: bool = False,
                mode: str = Query("standard", pattern="^(standard|deep)$"), user: User = Depends(require_role("editor"))):
    """Read the report again. With only_missing, only KPIs this peer was never read for (added later) are read."""
    await credits.require(user.org_id)
    if not await db.get_doc("peer_companies", user.org_id, company_id):
        raise HTTPException(404, "Peer not found")
    await _update(user.org_id, company_id, {"status": "processing", "error": None}, user.email)
    background.add_task(run_extraction, user.org_id, company_id, user.email, only_missing, mode)
    return {"status": "processing"}


class Basis(BaseModel):
    basis: str = Field(pattern="^(consolidated|standalone)$")
    mode: str = Field(default="standard", pattern="^(standard|deep)$")


@router.post("/companies/{company_id}/basis")
async def choose_basis(company_id: str, body: Basis, background: BackgroundTasks, user: User = Depends(require_role("editor"))):
    """The report prints figures on both bases. Keep the one used (confirmed) or read the report again on the other one."""
    company = await db.get_doc("peer_companies", user.org_id, company_id)
    if not company:
        raise HTTPException(404, "Peer not found")
    if body.basis == (company.get("basis") or "consolidated"):
        await _update(user.org_id, company_id, {"basis_confirmed": True}, user.email)
        return {"status": "confirmed"}
    await credits.require(user.org_id)
    await _update(user.org_id, company_id, {"basis": body.basis, "basis_confirmed": True, "status": "processing", "error": None}, user.email)
    background.add_task(run_extraction, user.org_id, company_id, user.email, False, body.mode)
    return {"status": "processing"}


@router.delete("/companies/{company_id}")
async def delete_company(company_id: str, user: User = Depends(require_role("editor"))):
    if not await db.delete_doc("peer_companies", user.org_id, company_id, user.email):
        raise HTTPException(404, "Peer not found")
    (settings.data_dir / user.org_id / "_peers" / f"{company_id}.json").unlink(missing_ok=True)
    return {"deleted": True}


class Review(BaseModel):
    action: str = Field(pattern="^(confirm|override|reset|classify)$")
    row: int | None = None
    hazard_class: str | None = Field(default=None, pattern="^(hazardous|non_hazardous)$")
    value: float | None = None
    unit: str = ""
    reason: str = ""


@router.patch("/companies/{company_id}/values/{kpi_id}")
async def review_value(company_id: str, kpi_id: str, body: Review, user: User = Depends(require_role("editor"))):
    company = await db.get_doc("peer_companies", user.org_id, company_id)
    kpi = BY_ID.get(kpi_id)
    if not company or not kpi:
        raise HTTPException(404, "Peer or KPI not found")
    val = dict(company["values"].get(kpi_id) or {"kpi": kpi_id})
    stamp = {"reviewed_by": user.email, "reviewed_at": db.now()}
    if body.action == "classify":
        rows = [dict(r) for r in val.get("rows") or []]
        if body.row is None or not 0 <= body.row < len(rows) or not body.hazard_class:
            raise HTTPException(400, "Choose a category row and whether it is hazardous")
        val.setdefault("extracted", {k: val.get(k) for k in ("status", "text", "value", "unit_text", "canonical", "reason", "previous", "rows")})
        rows[body.row] = {**rows[body.row], "hazard_class": body.hazard_class, "classified_by": user.email}
        wg = company["values"].get("waste_generated") or {}
        new = extract_mod.hazardous_record(rows, wg.get("canonical") if wg.get("status") in compare_mod.USABLE else None)
        if not new:
            raise HTTPException(400, "At least one category must be hazardous")
        new.update(extracted=val["extracted"], **stamp)
        if new["status"] == "verified":
            new["status"] = "confirmed"
        val = new
    elif body.action == "confirm":
        if val.get("canonical") is None:
            raise HTTPException(400, "This value has no usable number or unit. Enter it instead of confirming.")
        val.update({"status": "confirmed", **stamp})
    elif body.action == "override":
        if body.value is None or len(body.reason.strip()) < 5:
            raise HTTPException(400, "Give the value and a reason of at least a few words")
        canonical = to_canonical(kpi["kind"], body.value, body.unit)
        if canonical is None:
            raise HTTPException(400, f"Unit not recognised for this KPI: {body.unit or 'none'}")
        val.setdefault("extracted", {k: val.get(k) for k in ("status", "text", "value", "unit_text", "canonical", "reason")})
        val.update({"status": "confirmed", "text": (str(int(body.value)) if float(body.value).is_integer() else f"{body.value:.6f}".rstrip("0").rstrip(".")), "value": body.value, "unit_text": body.unit,
                    "canonical": canonical, "canonical_unit": CANONICAL[kpi["kind"]], "manual": True,
                    "reason": body.reason.strip(), **stamp})
    else:   # reset: back to what the reader found
        if "extracted" in val:
            val.update(val.pop("extracted"))
        elif val.get("status") == "confirmed":
            val["status"] = "verified" if not val.get("reason") else "check"
        for k in ("manual", "reviewed_by", "reviewed_at"):
            val.pop(k, None)
    values = {**company["values"], kpi_id: val}
    return await _update(user.org_id, company_id, {"values": values}, user.email)


async def _comparison(user: User, fy: str) -> dict:
    peers = await db.list_docs("peer_companies", user.org_id, {"fy": fy}, sort="created_at")
    own_values = await get_adapter().own_kpis(user.org_id, fy)
    own = {"id": "own", "name": user.org_name, "fy": fy, "own": True, "status": "ready", "values": own_values}
    everyone = await db.list_docs("peer_companies", user.org_id)
    all_fys = sorted({c["fy"] for c in everyone} | {fy}, reverse=True)
    # Previous year: a BRSR report prints last year's column for most tables but not for turnover or headcount.
    # Where the same company's report for the year before is also in the system, its figures fill those gaps.
    before = compare_mod.previous_fy(fy)
    if before:
        own["prior"] = {k: v.get("canonical") for k, v in (await get_adapter().own_kpis(user.org_id, before)).items()}
        earlier = {c["name"].strip().lower(): c for c in everyone if c["fy"] == before and c.get("status") == "ready"}
        for c in peers:
            sibling = earlier.get(c["name"].strip().lower())
            if sibling:
                c["prior"] = compare_mod.usable_canonical(sibling.get("values") or {})
    built = compare_mod.build([own] + peers)
    # peers read before newer KPIs were added: they can be brought up to date for a small cost
    stale = [{"id": c["id"], "name": c["name"], "missing": sum(1 for k in BY_ID if k not in (c.get("values") or {}))}
             for c in peers if c.get("status") == "ready" and any(k not in (c.get("values") or {}) for k in BY_ID)]
    return {**built, "fy": fy, "fys": all_fys, "own_has_data": bool(own_values), "needs_update": stale}


@router.get("/compare")
async def compare(fy: str = Query(pattern=r"^FY \d{4}-(\d{2}|\d{4})$"), user: User = Depends(current_user)):
    fy = compare_mod.norm_fy(fy)
    return await _comparison(user, fy)


@router.get("/export.xlsx")
async def export_excel(fy: str = Query(pattern=r"^FY \d{4}-(\d{2}|\d{4})$"), user: User = Depends(current_user)):
    fy = compare_mod.norm_fy(fy)
    """The comparison as an Excel workbook: the table, where every peer figure came from, and the method. Free: no AI involved."""
    cmp = await _comparison(user, fy)
    data = await asyncio.to_thread(export_mod.build, cmp, user.org_name, user.email, db.now())
    await db.audit(user.org_id, user.email, "peer_companies", fy, "export_excel", None, None)
    name = f"peer-benchmarking-{fy.replace(' ', '-').lower()}.xlsx"
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


# ---------- executive briefing ----------

class BriefingIn(BaseModel):
    fy: str = Field(pattern=r"^FY \d{4}-(\d{2}|\d{4})$")
    @field_validator("fy")
    @classmethod
    def _long_fy(cls, v: str) -> str:
        return compare_mod.norm_fy(v)

    mode: str = Field(default="standard", pattern="^(standard|deep)$")


async def _saved_briefing(org_id: str, fy: str) -> dict | None:
    return db.clean(await db.col("peer_briefings").find_one({"org_id": org_id, "fy": fy}))


@router.get("/briefing")
async def get_briefing(fy: str = Query(pattern=r"^FY \d{4}-(\d{2}|\d{4})$"), user: User = Depends(current_user)):
    fy = compare_mod.norm_fy(fy)
    """The saved briefing for the year, and whether the comparison has changed since it was written."""
    saved = await _saved_briefing(user.org_id, fy)
    handed = briefing_mod.facts(await _comparison(user, fy))
    return {"briefing": saved, "available": handed is not None,
            "stale": bool(saved and handed and saved["fingerprint"] != briefing_mod.fingerprint(handed))}


@router.get("/briefing.pdf")
async def briefing_pdf_download(fy: str = Query(pattern=r"^FY \d{4}-(\d{2}|\d{4})$"), user: User = Depends(current_user)):
    fy = compare_mod.norm_fy(fy)
    """The saved briefing for the year as a PDF. Free: it only formats what was already written."""
    saved = await _saved_briefing(user.org_id, fy)
    if not saved or not saved.get("snapshot"):
        raise HTTPException(404, "There is no briefing for this year yet. Generate one first.")
    pdf = await asyncio.to_thread(briefing_pdf.build, saved, user.org_name, user.email, db.now())
    name = f"executive-briefing-{fy.replace(' ', '-').lower()}.pdf"
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.post("/briefing")
async def write_briefing(body: BriefingIn, user: User = Depends(require_role("editor"))):
    await credits.require(user.org_id)
    handed = briefing_mod.facts(await _comparison(user, body.fy))
    if handed is None:
        raise HTTPException(400, "A briefing needs your own data for the year and at least one peer with reviewed values")
    try:
        parts, usage = await ai.call_json(briefing_mod.SYSTEM, handed, briefing_mod.SCHEMA, mode=body.mode, feature="briefing")
    except ai.AIUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    event = await credits.record_ai(user.org_id, user.email, "peers.briefing", usage, body.fy)
    cmp = await _comparison(user, body.fy)
    snap = {"companies": [c["name"] for c in cmp["companies"]], "rows": briefing_pdf.snapshot_rows(cmp, briefing_mod.value_of),
            "sources": briefing_pdf.snapshot_sources(cmp)}
    doc = {"org_id": user.org_id, "fy": body.fy, "snapshot": snap, "headline": parts["headline"].strip(), "strengths": [s.strip() for s in parts["strengths"]][:5],
           "gaps": [s.strip() for s in parts["gaps"]][:5], "actions": [s.strip() for s in parts["actions"]][:3],
           "unmatched": briefing_mod.unmatched(parts, handed), "fingerprint": briefing_mod.fingerprint(handed),
           "mode": body.mode, "generated_by": user.email, "generated_at": db.now(), "credits": event["credits"] if event else 0}
    await db.col("peer_briefings").delete_many({"org_id": user.org_id, "fy": body.fy})
    await db.col("peer_briefings").insert_one(dict(doc))
    folder = settings.data_dir / user.org_id / "_briefings"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{body.fy.replace(' ', '_')}.json").write_text(json.dumps(doc), encoding="utf-8")
    return doc


@router.get("/companies/{company_id}/values/{kpi_id}/image")
async def value_image(company_id: str, kpi_id: str, previous: bool = False, crop: bool = True, row: int | None = None,
                      user: User = Depends(current_user)):
    company = await db.get_doc("peer_companies", user.org_id, company_id)
    val = (company or {}).get("values", {}).get(kpi_id) or {}
    if row is not None:      # one category row of a value that is a sum of rows
        rows = val.get("rows") or []
        val = rows[row] if 0 <= row < len(rows) else {}
    src = ((val.get("previous") or {}).get("source") if previous else val.get("source")) or {}
    if not src.get("doc_id"):
        raise HTTPException(404, "No page is linked to this value")
    path = ingest.pdf_path(user.org_id, src["doc_id"])
    if not path.exists():
        raise HTTPException(410, "The document behind this value was deleted")
    png = await asyncio.to_thread(proof.render, path, src["page"], src.get("boxes") or [], src.get("support_boxes") or [],
                                  crop and bool(src.get("boxes")))
    return Response(png, media_type="image/png")
