"""Keeps the BRSR Section A answers that come from the organization profile saved, like the KPI autofill does."""
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from shared.audit_trail import ORG_PROFILE_ACTOR, AuditAction, AuditSource, audit_trail_service, planned_value_changes
from shared.database.mongo import db


def _entity_name(org: Dict[str, Any]) -> Optional[str]:
    return (org.get("name") or "").strip() or None


def _corporate_address(org: Dict[str, Any]) -> Optional[Dict[str, str]]:
    address = {"address": org.get("corporate_address"), "city": org.get("city"), "state": org.get("state"),
               "country": org.get("country") or "India", "pincode": org.get("pincode")}
    return {k: v for k, v in address.items() if v} if any(address[k] for k in ("address", "city", "state", "pincode")) else None


ORG_PROFILE_FIELDS = {"brsr_a_entity_name": _entity_name, "brsr_a_corporate_address": _corporate_address}


async def sync_org_profile_answers(org_id: str, reporting_period: str, triggered_by: Optional[str] = None) -> int:
    """Fill or refresh profile-derived answers. An answer someone has edited is left alone."""
    org = await db.organizations.find_one({"id": org_id}, {"_id": 0}) or {}
    now = datetime.now(timezone.utc).isoformat()
    updated = 0
    for question_key, build in ORG_PROFILE_FIELDS.items():
        new_value = build(org)
        if new_value is None:
            continue
        query = {"org_id": org_id, "question_key": question_key, "reporting_year": reporting_period}
        existing = await db.organization_esg_responses.find_one(query, {"_id": 0, "value": 1, "org_profile_value": 1, "status": 1}) or {}
        if "value" in existing and existing["value"] != existing.get("org_profile_value"):
            continue
        if existing.get("value") == new_value and existing.get("status") == "completed":
            continue
        await db.organization_esg_responses.update_one(query, {
            "$set": {"framework": "BRSR", "section": "section_a", "value": new_value, "org_profile_value": new_value, "status": "completed", "updated_at": now},
            "$setOnInsert": {"id": str(uuid.uuid4()), "org_id": org_id, "organization_id": org_id, "question_key": question_key, "reporting_year": reporting_period, "created_at": now},
        }, upsert=True)
        changes = planned_value_changes(existing.get("value"), {"value": new_value}, {})
        await audit_trail_service.record_system_changes(
            framework="BRSR", organization_id=org_id, reporting_period=reporting_period, question_key=question_key, changes=changes,
            source=AuditSource(type="org_profile", triggered_by_user_id=triggered_by), action=AuditAction.ORG_PROFILE_SYNCED,
            actor=ORG_PROFILE_ACTOR, scalar=isinstance(new_value, str), state_token=now,
        )
        updated += 1
    return updated
