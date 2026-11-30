"""BRSR/GRI evidence changes wait for the final approval before they touch the question or R2."""
import uuid
from datetime import datetime, timezone
from typing import Optional

from shared.database.mongo import db
from shared.helpers.uploaded_files import delete_unreferenced_files
from modules.approval_workflow.approver_chain import DIRECT

ADMIN_ROLES = {"admin", "super_admin"}
ACTIVE_STATES = (None, "pending_add")


def pending_request_query(org_id: str, framework: str, question_key: str, period: Optional[str]) -> dict:
    return {
        "organization_id": org_id, "entity_type": "esg_response", "entity_id": question_key,
        "framework": {"$regex": f"^{framework}$", "$options": "i"}, "status": {"$in": ["pending", "in_review"]},
        "entity_snapshot.reporting_year": period,
    }


async def log_evidence(action: str, ev: dict, user: Optional[dict] = None):
    await db.report_evidence_history.insert_one({
        "id": str(uuid.uuid4()), "organization_id": ev["organization_id"], "framework": ev["framework"],
        "question_key": ev["question_key"], "reporting_period": ev.get("reporting_period"),
        "action": action, "filename": ev["filename"], "file_id": ev["file_id"],
        "performed_by": (user or {}).get("id"), "performed_by_name": (user or {}).get("full_name") or (user or {}).get("email", "System"),
        "performed_at": datetime.now(timezone.utc).isoformat(),
    })


async def should_stage(org_id: str, framework: str, question_key: str, period: Optional[str], user: dict) -> bool:
    """True when this user's evidence change must be approved: approval applies to them and the answer is under review or already approved."""
    from modules.esg_questionnaire.service import esg_questionnaire_service as questionnaire
    if user.get("role") in ADMIN_ROLES or await questionnaire._should_use_direct_save(org_id, question_key, period):
        return False
    if await questionnaire._approver_position(org_id, question_key, period, user["id"]) == DIRECT:
        return False
    if await db.approval_requests.find_one(pending_request_query(org_id, framework, question_key, period), {"_id": 0, "id": 1}):
        return True
    response = await db.organization_esg_responses.find_one(
        {"org_id": org_id, "question_key": question_key, "reporting_year": period}, {"_id": 0, "approval_status": 1})
    return bool(response and response.get("approval_status") == "approved")


async def ensure_pending_request(ev: dict, user: dict):
    """Evidence-only changes on an approved answer get their own approval request."""
    if await db.approval_requests.find_one(pending_request_query(ev["organization_id"], ev["framework"], ev["question_key"], ev.get("reporting_period")), {"_id": 0, "id": 1}):
        return
    from modules.esg_questionnaire.service import esg_questionnaire_service as questionnaire
    response = await db.organization_esg_responses.find_one(
        {"org_id": ev["organization_id"], "question_key": ev["question_key"], "reporting_year": ev.get("reporting_period")}, {"_id": 0, "value": 1})
    value = (response or {}).get("value")
    submission = await questionnaire._create_submission_for_approval(
        org_id=ev["organization_id"], question_key=ev["question_key"], value=value, reporting_period=ev.get("reporting_period"),
        user_id=user["id"], user_name=user.get("full_name") or user.get("name") or user.get("email", ""), user_email=user.get("email", ""),
        previous_value=value)
    await db.approval_requests.update_many({"_submission_id": submission["submission_id"]}, {"$set": {"entity_snapshot.evidence_only": True}})


async def finalize_report_evidence(org_id: str, framework: Optional[str], question_key: str, period: Optional[str], approved: bool):
    """Final decision on the request: apply staged evidence changes on approval, undo them otherwise."""
    if not framework:
        return
    query = {"organization_id": org_id, "framework": framework.lower(), "question_key": question_key, "reporting_period": period, "state": {"$in": ["pending_add", "pending_remove"]}}
    for ev in await db.report_evidence.find(query, {"_id": 0}).to_list(500):
        drop = (ev["state"] == "pending_remove") if approved else (ev["state"] == "pending_add")
        if drop:
            await db.report_evidence.update_one({"id": ev["id"]}, {"$set": {"state": "removed", "removed_at": datetime.now(timezone.utc).isoformat()}})
            try:
                await delete_unreferenced_files(db, [ev["file_id"]], excluding_report_evidence_ids=[ev["id"]])
            except Exception:
                pass
            await log_evidence("removed" if approved else "discarded", ev)
        else:
            await db.report_evidence.update_one({"id": ev["id"]}, {"$unset": {"state": ""}})
            await log_evidence("approved" if approved else "restored", ev)
