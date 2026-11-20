"""Endpoints for the ESG KPI vs manual answer decision."""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from modules.auth.dependencies import get_current_user
from . import service
from .compare import compare_question, override_keys
from .revert import revert_to_kpi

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


class QuestionRequest(BaseModel):
    framework: str
    question_key: str
    reporting_period: str


def _require_admin(user: dict) -> None:
    if user.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Only an admin can compare or switch a KPI-fed answer")


@router.get("/overrides")
async def overrides(framework: str, reporting_period: str, current_user: dict = Depends(get_current_user)):
    _require_admin(current_user)
    return {"question_keys": await override_keys(current_user["organization_id"], framework, reporting_period)}


@router.post("/compare")
async def compare(body: QuestionRequest, current_user: dict = Depends(get_current_user)):
    _require_admin(current_user)
    return await compare_question(current_user["organization_id"], body.framework, body.question_key, body.reporting_period)


@router.post("/use-kpi")
async def use_kpi(body: QuestionRequest, current_user: dict = Depends(get_current_user)):
    _require_admin(current_user)
    return await revert_to_kpi(current_user, body.framework, body.question_key, body.reporting_period)
