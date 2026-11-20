"""Who fills a BRSR/GRI question that ESG KPIs can also fill: the KPI sync (default) or a person who overwrote it."""
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set

from shared.database.mongo import db
from modules.sustainability_config.service import resolve_organization_settings

COLLECTION = "kpi_source_decisions"
KPI, MANUAL = "kpi", "manual"
SUPPORTED_FRAMEWORKS = ("BRSR", "GRI")


def _fw(framework: str) -> str:
    return (framework or "").upper()


async def mapping_enabled(org_id: str, framework: str) -> bool:
    if _fw(framework) not in SUPPORTED_FRAMEWORKS:
        return False
    settings = await resolve_organization_settings(org_id)
    return bool(settings[f"esg_to_{_fw(framework).lower()}_mapping_enabled"])


async def manual_question_keys(org_id: str, framework: str, period: str) -> Set[str]:
    rows = await db[COLLECTION].find(
        {"organization_id": org_id, "framework": _fw(framework), "reporting_period": period, "mode": MANUAL}, {"_id": 0, "question_key": 1}
    ).to_list(2000)
    return {r["question_key"] for r in rows}


async def kpi_categories(framework: str, question_keys: List[str]) -> Dict[str, List[str]]:
    """ESG KPI category names that feed each question, from the active exact-destination mappings."""
    mappings = await db.kpi_framework_mappings.find(
        {"framework": _fw(framework), "question_key": {"$in": question_keys}, "is_active": {"$ne": False}, "mapping_status": "exact_destination"},
        {"_id": 0, "question_key": 1, "source_kpi_ids": 1, "kpi_id": 1},
    ).to_list(5000)
    kpi_ids = {k for m in mappings for k in (m.get("source_kpi_ids") or [m.get("kpi_id")]) if k}
    defs = {d["id"]: d for d in await db.esg_kpi_definitions.find({"id": {"$in": list(kpi_ids)}}, {"_id": 0, "id": 1, "category_name": 1}).to_list(len(kpi_ids) or 1)}
    result: Dict[str, List[str]] = {}
    for m in mappings:
        names = [defs[k]["category_name"] for k in (m.get("source_kpi_ids") or [m.get("kpi_id")]) if k in defs and defs[k].get("category_name")]
        result.setdefault(m["question_key"], [])
        result[m["question_key"]].extend(n for n in names if n not in result[m["question_key"]])
    return result


async def check(org_id: str, framework: str, question_keys: List[str], period: str) -> List[Dict]:
    """KPI-fed questions among question_keys, each with its categories and the current mode."""
    if not await mapping_enabled(org_id, framework):
        return []
    categories = await kpi_categories(framework, question_keys)
    manual = await manual_question_keys(org_id, framework, period)
    return [{"question_key": k, "categories": categories[k], "mode": MANUAL if k in manual else KPI} for k in question_keys if k in categories]


async def undecided_keys(org_id: str, framework: str, question_keys: List[str], period: str) -> List[str]:
    """KPI-fed questions that are still in KPI mode (a person may not fill them without overwriting)."""
    return [c["question_key"] for c in await check(org_id, framework, question_keys, period) if c["mode"] == KPI]


async def set_mode(org_id: str, framework: str, question_key: str, period: str, mode: str, user: Dict) -> None:
    now = datetime.now(timezone.utc).isoformat()
    key = {"organization_id": org_id, "framework": _fw(framework), "question_key": question_key, "reporting_period": period}
    await db[COLLECTION].update_one(
        key, {"$set": {"mode": mode, "decided_by": user["id"], "decided_by_name": user.get("full_name") or user.get("email"), "decided_at": now},
              "$setOnInsert": {"id": str(uuid.uuid4())}}, upsert=True)
    if mode == KPI:
        from modules.esg_assignments.assignment_service_v2 import assignment_service_v2
        for assignment in await db.esg_assignments.find(
                {"organization_id": org_id, "entity_type": "question", "entity_id": question_key, "reporting_period": period}, {"_id": 0, "id": 1}).to_list(50):
            await assignment_service_v2.delete_assignment(assignment["id"], user["id"])


async def question_keys_for_section(framework: str, section_id: Optional[str]) -> List[str]:
    """Question keys of a framework section (BRSR principle/section or GRI topic/disclosure)."""
    if not section_id:
        return []
    pattern = {"$regex": f"^{_fw(framework)}$", "$options": "i"}
    query = {"$and": [
        {"$or": [{"framework": pattern}, {"frameworks": pattern}] + ([{"framework": None}, {"framework": {"$exists": False}}] if _fw(framework) == "BRSR" else [])},
        {"$or": [{"brsr_section": section_id}, {"topic": section_id}, {"brsr_principle": section_id}, {"disclosure_id": section_id}]},
    ]}
    configs = await db.esg_question_configs.find(query, {"_id": 0, "question_key": 1, "sub_questions": 1}).to_list(2000)
    keys: List[str] = []
    for config in configs:
        keys.append(config["question_key"])
        keys.extend(sub.get("response_key") or sub.get("key") for sub in config.get("sub_questions") or [] if sub.get("response_key") or sub.get("key"))
    return keys
