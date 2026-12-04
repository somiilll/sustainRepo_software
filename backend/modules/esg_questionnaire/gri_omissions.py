"""GRI 1 reasons for omission. Admins/approvers apply directly; assigned non-admins request, approvers decide when approval is on."""
from datetime import datetime, timezone
from typing import Dict, List, Optional
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from audit_logger import AuditAction, AuditModule, get_audit_logger
from modules.auth.dependencies import get_current_user
from shared.database.mongo import db

router = APIRouter(prefix="/esg-questionnaire", tags=["GRI Omissions"])

REASONS = {
    "not_applicable": "Not applicable",
    "legal_prohibitions": "Legal prohibitions",
    "confidentiality_constraints": "Confidentiality constraints",
    "information_unavailable": "Information unavailable / incomplete",
}
ACTIVE = {"removed_at": None, "active": {"$ne": False}}


class OmissionPayload(BaseModel):
    disclosure_id: str = Field(min_length=1)
    reporting_period: str = Field(min_length=4)
    reason: str
    justification: str = Field(min_length=20, max_length=1000)
    legal_reference: Optional[str] = Field(default=None, max_length=300)
    action_plan: Optional[str] = Field(default=None, max_length=1000)
    expected_date: Optional[str] = Field(default=None, max_length=20)


class DecisionPayload(BaseModel):
    disclosure_id: str
    reporting_period: str
    decision: str
    reason: Optional[str] = Field(default=None, max_length=500)


def _org(current_user: dict) -> str:
    org_id = current_user.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=400, detail="No organization assigned")
    return org_id


def _is_admin(current_user: dict) -> bool:
    return current_user.get("role") in ("admin", "super_admin")


def _actor(current_user: dict) -> str:
    return current_user.get("full_name") or current_user.get("name") or current_user.get("email")


def _label(doc: dict) -> dict:
    return {**doc, "reason_label": REASONS.get(doc.get("reason"), doc.get("reason"))}


def _unlocked(doc: dict) -> bool:
    request = doc.get("request") or {}
    return request.get("type") == "remove" and request.get("status") == "pending"


async def get_omissions(org_id: str, reporting_period: str, include_unlocked: bool = False) -> Dict[str, dict]:
    """Active omissions. A pending request to report instead unlocks the disclosure for answering, so it is excluded by default."""
    docs = await db.gri_omissions.find(
        {"organization_id": org_id, "reporting_period": reporting_period, **ACTIVE}, {"_id": 0, "history": 0}).to_list(2000)
    return {doc["disclosure_id"]: {**_label(doc), "reporting_unlocked": _unlocked(doc)} for doc in docs if include_unlocked or not _unlocked(doc)}


def _audit_values(doc: dict) -> dict:
    return {
        "disclosure": doc["disclosure_id"], "reporting_period": doc["reporting_period"],
        "reason": REASONS.get(doc["reason"], doc["reason"]), "explanation": doc.get("justification"),
        "legal_reference": doc.get("legal_reference"), "steps_being_taken": doc.get("action_plan"), "expected_date": doc.get("expected_date"),
    }


async def _audit(action: AuditAction, current_user: dict, disclosure_id: str, period: str, description: str, old: dict = None, new: dict = None) -> None:
    await get_audit_logger().log(
        action=action, module=AuditModule.GRI_OMISSION, user_id=current_user.get("id"), user_email=current_user.get("email"),
        user_role=current_user.get("role"), organization_id=current_user.get("organization_id"), resource_id=disclosure_id,
        resource_name=f"GRI {disclosure_id} ({period})", description=description, old_values=old, new_values=new)


async def disclosure_of(question_key: str) -> Optional[str]:
    parent = question_key.rsplit("_", 1)[0] if "_" in question_key else question_key
    config = await db.esg_question_configs.find_one(
        {"framework": "GRI", "question_key": {"$in": [question_key, parent]}}, {"_id": 0, "disclosure_id": 1})
    return (config or {}).get("disclosure_id")


async def _question_keys(disclosure_id: str) -> List[str]:
    configs = await db.esg_question_configs.find({"framework": "GRI", "disclosure_id": disclosure_id}, {"_id": 0, "question_key": 1}).to_list(200)
    return [c["question_key"] for c in configs]


