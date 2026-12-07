"""Questions of custom materiality topics: stored in esg_question_configs with an organization_id so only that organization sees them."""
from typing import Any


def visible_to(org_id: str) -> dict:
    return {"$or": [{"organization_id": {"$exists": False}}, {"organization_id": org_id}]}


def scoped(query: dict, org_id: str) -> dict:
    return {"$and": [query, visible_to(org_id)]}


def topic_disclosure_id(topic_id: str) -> str:
    return f"MA-{topic_id}"


def question_key(topic_id: str, qid: str) -> str:
    return f"ma_{topic_id}_{qid}"


def config_docs(org_id: str, topic: dict) -> list[dict]:
    """One esg_question_configs document per question of a custom topic."""
    did = topic_disclosure_id(topic["id"])
    out: list[dict[str, Any]] = []
    for i, q in enumerate(topic.get("questions") or [], 1):
        num = q.get("type") == "number"
        out.append({"question_key": question_key(topic["id"], q["id"]), "framework": "GRI", "section": topic.get("section") or "governance", "disclosure_id": did,
                    "disclosure_name": topic["name"], "material_topic": topic["name"], "material_topic_id": did, "question_order": i,
                    "description": q["text"], "input_type": "number" if num else "textarea", "response_mode": "single", "is_required": False,
                    "unit": q.get("unit") or None, "disclosure_description": topic.get("description") or "", "organization_id": org_id, "custom_topic": True,
                    "validation_rules": {} if num else {"max_length": 10000}})
    return out
