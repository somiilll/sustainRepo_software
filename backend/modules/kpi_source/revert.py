"""Admin switches a manually answered, KPI-fed question back to the KPI answer."""
import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import HTTPException

from shared.database.mongo import db
from . import service
from .compare import compare_question


async def _close_open_proposals(org_id: str, question_key: str, period: str, admin_name: str) -> None:
    now = datetime.now(timezone.utc)
    reason = f"Closed because {admin_name} switched this question back to the KPI answer"
    await db.approval_requests.update_many(
        {"organization_id": org_id, "entity_type": "esg_response", "entity_id": question_key, "status": {"$in": ["pending", "in_review"]},
         "entity_snapshot.reporting_year": period},
        {"$set": {"status": "cancelled", "resolution_comment": reason, "resolved_at": now.isoformat(), "updated_at": now.isoformat()}})
    await db.esg_response_submissions.update_many(
        {"organization_id": org_id, "question_key": question_key, "reporting_period": period, "status": "pending_approval"},
        {"$set": {"status": "superseded", "rejection_reason": reason, "updated_at": now}})


async def _record(org_id: str, framework: str, question_key: str, period: str, admin: Dict[str, Any], old: Any, new: Any) -> None:
    await db.question_audit_log.insert_one({
        "id": str(uuid.uuid4()), "organization_id": org_id, "framework": service._fw(framework), "question_key": question_key,
        "reporting_period": period, "reporting_year": period, "action": "kpi_override_reverted",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "performed_by": {"user_id": admin["id"], "name": admin.get("full_name") or admin.get("email"), "email": admin.get("email", "")},
        "change_details": {"old_value": old, "new_value": new},
    })


async def _clear_kpi_cells(org_id: str, framework: str, question_key: str, period: str, covered_paths: list) -> None:
    """Empties only the cells the KPI can fill (the sync refills them); other cells keep the manual response."""
    where = {"org_id": org_id, "question_key": question_key, "reporting_year": period, "framework": service._fw(framework)}
    if covered_paths:
        await db.organization_esg_responses.update_one(where, {"$unset": {f"value.{p}": "" for p in covered_paths}})
    else:
        await db.organization_esg_responses.delete_one(where)


async def _run_kpi_sync(framework: str, org_id: str, period: str, admin_id: str) -> None:
    if service._fw(framework) == "GRI":
        from modules.esg_questionnaire.gri_live_emissions import sync_gri_live_values
        await sync_gri_live_values(org_id, period, admin_id)
    else:
        from modules.brsr_report.live_kpi_autofill import brsr_live_kpi_autofill_service
        await brsr_live_kpi_autofill_service.sync(org_id, period, admin_id)


async def revert_to_kpi(admin: Dict[str, Any], framework: str, question_key: str, period: str) -> Dict[str, Any]:
    org_id = admin["organization_id"]
    comparison = await compare_question(org_id, framework, question_key, period)
    if not comparison["kpi"]["has_data"]:
        raise HTTPException(status_code=409, detail="The KPI has no data for this period, so there is nothing to switch to")
    admin_name = admin.get("full_name") or admin.get("email")
    await _close_open_proposals(org_id, question_key, period, admin_name)
    await _record(org_id, framework, question_key, period, admin, comparison["manual"]["value"], comparison["kpi"]["value"])
    await _clear_kpi_cells(org_id, framework, question_key, period, comparison["kpi"]["covered_paths"])
    await service.set_mode(org_id, framework, question_key, period, service.KPI, admin)
    await _run_kpi_sync(framework, org_id, period, admin["id"])
    return {"question_key": question_key, "mode": service.KPI}