async def disclosure_title(disclosure_id: str) -> str:
    config = await db.esg_question_configs.find_one(
        {"framework": "GRI", "disclosure_id": disclosure_id, "disclosure_name": {"$exists": True}}, {"_id": 0, "material_topic": 1, "disclosure_name": 1})
    return " - ".join(part for part in ((config or {}).get("material_topic"), (config or {}).get("disclosure_name")) if part)


async def _pending_response_key(org_id: str, disclosure_id: str, period: str) -> Optional[str]:
    """First question of the disclosure that has an answer awaiting approval."""
    keys = await _question_keys(disclosure_id)
    if not keys:
        return None
    pattern = {"$regex": "^(" + "|".join(re.escape(k) for k in keys) + ")(_|$)"}
    response = await db.organization_esg_responses.find_one(
        {"org_id": org_id, "reporting_year": period, "question_key": pattern,
         "$or": [{"approval_status": "pending_approval"}, {"status": "pending_approval"}]}, {"_id": 0, "question_key": 1})
    if response:
        return response["question_key"]
    approval = await db.approval_requests.find_one(
        {"organization_id": org_id, "entity_type": "esg_response", "status": "pending", "entity_id": pattern,
         "entity_snapshot.reporting_year": period}, {"_id": 0, "entity_id": 1})
    return approval["entity_id"] if approval else None


async def assert_not_omitted(org_id: str, reporting_period: str, question_key: str = None, disclosure_id: str = None) -> None:
    if question_key is not None:
        if not question_key.startswith("gri_"):
            return
        disclosure_id = await disclosure_of(question_key)
    if disclosure_id and await db.gri_omissions.find_one(
            {"organization_id": org_id, "reporting_period": reporting_period, "disclosure_id": disclosure_id,
             "request.status": "pending", "request.type": {"$in": ["omit", "edit"]}}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="Cannot save the response as this disclosure is awaiting approval for omission")
    if disclosure_id and disclosure_id in await get_omissions(org_id, reporting_period):
        raise HTTPException(status_code=409, detail=f"GRI {disclosure_id} is omitted for {reporting_period} and cannot be answered")


async def is_assignment_omitted(assignment: dict) -> bool:
    key = assignment.get("entity_id") or ""
    if assignment.get("entity_type") != "question" or not key.startswith("gri_"):
        return False
    disclosure_id = await disclosure_of(key)
    period, org_id = assignment.get("reporting_period"), assignment.get("organization_id")
    return bool(disclosure_id and period and org_id and disclosure_id in await get_omissions(org_id, period))


async def omitted_disclosures_any_period(org_id: str) -> Dict[str, dict]:
    docs = await db.gri_omissions.find({"organization_id": org_id, **ACTIVE}, {"_id": 0, "history": 0}).to_list(2000)
    return {f"{d['disclosure_id']}|{d['reporting_period']}": _label(d) for d in docs if not _unlocked(d)}


async def _is_assignee(org_id: str, user_id: str, disclosure_id: str, period: str) -> bool:
    keys = await _question_keys(disclosure_id)
    assignments = await db.esg_assignments.find(
        {"organization_id": org_id, "entity_type": "question", "reporting_period": period, "entity_id": {"$in": keys + [k.rsplit("_", 1)[0] for k in keys]}},
        {"_id": 0, "id": 1}).to_list(500)
    ids = [a["id"] for a in assignments]
    return bool(ids and await db.esg_assignment_assignees.find_one({"assignment_id": {"$in": ids}, "user_id": user_id, "removed_at": None}))


async def _approver_entry(org_id: str, current_user: dict, disclosure_id: str, period: str):
    """None if not an approver of the disclosure; DIRECT for admins and final approvers; else the level a change enters approval at."""
    from modules.approval_workflow.approver_chain import DIRECT
    from modules.esg_questionnaire.service import esg_questionnaire_service as svc
    if _is_admin(current_user):
        return DIRECT
    best = None
    for key in await _question_keys(disclosure_id):
        level = await svc._approver_position(org_id, key, period, current_user.get("id"))
        if level == DIRECT:
            return DIRECT
        if isinstance(level, int) and (best is None or level < best):
            best = level
    return best


