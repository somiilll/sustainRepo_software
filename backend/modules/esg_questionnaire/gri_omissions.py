"""GRI 1 reasons for omission: an admin may omit a disclosure with a reason and an explanation."""
from datetime import datetime, timezone
from typing import Dict, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from audit_logger import AuditAction, AuditModule, get_audit_logger
from modules.auth.dependencies import get_admin_user, get_current_user
from shared.database.mongo import db

router = APIRouter(prefix="/esg-questionnaire", tags=["GRI Omissions"])

REASONS = {
    "not_applicable": "Not applicable",
    "legal_prohibitions": "Legal prohibitions",
    "confidentiality_constraints": "Confidentiality constraints",
    "information_unavailable": "Information unavailable / incomplete",
}


class OmissionPayload(BaseModel):
    disclosure_id: str = Field(min_length=1)
    reporting_period: str = Field(min_length=4)
    reason: str
    justification: str = Field(min_length=20, max_length=1000)
    legal_reference: Optional[str] = Field(default=None, max_length=300)
    action_plan: Optional[str] = Field(default=None, max_length=1000)
    expected_date: Optional[str] = Field(default=None, max_length=20)


def _org(current_user: dict) -> str:
    org_id = current_user.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=400, detail="No organization assigned")
    return org_id


async def get_omissions(org_id: str, reporting_period: str) -> Dict[str, dict]:
    docs = await db.gri_omissions.find(
        {"organization_id": org_id, "reporting_period": reporting_period, "removed_at": None}, {"_id": 0, "history": 0}).to_list(2000)
    return {doc["disclosure_id"]: {**doc, "reason_label": REASONS.get(doc["reason"], doc["reason"])} for doc in docs}


def _audit_values(doc: dict) -> dict:
    return {
        "disclosure": doc["disclosure_id"], "reporting_period": doc["reporting_period"],
        "reason": REASONS.get(doc["reason"], doc["reason"]), "explanation": doc.get("justification"),
        "legal_reference": doc.get("legal_reference"), "steps_being_taken": doc.get("action_plan"), "expected_date": doc.get("expected_date"),
    }


async def _audit(action: AuditAction, current_user: dict, doc: dict, description: str, old: dict = None, new: dict = None) -> None:
    await get_audit_logger().log(
        action=action, module=AuditModule.GRI_OMISSION, user_id=current_user.get("id"), user_email=current_user.get("email"),
        user_role=current_user.get("role"), organization_id=current_user.get("organization_id"), resource_id=doc["disclosure_id"],
        resource_name=f"GRI {doc['disclosure_id']} ({doc['reporting_period']})", description=description, old_values=old, new_values=new)


async def disclosure_of(question_key: str) -> Optional[str]:
    parent = question_key.rsplit("_", 1)[0] if "_" in question_key else question_key
    config = await db.esg_question_configs.find_one(
        {"framework": "GRI", "question_key": {"$in": [question_key, parent]}}, {"_id": 0, "disclosure_id": 1})
    return (config or {}).get("disclosure_id")


async def assert_not_omitted(org_id: str, reporting_period: str, question_key: str = None, disclosure_id: str = None) -> None:
    if question_key is not None:
        if not question_key.startswith("gri_"):
            return
        disclosure_id = await disclosure_of(question_key)
    if disclosure_id and disclosure_id in await get_omissions(org_id, reporting_period):
        raise HTTPException(status_code=409, detail=f"GRI {disclosure_id} is omitted for {reporting_period} and cannot be answered")


async def omitted_disclosures_any_period(org_id: str) -> Dict[str, dict]:
    docs = await db.gri_omissions.find({"organization_id": org_id, "removed_at": None}, {"_id": 0, "history": 0}).to_list(2000)
    return {f"{d['disclosure_id']}|{d['reporting_period']}": {**d, "reason_label": REASONS.get(d["reason"], d["reason"])} for d in docs}


@router.get("/gri-omissions")
async def list_gri_omissions(reporting_period: str = Query(..., min_length=4), current_user: dict = Depends(get_current_user)):
    return {"reporting_period": reporting_period, "reasons": REASONS,
            "omissions": await get_omissions(_org(current_user), reporting_period)}


@router.put("/gri-omissions")
async def save_gri_omission(payload: OmissionPayload, current_user: dict = Depends(get_admin_user)):
    org_id = _org(current_user)
    if payload.reason not in REASONS:
        raise HTTPException(status_code=400, detail="Invalid reason for omission")
    justification = payload.justification.strip()
    if len(justification) < 20:
        raise HTTPException(status_code=400, detail="Justification must be at least 20 characters")
    if payload.reason == "legal_prohibitions" and not (payload.legal_reference or "").strip():
        raise HTTPException(status_code=400, detail="Name the specific law or regulation")
    if payload.reason == "information_unavailable" and not (payload.action_plan or "").strip():
        raise HTTPException(status_code=400, detail="Describe the steps being taken to obtain the information")
    now = datetime.now(timezone.utc).isoformat()
    actor = current_user.get("full_name") or current_user.get("name") or current_user.get("email")
    keys = {"organization_id": org_id, "reporting_period": payload.reporting_period, "disclosure_id": payload.disclosure_id}
    fields = {
        "reason": payload.reason, "justification": justification,
        "legal_reference": (payload.legal_reference or "").strip() or None,
        "action_plan": (payload.action_plan or "").strip() or None,
        "expected_date": (payload.expected_date or "").strip() or None,
        "omitted_by": current_user.get("id"), "omitted_by_name": actor, "omitted_at": now, "removed_at": None,
    }
    previous = await db.gri_omissions.find_one({**keys, "removed_at": None}, {"_id": 0, "history": 0})
    existing = previous
    event = {"action": "updated" if existing else "omitted", "at": now, "by": actor, "reason": payload.reason, "justification": justification}
    await db.gri_omissions.update_one(
        keys, {"$set": fields, "$setOnInsert": {"id": str(uuid.uuid4())}, "$push": {"history": event}}, upsert=True)
    saved = (await get_omissions(org_id, payload.reporting_period))[payload.disclosure_id]
    label = f"GRI {payload.disclosure_id} ({payload.reporting_period})"
    if previous:
        await _audit(AuditAction.UPDATE, current_user, saved, f"Changed omission of {label}", _audit_values(previous), _audit_values(saved))
    else:
        await _audit(AuditAction.CREATE, current_user, saved, f"Omitted {label}: {saved['reason_label']}", None, _audit_values(saved))
    return {"success": True, "omission": saved}


@router.delete("/gri-omissions")
async def remove_gri_omission(disclosure_id: str = Query(...), reporting_period: str = Query(..., min_length=4),
                              current_user: dict = Depends(get_admin_user)):
    org_id = _org(current_user)
    now = datetime.now(timezone.utc).isoformat()
    actor = current_user.get("full_name") or current_user.get("name") or current_user.get("email")
    match = {"organization_id": org_id, "reporting_period": reporting_period, "disclosure_id": disclosure_id, "removed_at": None}
    previous = await db.gri_omissions.find_one(match, {"_id": 0, "history": 0})
    result = await db.gri_omissions.update_one(
        match, {"$set": {"removed_at": now, "removed_by": actor}, "$push": {"history": {"action": "removed", "at": now, "by": actor}}})
    if previous:
        await _audit(AuditAction.DELETE, current_user, previous, f"Removed omission of GRI {disclosure_id} ({reporting_period}); it will be reported", _audit_values(previous))
    return {"success": True, "removed": result.modified_count}
