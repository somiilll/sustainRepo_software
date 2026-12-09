"""GRI 1 (Foundation) and GRI 3 (Material Topics) disclosures for the GRI general section; upserted on startup, nothing is removed."""
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List

from shared.database.mongo import db

logger = logging.getLogger(__name__)

GRI_1 = ("1", "Foundation")
GRI_3 = ("3", "Material topics")
TEXT = "textarea"
SUBS = "sub_questions"


def _q(std, disclosure, name, order, letter, text, subs=None) -> Dict[str, Any]:
    topic_id, topic = std
    key = f"gri_{disclosure.replace('-', '_')}_{letter}"
    config = {
        "question_key": key, "framework": "GRI", "section": "general", "disclosure_id": disclosure, "disclosure_name": name,
        "material_topic": topic, "material_topic_id": topic_id, "question_order": order, "description": text,
        "input_type": SUBS if subs else TEXT, "response_mode": "single", "is_required": False, "validation_rules": {"max_length": 10000},
    }
    if subs:
        config["sub_questions"] = [{"sub_key": k, "label": label} for k, label in subs]
    return config


REQUIREMENTS = [
    ("1-1", "Requirement 1: Apply the reporting principles",
     "Describe how the organization applied the reporting principles: accuracy, balance, clarity, comparability, completeness, sustainability context, timeliness and verifiability."),
    ("1-2", "Requirement 2: Report the disclosures in GRI 2: General Disclosures 2021",
     "Confirm that all disclosures in GRI 2: General Disclosures 2021 are reported, and refer to any omissions with their reasons."),
    ("1-3", "Requirement 3: Determine material topics",
     "Describe how the organization determined its material topics, and which Sector Standards were taken into account."),
    ("1-4", "Requirement 4: Report the disclosures in GRI 3: Material Topics 2021",
     "Confirm that the disclosures in GRI 3: Material Topics 2021 are reported for each material topic."),
    ("1-5", "Requirement 5: Report the disclosures from the GRI Topic Standards for each material topic",
     "List the GRI Topic Standards used to report on each material topic."),
    ("1-6", "Requirement 6: Provide reasons for omission for disclosures and requirements that the organization cannot comply with",
     "Summarize any disclosures or requirements that are omitted. The reason and explanation for each are recorded with the Omit option on the disclosure itself."),
    ("1-7", "Requirement 7: Publish a GRI content index",
     "State where the GRI content index is published (for example a report section or web link)."),
    ("1-8", "Requirement 8: Provide a statement of use",
     "Provide the statement of use, for example: The organization has reported the information cited in this GRI content index for the period [date] with reference to the GRI Standards."),
    ("1-9", "Requirement 9: Notify GRI",
     "Confirm whether GRI has been notified of the use of the GRI Standards, and give the date of notification."),
]

GRI_3_3_SUBS = [
    ("3-3", "Management of material topics", 1, "a",
     "Describe its actual and potential, negative and positive impacts on the economy, environment, and people, including impacts on their human rights.", None),
    ("3-3", "Management of material topics", 2, "b",
     "Report whether the organization is involved with the negative impacts through its activities or as a result of its business relationships, and describe the activities or business relationships.", None),
    ("3-3", "Management of material topics", 3, "c",
     "Describe its policies or commitments regarding the material topic.", None),
    ("3-3", "Management of material topics", 4, "d", "Describe actions taken to manage the topic and related impacts, including:", [
        ("i", "actions to prevent or mitigate potential negative impacts"),
        ("ii", "actions to address actual negative impacts, including actions to provide for or cooperate in their remediation"),
        ("iii", "actions to manage actual and potential positive impacts"),
    ]),
    ("3-3", "Management of material topics", 5, "e", "Report the following information about tracking the effectiveness of the actions taken:", [
        ("i", "processes used to track the effectiveness of the actions"),
        ("ii", "goals, targets, and indicators used to evaluate progress"),
        ("iii", "the effectiveness of the actions, including progress toward the goals, targets, and indicators"),
        ("iv", "lessons learned and how these have been incorporated into the organization's operational policies and procedures"),
    ]),
    ("3-3", "Management of material topics", 6, "f",
     "Describe how engagement with stakeholders has informed the actions taken and how it has informed whether the actions have been effective.", None),
]


def foundation_configs() -> List[Dict[str, Any]]:
    configs = [_q(GRI_1, number, name, 1, "a", text) for number, name, text in REQUIREMENTS]
    configs.append(_q(GRI_1, "1-8", REQUIREMENTS[7][1], 2, "b", "Specify the GRI 1 version used (for example GRI 1: Foundation 2021)."))
    configs.append(_q(GRI_1, "1-8", REQUIREMENTS[7][1], 3, "c", "List the applicable GRI Sector Standard(s), if any."))
    configs += [
        _q(GRI_3, "3-1", "Process to determine material topics", 1, "a",
           "Describe the process it has followed to determine its material topics, including how it has identified actual and potential, negative and positive impacts on the economy, environment, and people, including impacts on their human rights, across its activities and business relationships, and how it has prioritized the impacts for reporting based on their significance."),
        _q(GRI_3, "3-1", "Process to determine material topics", 2, "b",
           "Specify the stakeholders and experts whose views have informed the process of determining its material topics."),
        _q(GRI_3, "3-2", "List of material topics", 1, "a", "List its material topics."),
        _q(GRI_3, "3-2", "List of material topics", 2, "b",
           "Report changes to the list of material topics compared to the previous reporting period."),
    ]
    configs += [_q(GRI_3, d, n, o, letter, text, subs) for d, n, o, letter, text, subs in GRI_3_3_SUBS]
    return configs


async def seed_gri_foundation() -> int:
    now = datetime.now(timezone.utc).isoformat()
    configs = foundation_configs()
    for config in configs:
        await db.esg_question_configs.update_one(
            {"question_key": config["question_key"]},
            {"$set": {**config, "updated_at": now}, "$setOnInsert": {"created_at": now}}, upsert=True)
    return len(configs)