async def _needs_approval(org_id: str, current_user: dict, disclosure_id: str, period: str) -> Optional[int]:
    """None when the change applies directly (admin or final approver); else the approval level it enters at.
    Assigned non-admins enter at level 1 and lower-level approvers at the next level, when the workflow is on."""
    from modules.approval_workflow.approver_chain import DIRECT
    from modules.esg_questionnaire.service import esg_questionnaire_service as svc
    entry = await _approver_entry(org_id, current_user, disclosure_id, period)
    if entry == DIRECT:
        return None
    if isinstance(entry, int):
        return entry
    if not await _is_assignee(org_id, current_user.get("id"), disclosure_id, period):
        raise HTTPException(status_code=403, detail="Only admins or users assigned to this disclosure can change its omission")
    return 1 if await svc._has_approval_workflow_enabled(org_id) else None


def _fields(payload: dict, actor: str, user_id: str, now: str) -> dict:
    return {
        "reason": payload["reason"], "justification": payload["justification"].strip(),
        "legal_reference": (payload.get("legal_reference") or "").strip() or None,
        "action_plan": (payload.get("action_plan") or "").strip() or None,
        "expected_date": (payload.get("expected_date") or "").strip() or None,
        "omitted_by": user_id, "omitted_by_name": actor, "omitted_at": now, "removed_at": None, "active": True,
    }


def _validate(payload: OmissionPayload) -> None:
    if payload.reason not in REASONS:
        raise HTTPException(status_code=400, detail="Invalid reason for omission")
    if len(payload.justification.strip()) < 20:
        raise HTTPException(status_code=400, detail="Justification must be at least 20 characters")
    if payload.reason == "legal_prohibitions" and not (payload.legal_reference or "").strip():
        raise HTTPException(status_code=400, detail="Name the specific law or regulation")
    if payload.reason == "information_unavailable" and not (payload.action_plan or "").strip():
        raise HTTPException(status_code=400, detail="Describe the steps being taken to obtain the information")


async def _cancel_pending_approvals(keys: dict) -> None:
    """A direct change by an admin/approver supersedes any open approval request for the disclosure."""
    await db.approval_requests.update_many(
        {"organization_id": keys["organization_id"], "entity_type": "gri_omission", "entity_id": keys["disclosure_id"],
         "entity_snapshot.reporting_year": keys["reporting_period"], "status": "pending"},
        {"$set": {"status": "cancelled", "updated_at": datetime.now(timezone.utc).isoformat()}})


async def _delete_answers(keys: dict) -> List[dict]:
    """Omitting a disclosure removes its stored answers; the values are kept in the omission's history event."""
    await db.esg_response_drafts.delete_many(
        {"organization_id": keys["organization_id"], "reporting_period": keys["reporting_period"], "disclosure_id": keys["disclosure_id"]})
    question_keys = await _question_keys(keys["disclosure_id"])
    if not question_keys:
        return []
    query = {"org_id": keys["organization_id"], "reporting_year": keys["reporting_period"],
             "question_key": {"$regex": "^(" + "|".join(re.escape(k) for k in question_keys) + ")(_|$)"}}
    docs = await db.organization_esg_responses.find(query, {"_id": 0, "question_key": 1, "value": 1}).to_list(500)
    if docs:
        await db.organization_esg_responses.delete_many(query)
    return [{"question_key": d["question_key"], "value": str(d.get("value"))[:500]} for d in docs if d.get("value") not in (None, "")]


async def _apply_omission(keys: dict, payload: dict, actor: str, user_id: str, event_by: str = None) -> bool:
    await _cancel_pending_approvals(keys)
    now = datetime.now(timezone.utc).isoformat()
    previous = await db.gri_omissions.find_one({**keys, **ACTIVE}, {"_id": 0, "history": 0})
    event = {"action": "updated" if previous else "omitted", "at": now, "by": event_by or actor, "reason": payload["reason"], "justification": payload["justification"].strip()}
    if not previous:
        event["removed_answers"] = await _delete_answers(keys)
    await db.gri_omissions.update_one(
        keys, {"$set": {**_fields(payload, actor, user_id, now), "request": None}, "$setOnInsert": {"id": str(uuid.uuid4())}, "$push": {"history": event}}, upsert=True)
    return bool(previous)


