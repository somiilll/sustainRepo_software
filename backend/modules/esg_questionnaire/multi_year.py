"""Questions whose answer carries earlier-year columns that are also stored as those years' own rows."""
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from shared.database.mongo import db

MULTI_YEAR_QUESTIONS = {"brsr_a_turnover_rate"}
EARLIER_YEAR_KEYS = (("previous_fy", 1), ("prior_fy", 2))


def earlier_period(reporting_year: str, years_back: int) -> Optional[str]:
    match = re.search(r"(\d{4})-(\d{4})", reporting_year or "")
    if not match:
        return None
    start = int(match[1]) - years_back
    return f"FY {start}-{start + 1}"


async def propagate_earlier_years(org_id: str, question_key: str, reporting_year: str, value: Any, section: str = "section_a") -> None:
    """Writes the previous/prior-year columns of an approved answer into those years' own rows (as their current_fy)."""
    if question_key not in MULTI_YEAR_QUESTIONS or not isinstance(value, dict):
        return
    now = datetime.now(timezone.utc).isoformat()
    for key, years_back in EARLIER_YEAR_KEYS:
        period, block = earlier_period(reporting_year, years_back), value.get(key)
        if not period or not isinstance(block, dict):
            continue
        await db.organization_esg_responses.update_one(
            {"org_id": org_id, "question_key": question_key, "reporting_year": period},
            {"$set": {"value": {"current_fy": block}, "status": "completed", "framework": "BRSR", "section": section, "earlier_year_row": True, "updated_at": now},
             "$setOnInsert": {"id": str(uuid.uuid4()), "org_id": org_id, "organization_id": org_id, "question_key": question_key,
                              "reporting_year": period, "created_at": now}},
            upsert=True)


async def fill_earlier_years(org_id: str, framework: str, reporting_year: str, responses: dict) -> None:
    """Shows the previous/prior-year columns from those years' own rows, unless the KPI fills the question."""
    from modules.kpi_source.service import undecided_keys
    kpi_filled = set(await undecided_keys(org_id, framework, sorted(MULTI_YEAR_QUESTIONS), reporting_year))
    for key in MULTI_YEAR_QUESTIONS - kpi_filled:
        value = dict(responses.get(key) or {})
        for field, years_back in EARLIER_YEAR_KEYS:
            period = earlier_period(reporting_year, years_back)
            row = None if value.get(field) or not period else await db.organization_esg_responses.find_one(
                {"org_id": org_id, "question_key": key, "reporting_year": period}, {"_id": 0, "value": 1})
            block = ((row or {}).get("value") or {}).get("current_fy") if isinstance((row or {}).get("value"), dict) else None
            if block:
                value[field] = block
        if value:
            responses[key] = value
