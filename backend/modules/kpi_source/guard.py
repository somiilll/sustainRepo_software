"""Save-time check: a KPI-fed question needs an admin's confirmed overwrite before a person can answer it."""
from typing import Optional

from fastapi.responses import JSONResponse

from . import service

ADMIN_ROLES = {"admin", "super_admin"}


def framework_of(question_key: str) -> str:
    return "GRI" if question_key.startswith("gri_") else "BRSR"


async def kpi_source_guard(org_id: str, question_key: str, period: str, user: dict, confirmed: bool) -> Optional[JSONResponse]:
    """Returns a 409 response when the save must be confirmed or refused; records the overwrite when confirmed."""
    framework = framework_of(question_key)
    fed = [c for c in await service.check(org_id, framework, [question_key], period) if c["mode"] == service.KPI]
    if not fed:
        return None
    names = ", ".join(fed[0]["categories"]) or "ESG KPI"
    if user.get("role") not in ADMIN_ROLES:
        return JSONResponse(status_code=409, content={"error_code": "KPI_FILLED", "message": (msg := f"This answer is filled from ESG KPI - {names}. Ask an admin to overwrite it first."), "detail": msg})
    if not confirmed:
        return JSONResponse(status_code=409, content={
            "error_code": "KPI_OVERRIDE_REQUIRED", "question_key": question_key, "categories": fed[0]["categories"],
            "message": (msg := f"This answer is filled from ESG KPI - {names}. Overwrite it with your response?"), "detail": msg})
    await service.set_mode(org_id, framework, question_key, period, service.MANUAL, user)
    return None


async def enforce_kpi_decision(data: dict, user_id: str) -> None:
    """Assigning a KPI-fed question needs an explicit 'overwrite' decision; 'use KPI' means the question is not assigned at all."""
    from fastapi import HTTPException
    if data.get("entity_type") != "question" or not data.get("entity_id"):
        return
    key, period, org_id = data["entity_id"], data.get("reporting_period"), data.get("organization_id")
    framework = (data.get("framework_id") or data.get("framework") or framework_of(key)).upper()
    fed = [c for c in await service.check(org_id, framework, [key], period) if c["mode"] == service.KPI]
    if not fed:
        return
    if decision_for(data, key) != "overwrite":
        names = ", ".join(fed[0]["categories"]) or "ESG KPI"
        raise HTTPException(status_code=409, detail=f"This question is filled from ESG KPI - {names}. Choose whether to overwrite it before assigning.")
    await service.set_mode(org_id, framework, key, period, service.MANUAL, {"id": user_id})


def decision_for(data: dict, key: str) -> Optional[str]:
    """The admin's choice for one question: 'overwrite' (a person fills it) or 'kpi' (the KPI fills it, nobody is assigned)."""
    return (data.get("kpi_decisions") or {}).get(key) or data.get("kpi_decision")


async def apply_decision(data: dict, key: str, user_id: str) -> Optional[str]:
    """Used when expanding a selection into question assignments. Returns 'skip' if this question must not be assigned."""
    framework = (data.get("framework_id") or data.get("framework") or framework_of(key)).upper()
    org_id, period = data.get("organization_id"), data.get("reporting_period")
    decision = decision_for(data, key)
    fed = [c for c in await service.check(org_id, framework, [key], period)]
    if not fed:
        return decision
    if decision == "kpi":
        await service.set_mode(org_id, framework, key, period, service.KPI, {"id": user_id})
        return "skip"
    if decision != "overwrite" and fed[0]["mode"] == service.KPI:
        return "skip"
    return "overwrite"