async def _apply_removal(keys: dict, actor: str, event_by: str = None, via_request: bool = False) -> Optional[dict]:
    await _cancel_pending_approvals(keys)
    now = datetime.now(timezone.utc).isoformat()
    previous = await db.gri_omissions.find_one({**keys, **ACTIVE}, {"_id": 0, "history": 0})
    if previous:
        await db.gri_omissions.update_one(
            keys, {"$set": {"removed_at": now, "removed_by": actor, "request": None}, "$push": {"history": {"action": "removed", "at": now, "by": event_by or actor, "via_request": via_request}}})
    return previous


async def _approval_chain(org_id: str, disclosure_id: str, period: str) -> List[str]:
    from modules.approval_workflow.approver_chain import normalize_chain
    from modules.esg_questionnaire.service import esg_questionnaire_service as svc
    for key in await _question_keys(disclosure_id):
        chain = normalize_chain(await svc._find_question_assignment(org_id, key, period))
        if chain:
            return chain
    admins = await db.users.find({"organization_id": org_id, "role": {"$in": ["admin", "super_admin"]}, "is_deleted": {"$ne": True}}, {"_id": 0, "id": 1}).to_list(50)
    return [a["id"] for a in admins][:1]


async def _create_approval_request(keys: dict, kind: str, payload: dict, requester: dict, start_level: int = 1) -> str:
    """Creates the approver-queue request for an omission change; `requester` has id, name and email."""
    from shared.notifications import create_notification
    now = datetime.now(timezone.utc).isoformat()
    org_id, period, disclosure_id = keys["organization_id"], keys["reporting_period"], keys["disclosure_id"]
    await db.approval_requests.update_many(
        {"organization_id": org_id, "entity_type": "gri_omission", "entity_id": disclosure_id, "entity_snapshot.reporting_year": period, "status": "pending"},
        {"$set": {"status": "cancelled", "updated_at": now}})
    chain = await _approval_chain(org_id, disclosure_id, period)
    start_level = max(1, min(start_level, len(chain) or 1))
    approvers = chain[start_level - 1:start_level]
    steps_completed = [] if start_level == 1 else [{
        "id": str(uuid.uuid4()), "level": start_level - 1, "level_name": f"Level {start_level - 1}", "action": "approve",
        "actor_id": requester["id"], "actor_email": requester.get("email"), "actor_name": requester["name"],
        "comment": f"Requested by the Level {start_level - 1} approver (approved at that level)", "timestamp": now}]
    request_id = str(uuid.uuid4())
    await db.approval_requests.insert_one({
        "id": request_id, "organization_id": org_id, "workflow_id": f"gri_omission_{disclosure_id}",
        "workflow_name": f"GRI Omission Approval - {disclosure_id}", "entity_type": "gri_omission", "entity_id": disclosure_id,
        "entity_subtype": "general", "request_type": kind, "framework": "GRI", "section": "general",
        "entity_snapshot": {"framework": "GRI", "reporting_year": period, "disclosure_id": disclosure_id, "disclosure_title": await disclosure_title(disclosure_id), "type": kind, "payload": payload,
                            "reason": REASONS.get(payload.get("reason"), payload.get("reason")), "justification": payload.get("justification")},
        "status": "pending", "submitted_by": requester["id"], "submitted_by_name": requester["name"], "submitted_by_email": requester.get("email"),
        "submitted_at": now, "current_approvers": approvers, "current_level": start_level, "total_levels": max(len(chain), 1),
        "approval_chain": chain, "steps_completed": steps_completed, "created_at": now, "updated_at": now})
    verb = {"omit": "omit", "edit": "change the omission of", "remove": "report instead of omitting"}[kind]
    for approver_id in approvers:
        await create_notification(user_id=approver_id, org_id=org_id, title="Approval Required",
                                  message=f"{requester['name']} asked to {verb} GRI {disclosure_id}", notification_type="approval",
                                  link="/workflow/approver-queue", metadata={"entity_id": disclosure_id, "request_id": request_id})
    return request_id


