"""Remove files an approver added to a proposal that was then rejected, cancelled or auto-rejected."""
import logging
from typing import Dict

from shared.database.mongo import db
from shared.helpers.uploaded_files import delete_unreferenced_files, extract_uploaded_file_ids

logger = logging.getLogger(__name__)
OPEN_STATUSES = ["pending", "in_review", "changes_requested"]


async def discard_approver_added_files(proposal: Dict) -> int:
    edits = proposal.get("approver_edits") or []
    modified = (proposal.get("approver_modifications") or {}).get("modified_data")
    if not (edits or modified or proposal.get("original_proposal_data")):
        return 0
    candidates = (
        extract_uploaded_file_ids(proposal.get("entity_snapshot"))
        | extract_uploaded_file_ids(modified)
        | extract_uploaded_file_ids([e.get("after") for e in edits])
    ) - extract_uploaded_file_ids(proposal.get("original_proposal_data")) - extract_uploaded_file_ids([e.get("before") for e in edits])
    if not candidates:
        return 0
    try:
        in_other_requests = {
            file_id
            async for other in db.approval_requests.find(
                {"organization_id": proposal.get("organization_id"), "status": {"$in": OPEN_STATUSES}, "id": {"$ne": proposal.get("id")}}, {"_id": 0})
            for file_id in extract_uploaded_file_ids(other)
        }
        deleted, _ = await delete_unreferenced_files(db, candidates - in_other_requests)
        return deleted
    except Exception as exc:
        logger.warning("Approver-added file cleanup failed for proposal %s: %s", proposal.get("id"), exc)
        return 0
