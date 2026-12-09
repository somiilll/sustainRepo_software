"""GRI 306 (2016) Effluents and Waste as a topic of its own, and the standard year stored on every GRI question; idempotent, run on startup."""
import logging
from datetime import datetime, timezone

from shared.database.mongo import db

logger = logging.getLogger(__name__)

TOPIC_ID, TOPIC = "306-2016", "Effluents and Waste"
QUESTIONS = [
    ("306-1", "Water discharge by quality and destination", "a",
     "Total volume of planned and unplanned water discharges by destination, and the standards or methods used to decide the quality of the water."),
    ("306-2", "Waste by type and disposal method", "a",
     "Total weight of hazardous waste by disposal method (reuse, recycling, composting, recovery, incineration, landfill, on-site storage, other), and how the disposal method was determined."),
    ("306-2", "Waste by type and disposal method", "b",
     "Total weight of non-hazardous waste by disposal method (reuse, recycling, composting, recovery, incineration, landfill, on-site storage, other), and how the disposal method was determined."),
    ("306-3", "Significant spills", "a", "Total number and total volume of recorded significant spills."),
    ("306-3", "Significant spills", "b", "The following additional information for each spill that was reported in the organization's financial statements."),
    ("306-3", "Significant spills", "c", "Impacts of significant spills."),
    ("306-4", "Transport of hazardous waste", "a",
     "Total weight of hazardous waste transported, imported, exported or treated, and the percentage shipped internationally."),
    ("306-5", "Water bodies affected by water discharges and/or runoff", "a",
     "Water bodies and related habitats significantly affected by water discharges or runoff, with their size, protection status and biodiversity value."),
]


def _key(disclosure: str, letter: str) -> str:
    return f"gri_{disclosure.replace('-', '_')}_2016_{letter}"


async def seed_gri_years() -> None:
    now = datetime.now(timezone.utc).replace(tzinfo=None).isoformat(sep=" ")
    for order, (disclosure, name, letter, text) in enumerate(QUESTIONS, 1):
        await db.esg_question_configs.update_one(
            {"question_key": _key(disclosure, letter)},
            {"$set": {"framework": "GRI", "section": "environment", "disclosure_id": f"{disclosure} (2016)", "disclosure_name": name, "material_topic": TOPIC,
                      "material_topic_id": TOPIC_ID, "question_order": order, "description": text, "input_type": "textarea", "response_mode": "single",
                      "is_required": True, "validation_rules": {"max_length": 10000}, "sub_questions": [],
                      "visibility_conditions": {"material_topic_required": TOPIC_ID}, "standard_year": "2016", "updated_at": now},
             "$setOnInsert": {"created_at": now}}, upsert=True)
    from modules.materiality.reference import gri_catalog as gri
    for topic_id, family in gri.FAMILIES.items():
        if family["kind"] != "gri":
            continue
        await db.esg_question_configs.update_many({"framework": "GRI", "material_topic_id": topic_id, "standard_year": {"$exists": False}},
                                                  {"$set": {"standard_year": family["versions"][0]["year"]}})
    await db.esg_question_configs.update_many({"framework": "GRI", "material_topic_id": {"$in": ["1", "2", "3"]}, "standard_year": {"$exists": False}},
                                              {"$set": {"standard_year": "2021"}})
    logger.info("GRI standard years stored on question configs")