async def _store_request(keys: dict, kind: str, payload: dict, current_user: dict, start_level: int = 1) -> None:
    now = datetime.now(timezone.utc).isoformat()
    actor = _actor(current_user)
    request_id = await _create_approval_request(keys, kind, payload, {"id": current_user.get("id"), "name": actor, "email": current_user.get("email")}, start_level)
    request = {"type": kind, "status": "pending", "payload": payload, "requested_by": current_user.get("id"),
               "requested_by_name": actor, "requested_at": now, "approval_request_id": request_id}
    event = {"action": "requested", "at": now, "by": actor, "reason": payload.get("reason"), "justification": payload.get("justification"), "request_type": kind}
    await db.gri_omissions.update_one(
        keys, {"$set": {"request": request}, "$setOnInsert": {"id": str(uuid.uuid4()), "active": False, "removed_at": None, "reason": payload.get("reason") or "", "justification": payload.get("justification") or ""}, "$push": {"history": event}}, upsert=True)


async def _ensure_approval_request(doc: dict) -> dict:
    """Requests made before approvals were routed through the approval engine get their queue entry on first read."""
    request = doc["request"]
    if request.get("status") != "pending" or request.get("approval_request_id"):
        return request
    keys = {"organization_id": doc["organization_id"], "reporting_period": doc["reporting_period"], "disclosure_id": doc["disclosure_id"]}
    requester = await db.users.find_one({"id": request.get("requested_by")}, {"_id": 0, "email": 1})
    request_id = await _create_approval_request(
        keys, request["type"], request.get("payload") or {},
        {"id": request.get("requested_by"), "name": request.get("requested_by_name") or "A user", "email": (requester or {}).get("email")})
    await db.gri_omissions.update_one(keys, {"$set": {"request.approval_request_id": request_id}})
    return {**request, "approval_request_id": request_id}


async def apply_approved_request(request: dict, approver: dict) -> None:
    """Called by the approval engine once the last level approves."""
    snap = request["entity_snapshot"]
    keys = {"organization_id": request["organization_id"], "reporting_period": snap["reporting_year"], "disclosure_id": snap["disclosure_id"]}
    requester, actor = request.get("submitted_by_name") or "requester", _actor(approver)
    by = f"{actor} (approved request by {requester})"
    label = f"GRI {snap['disclosure_id']} ({snap['reporting_year']})"
    if snap["type"] == "remove":
        previous = await _apply_removal(keys, requester, event_by=actor, via_request=True)
        await _audit(AuditAction.APPROVE, approver, snap["disclosure_id"], snap["reporting_year"], f"Approved request to report {label}; omission removed", _audit_values(previous) if previous else None)
    else:
        await _apply_omission(keys, snap["payload"], requester, request.get("submitted_by"), event_by=by)
        saved = (await get_omissions(request["organization_id"], snap["reporting_year"]))[snap["disclosure_id"]]
        await _audit(AuditAction.APPROVE, approver, snap["disclosure_id"], snap["reporting_year"], f"Approved omission request for {label}: {saved['reason_label']}", None, _audit_values(saved))


async def record_level_approval(request: dict, approver: dict) -> None:
    """History entry for an approval at a non-final level; the request then moves to the next level."""
    snap = request["entity_snapshot"]
    keys = {"organization_id": request["organization_id"], "reporting_period": snap["reporting_year"], "disclosure_id": snap["disclosure_id"]}
    await db.gri_omissions.update_one(keys, {"$push": {"history": {
        "action": "level_approved", "at": datetime.now(timezone.utc).isoformat(), "by": _actor(approver),
        "level": request.get("current_level"), "request_type": request.get("request_type")}}})


async def apply_rejected_request(request: dict, rejector: dict, comment: Optional[str]) -> None:
    snap = request["entity_snapshot"]
    keys = {"organization_id": request["organization_id"], "reporting_period": snap["reporting_year"], "disclosure_id": snap["disclosure_id"]}
    now, actor = datetime.now(timezone.utc).isoformat(), _actor(rejector)
    await db.gri_omissions.update_one(keys, {
        "$set": {"request.status": "rejected", "request.decided_by_name": actor, "request.decided_at": now, "request.decision_reason": comment},
        "$push": {"history": {"action": "request_rejected", "at": now, "by": actor, "reason": (snap.get("payload") or {}).get("reason"), "rejection_reason": comment}}})
    await _audit(AuditAction.REJECT, rejector, snap["disclosure_id"], snap["reporting_year"], f"Rejected omission request for GRI {snap['disclosure_id']} ({snap['reporting_year']}): {comment}")


