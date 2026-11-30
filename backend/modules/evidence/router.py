"""Evidence: duplicate lookup (per category) and question-level BRSR/GRI report evidence."""
import re
import uuid
from modules.evidence.snapshot import report_evidence_snapshot
from modules.evidence.staging import ensure_pending_request, should_stage
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel

from modules.auth.dependencies import get_current_user
from shared.database.mongo import db
from shared.helpers.uploaded_files import delete_unreferenced_files

router = APIRouter()

FRAMEWORKS = {"brsr", "gri"}
ADMIN_ROLES = {"admin", "super_admin"}


def _org_id(user: dict) -> str:
    org_id = user.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=403, detail="Organization context is required")
    return org_id


def _scope_filter(scope: str) -> dict:
    if scope == "ghg":
        return {"$or": [{"evidence_scope": "ghg"}, {"evidence_scope": {"$exists": False}, "bucket_type": "emission_evidence"}]}
    return {"evidence_scope": scope}


async def _location(scope: str, org_id: str, file_id: str) -> str:
    if scope == "ghg":
        rec = await db.emission_records.find_one(
            {"organization_id": org_id, "$or": [{"evidence_files.file_id": file_id}, {"evidence_url": {"$regex": re.escape(file_id)}}]},
            {"_id": 0, "reporting_period": 1, "scope": 1, "category": 1, "sub_category": 1, "fuel_type": 1},
        )
        if rec:
            detail = rec.get("sub_category") or rec.get("fuel_type") or rec.get("category")
            return " · ".join(str(x) for x in (rec.get("reporting_period"), rec.get("scope"), detail) if x)
    if scope in FRAMEWORKS:
        ev = await db.report_evidence.find_one({"organization_id": org_id, "file_id": file_id}, {"_id": 0, "question_key": 1, "reporting_period": 1})
        if ev:
            return f"question {ev['question_key']}" + (f" ({ev['reporting_period']})" if ev.get("reporting_period") else "")
    return "an earlier entry in this category"


@router.get("/evidence/duplicates")
async def find_duplicate_evidence(
    sha256: str = Query(..., min_length=64, max_length=64),
    scope: str = Query(..., description="ghg | esg:<section>:<category> | brsr | gri"),
    current_user: dict = Depends(get_current_user),
):
    org_id = _org_id(current_user)
    query = {"organization_id": org_id, "sha256_hash": sha256.lower(), **_scope_filter(scope)}
    files = await db.uploaded_files.find(query, {"_id": 0, "id": 1, "original_filename": 1, "uploaded_at": 1, "file_size": 1, "content_type": 1}).limit(1).to_list(1)
    duplicates = [
        {"file_id": f["id"], "filename": f.get("original_filename"), "uploaded_at": f.get("uploaded_at"),
         "size": f.get("file_size"), "content_type": f.get("content_type"), "url": f"/api/files/{f['id']}",
         "location": await _location(scope, org_id, f["id"])}
        for f in files
    ]
    return {"duplicates": duplicates}


async def _log(action: str, ev: dict, user: dict):
    await db.report_evidence_history.insert_one({
        "id": str(uuid.uuid4()), "organization_id": ev["organization_id"], "framework": ev["framework"],
        "question_key": ev["question_key"], "reporting_period": ev.get("reporting_period"),
        "action": action, "filename": ev["filename"], "file_id": ev["file_id"],
        "performed_by": user["id"], "performed_by_name": user.get("full_name") or user.get("email", ""),
        "performed_at": datetime.now(timezone.utc).isoformat(),
    })


def _pending_request_query(ev: dict) -> dict:
    return {
        "organization_id": ev["organization_id"], "entity_type": "esg_response", "entity_id": ev["question_key"],
        "framework": {"$regex": f"^{ev['framework']}$", "$options": "i"}, "status": {"$in": ["pending", "in_review"]},
        "entity_snapshot.reporting_year": ev.get("reporting_period"),
    }


async def _sync_pending_snapshot(ev: dict):
    """Keep the evidence copy on a pending approval request in step with the question's evidence."""
    files = await report_evidence_snapshot(ev["organization_id"], ev["framework"], ev["question_key"], ev.get("reporting_period"))
    await db.approval_requests.update_many(_pending_request_query(ev), {"$set": {"entity_snapshot.evidence_files": files}})


def _framework(value: str) -> str:
    if value.lower() not in FRAMEWORKS:
        raise HTTPException(status_code=404, detail="Unknown framework")
    return value.lower()


@router.post("/report-evidence/{framework}/{question_key}")
async def upload_report_evidence(
    framework: str,
    question_key: str,
    file: UploadFile = File(...),
    sha256_hash: Optional[str] = Form(default=None),
    reporting_period: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
):
    fw = _framework(framework)
    org_id = _org_id(current_user)
    import server
    uploaded = await server.upload_evidence_file(
        file=file, expected_sha256=sha256_hash, bucket_type="esg_reporting_evidence",
        organization_id=org_id, folder=fw, evidence_scope=fw, current_user=current_user,
    )
    ev = {
        "id": str(uuid.uuid4()), "organization_id": org_id, "framework": fw, "question_key": question_key,
        "reporting_period": reporting_period, "file_id": uploaded["file_id"], "filename": uploaded["filename"],
        "size": uploaded["size"], "sha256_hash": uploaded["sha256_hash"], "url": uploaded["url"],
        "uploaded_by": current_user["id"], "uploaded_by_name": current_user.get("full_name") or current_user.get("email", ""),
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }
    if await should_stage(org_id, fw, question_key, reporting_period, current_user):
        ev["state"] = "pending_add"
    await db.report_evidence.insert_one(dict(ev))
    await _log("added", ev, current_user)
    if ev.get("state"):
        await ensure_pending_request(ev, current_user)
    await _sync_pending_snapshot(ev)
    return ev


