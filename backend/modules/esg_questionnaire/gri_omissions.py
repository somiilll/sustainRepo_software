"""GRI 1 reasons for omission: an admin may omit a disclosure with a reason and an explanation."""
from datetime import datetime, timezone
from typing import Dict, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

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
    existing = await db.gri_omissions.find_one(keys, {"_id": 0, "id": 1})
    event = {"action": "updated" if existing else "omitted", "at": now, "by": actor, "reason": payload.reason, "justification": justification}
    await db.gri_omissions.update_one(
        keys, {"$set": fields, "$setOnInsert": {"id": str(uuid.uuid4())}, "$push": {"history": event}}, upsert=True)
    return {"success": True, "omission": (await get_omissions(org_id, payload.reporting_period))[payload.disclosure_id]}


@router.delete("/gri-omissions")
async def remove_gri_omission(disclosure_id: str = Query(...), reporting_period: str = Query(..., min_length=4),
                              current_user: dict = Depends(get_admin_user)):
    org_id = _org(current_user)
    now = datetime.now(timezone.utc).isoformat()
    actor = current_user.get("full_name") or current_user.get("name") or current_user.get("email")
    result = await db.gri_omissions.update_one(
        {"organization_id": org_id, "reporting_period": reporting_period, "disclosure_id": disclosure_id, "removed_at": None},
        {"$set": {"removed_at": now, "removed_by": actor}, "$push": {"history": {"action": "removed", "at": now, "by": actor}}})
    return {"success": True, "removed": result.modified_count}
