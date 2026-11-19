from typing import List, Optional

from shared.database.mongo import db


async def report_evidence_snapshot(organization_id: str, framework: Optional[str], question_key: str, reporting_period: Optional[str]) -> List[dict]:
    """Evidence attached to a BRSR/GRI question for a period, kept with each submitted response."""
    if not framework:
        return []
    query = {"organization_id": organization_id, "framework": framework.lower(), "question_key": question_key, "state": {"$ne": "removed"}}
    if reporting_period:
        query["reporting_period"] = reporting_period
    rows = await db.report_evidence.find(query, {"_id": 0, "id": 1, "file_id": 1, "filename": 1, "size": 1, "uploaded_by_name": 1, "uploaded_at": 1, "state": 1}).sort("uploaded_at", 1).to_list(200)
    return rows