class ReportEvidenceReuseRequest(BaseModel):
    file_id: str


@router.post("/report-evidence/{framework}/{question_key}/reuse")
async def reuse_report_evidence(
    framework: str,
    question_key: str,
    data: ReportEvidenceReuseRequest,
    reporting_period: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
):
    fw = _framework(framework)
    org_id = _org_id(current_user)
    file_record = await db.uploaded_files.find_one(
        {"id": data.file_id, "organization_id": org_id, "evidence_scope": fw}, {"_id": 0})
    if not file_record:
        raise HTTPException(status_code=404, detail="Evidence file not found")
    if await db.report_evidence.find_one(
        {"organization_id": org_id, "framework": fw, "question_key": question_key,
         "reporting_period": reporting_period, "file_id": data.file_id}, {"_id": 0, "id": 1}):
        raise HTTPException(status_code=400, detail="This file is already attached to this question")
    ev = {
        "id": str(uuid.uuid4()), "organization_id": org_id, "framework": fw, "question_key": question_key,
        "reporting_period": reporting_period, "file_id": file_record["id"], "filename": file_record.get("original_filename"),
        "size": file_record.get("file_size"), "sha256_hash": file_record.get("sha256_hash"), "url": f"/api/files/{file_record['id']}",
        "uploaded_by": current_user["id"], "uploaded_by_name": current_user.get("full_name") or current_user.get("email", ""),
        "uploaded_at": datetime.now(timezone.utc).isoformat(), "reused": True,
    }
    if await should_stage(org_id, fw, question_key, reporting_period, current_user):
        ev["state"] = "pending_add"
    await db.report_evidence.insert_one(dict(ev))
    await _log("reused", ev, current_user)
    if ev.get("state"):
        await ensure_pending_request(ev, current_user)
    await _sync_pending_snapshot(ev)
    return ev


@router.get("/report-evidence/{framework}")
async def list_report_evidence(
    framework: str,
    reporting_period: Optional[str] = Query(default=None),
    question_key: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
):
    query = {"organization_id": _org_id(current_user), "framework": _framework(framework)}
    if reporting_period:
        query["reporting_period"] = reporting_period
    if question_key:
        query["question_key"] = question_key
    query["state"] = {"$ne": "removed"}
    items = await db.report_evidence.find(query, {"_id": 0}).sort("uploaded_at", -1).to_list(2000)
    return {"evidence": items}


@router.get("/report-evidence/{framework}/{question_key}/history")
async def report_evidence_history(framework: str, question_key: str, current_user: dict = Depends(get_current_user)):
    query = {"organization_id": _org_id(current_user), "framework": _framework(framework), "question_key": question_key}
    return {"history": await db.report_evidence_history.find(query, {"_id": 0}).sort("performed_at", -1).to_list(200)}


@router.delete("/report-evidence/item/{evidence_id}")
async def delete_report_evidence(evidence_id: str, current_user: dict = Depends(get_current_user)):
    org_id = _org_id(current_user)
    ev = await db.report_evidence.find_one({"id": evidence_id, "organization_id": org_id}, {"_id": 0})
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found")
    if ev["uploaded_by"] != current_user["id"] and current_user.get("role") not in ADMIN_ROLES:
        is_approver = await db.approval_requests.find_one({**_pending_request_query(ev), "current_approvers": current_user["id"]}, {"_id": 0, "id": 1})
        if not is_approver:
            raise HTTPException(status_code=403, detail="Only the uploader, an admin or the current approver can remove this evidence")
    if ev.get("state") == "pending_remove":
        return {"message": "Removal is already waiting for approval"}
    if ev.get("state") != "pending_add" and await should_stage(org_id, ev["framework"], ev["question_key"], ev.get("reporting_period"), current_user):
        await db.report_evidence.update_one({"id": evidence_id}, {"$set": {"state": "pending_remove"}})
        await _log("remove_requested", ev, current_user)
        await ensure_pending_request(ev, current_user)
        await _sync_pending_snapshot(ev)
        return {"message": "Removal sent for approval", "pending": True}
    try:
        _, kept = await delete_unreferenced_files(db, [ev["file_id"]], excluding_report_evidence_ids=[evidence_id])
    except Exception as error:
        raise HTTPException(status_code=502, detail="Could not remove the file from storage. Evidence was not removed.") from error
    await db.report_evidence.delete_one({"id": evidence_id})
    await _log("removed", ev, current_user)
    await _sync_pending_snapshot(ev)
    return {"message": "Evidence removed"}