async def _can_decide_request(request: dict, current_user: dict) -> bool:
    if request.get("status") != "pending":
        return False
    approval = await db.approval_requests.find_one({"id": request.get("approval_request_id")}, {"_id": 0, "current_approvers": 1, "status": 1})
    if not approval or approval.get("status") != "pending":
        return _is_admin(current_user)
    return _is_admin(current_user) or current_user.get("id") in (approval.get("current_approvers") or [])


@router.get("/gri-omissions")
async def list_gri_omissions(reporting_period: str = Query(..., min_length=4), current_user: dict = Depends(get_current_user)):
    org_id = _org(current_user)
    docs = await db.gri_omissions.find({"organization_id": org_id, "reporting_period": reporting_period, "request": {"$ne": None}}, {"_id": 0, "history": 0}).to_list(500)
    requests = {}
    for doc in docs:
        request = await _ensure_approval_request(doc)
        approval = await db.approval_requests.find_one({"id": request.get("approval_request_id")}, {"_id": 0, "current_level": 1, "total_levels": 1}) or {}
        requests[doc["disclosure_id"]] = {**request, "current_level": approval.get("current_level"), "total_levels": approval.get("total_levels"),
                                          "can_decide": await _can_decide_request(request, current_user)}
    return {"reporting_period": reporting_period, "reasons": REASONS, "omissions": await get_omissions(org_id, reporting_period, include_unlocked=True), "requests": requests}


@router.put("/gri-omissions")
async def save_gri_omission(payload: OmissionPayload, current_user: dict = Depends(get_current_user)):
    org_id = _org(current_user)
    _validate(payload)
    keys = {"organization_id": org_id, "reporting_period": payload.reporting_period, "disclosure_id": payload.disclosure_id}
    pending_key = await _pending_response_key(org_id, payload.disclosure_id, payload.reporting_period)
    if pending_key:
        raise HTTPException(status_code=409, detail="Cannot omit the disclosure as a response for this disclosure is awaiting approval")
    data = payload.model_dump()
    label = f"GRI {payload.disclosure_id} ({payload.reporting_period})"
    start_level = await _needs_approval(org_id, current_user, payload.disclosure_id, payload.reporting_period)
    if start_level:
        previous = await db.gri_omissions.find_one({**keys, **ACTIVE}, {"_id": 0, "history": 0})
        await _store_request(keys, "edit" if previous else "omit", data, current_user, start_level)
        await _audit(AuditAction.CREATE, current_user, payload.disclosure_id, payload.reporting_period,
                     f"Requested {'a change to the omission of' if previous else 'omission of'} {label} (pending approval)", None, _audit_values({**data, "disclosure_id": payload.disclosure_id}))
        return {"success": True, "pending_approval": True}
    previous = await db.gri_omissions.find_one({**keys, **ACTIVE}, {"_id": 0, "history": 0})
    await _apply_omission(keys, data, _actor(current_user), current_user.get("id"))
    saved = (await get_omissions(org_id, payload.reporting_period))[payload.disclosure_id]
    if previous:
        await _audit(AuditAction.UPDATE, current_user, payload.disclosure_id, payload.reporting_period, f"Changed omission of {label}", _audit_values(previous), _audit_values(saved))
    else:
        await _audit(AuditAction.CREATE, current_user, payload.disclosure_id, payload.reporting_period, f"Omitted {label}: {saved['reason_label']}", None, _audit_values(saved))
    return {"success": True, "pending_approval": False, "omission": saved}


