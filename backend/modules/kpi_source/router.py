"""Endpoints for the ESG KPI vs manual answer decision."""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from modules.auth.dependencies import get_current_user
from . import service

router = APIRouter(prefix="/kpi-source", tags=["KPI Source"])
ADMIN_ROLES = {"admin", "super_admin"}


class CheckRequest(BaseModel):
    framework: str
    question_keys: List[str] = []
    section_id: Optional[str] = None
    reporting_period: str


class DecisionRequest(CheckRequest):
    mode: str


@router.post("/check")
async def check_questions(body: CheckRequest, current_user: dict = Depends(get_current_user)):
    keys = body.question_keys or await service.question_keys_for_section(body.framework, body.section_id)
    return {"questions": await service.check(current_user["organization_id"], body.framework, keys, body.reporting_period)}


@router.post("/decide")
async def decide(body: DecisionRequest, current_user: dict = Depends(get_current_user)):
    if current_user.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Only an admin can choose how a KPI-fed question is filled")
    if body.mode not in (service.KPI, service.MANUAL):
        raise HTTPException(status_code=422, detail="mode must be 'kpi' or 'manual'")
    org_id = current_user["organization_id"]
    fed = {c["question_key"] for c in await service.check(org_id, body.framework, body.question_keys, body.reporting_period)}
    for key in fed:
        await service.set_mode(org_id, body.framework, key, body.reporting_period, body.mode, current_user)
    return {"updated": sorted(fed), "mode": body.mode}