@router.delete("/gri-omissions")
async def remove_gri_omission(disclosure_id: str = Query(...), reporting_period: str = Query(..., min_length=4),
                              current_user: dict = Depends(get_current_user)):
    org_id = _org(current_user)
    keys = {"organization_id": org_id, "reporting_period": reporting_period, "disclosure_id": disclosure_id}
    label = f"GRI {disclosure_id} ({reporting_period})"
    start_level = await _needs_approval(org_id, current_user, disclosure_id, reporting_period)
    if start_level:
        await _store_request(keys, "remove", {}, current_user, start_level)
        await _audit(AuditAction.UPDATE, current_user, disclosure_id, reporting_period, f"Requested to report {label} instead of omitting it (pending approval)")
        return {"success": True, "pending_approval": True}
    previous = await _apply_removal(keys, _actor(current_user))
    if previous:
        await _audit(AuditAction.DELETE, current_user, disclosure_id, reporting_period, f"Removed omission of {label}; it will be reported", _audit_values(previous))
    return {"success": True, "pending_approval": False, "removed": 1 if previous else 0}


@router.post("/gri-omissions/decision")
async def decide_gri_omission(payload: DecisionPayload, current_user: dict = Depends(get_current_user)):
    from modules.approval_workflow.models import ApprovalDecisionInput
    from modules.approval_workflow.service import ApprovalWorkflowService
    org_id = _org(current_user)
    if payload.decision not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="Decision must be approve or reject")
    doc = await db.gri_omissions.find_one(
        {"organization_id": org_id, "reporting_period": payload.reporting_period, "disclosure_id": payload.disclosure_id, "request.status": "pending"}, {"_id": 0, "request": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="No pending omission request")
    doc["request"] = await _ensure_approval_request({**doc, "organization_id": org_id, "reporting_period": payload.reporting_period, "disclosure_id": payload.disclosure_id})
    if payload.decision == "reject" and not (payload.reason or "").strip():
        raise HTTPException(status_code=400, detail="A reason is required to reject")
    ok, message, _ = await ApprovalWorkflowService.make_decision(
        doc["request"]["approval_request_id"], ApprovalDecisionInput(action=payload.decision, comment=(payload.reason or "").strip() or None), current_user)
    if not ok:
        raise HTTPException(status_code=403, detail=message)
    return {"success": True, "decision": payload.decision, "message": message}


@router.put("/gri-omissions/requests/{request_id}")
async def update_omission_request(request_id: str, payload: OmissionPayload, current_user: dict = Depends(get_current_user)):
    """An approver (or admin) can correct the reason/explanation of a pending omission request before deciding."""
    org_id = _org(current_user)
    approval = await db.approval_requests.find_one(
        {"id": request_id, "organization_id": org_id, "entity_type": "gri_omission", "status": "pending"}, {"_id": 0})
    if not approval:
        raise HTTPException(status_code=404, detail="No pending omission request")
    if not (_is_admin(current_user) or current_user.get("id") in (approval.get("current_approvers") or [])):
        raise HTTPException(status_code=403, detail="Only the current approver or an admin can edit this request")
    if approval.get("request_type") == "remove":
        raise HTTPException(status_code=400, detail="A request to report instead has no reason to edit")
    _validate(payload)
    snap = approval["entity_snapshot"]
    data = {**payload.model_dump(), "disclosure_id": snap["disclosure_id"], "reporting_period": snap["reporting_year"]}
    now = datetime.now(timezone.utc).isoformat()
    await db.approval_requests.update_one({"id": request_id}, {"$set": {
        "entity_snapshot.payload": data, "entity_snapshot.reason": REASONS[payload.reason],
        "entity_snapshot.justification": payload.justification.strip(), "updated_at": now}})
    keys = {"organization_id": org_id, "reporting_period": snap["reporting_year"], "disclosure_id": snap["disclosure_id"]}
    await db.gri_omissions.update_one(keys, {"$set": {"request.payload": data}, "$push": {"history": {
        "action": "requested", "at": now, "by": f"{_actor(current_user)} (edited the request)", "reason": payload.reason,
        "justification": payload.justification.strip(), "request_type": approval["request_type"]}}})
    await _audit(AuditAction.UPDATE, current_user, snap["disclosure_id"], snap["reporting_year"],
                 f"Edited the omission request for GRI {snap['disclosure_id']} ({snap['reporting_year']}) before approval",
                 _audit_values({**snap.get("payload", {}), "disclosure_id": snap["disclosure_id"], "reporting_period": snap["reporting_year"]}), _audit_values(data))
    return {"success": True}
