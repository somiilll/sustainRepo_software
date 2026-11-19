import re
from typing import Any, Iterable, Optional, Set

from r2_storage import get_r2_storage


_FILE_ID_URL_PATTERN = re.compile(r"/api/files/([A-Za-z0-9\-]+)")


def extract_uploaded_file_ids(value: Any) -> Set[str]:
    if value is None:
        return set()
    if isinstance(value, str):
        return set(_FILE_ID_URL_PATTERN.findall(value))
    if isinstance(value, list):
        return set().union(*(extract_uploaded_file_ids(item) for item in value)) if value else set()
    if isinstance(value, dict):
        file_ids = {
            value[key]
            for key in ("file_id", "fileId")
            if isinstance(value.get(key), str) and value[key]
        }
        for key, item in value.items():
            if key not in {"file_id", "fileId"}:
                file_ids.update(extract_uploaded_file_ids(item))
        return file_ids
    return set()


async def delete_uploaded_files(database, file_ids: Iterable[str]) -> int:
    ids = list(dict.fromkeys(file_id for file_id in file_ids if file_id))
    if not ids:
        return 0

    records = await database.uploaded_files.find(
        {"id": {"$in": ids}}, {"_id": 0}
    ).to_list(len(ids))
    storage = get_r2_storage()
    for record in records:
        bucket_type = record.get("bucket_type")
        r2_key = record.get("r2_key")
        if bucket_type and r2_key:
            deleted = await storage.delete_file(bucket_type, r2_key)
            if not deleted:
                raise RuntimeError("R2 did not confirm file deletion")

    if not records:
        return 0
    result = await database.uploaded_files.delete_many({"id": {"$in": [record["id"] for record in records]}})
    return result.deleted_count


_REFERENCE_COLLECTIONS = (
    ("emission_records", "organization_id"), ("approved_emission_records", "organization_id"),
    ("environment_records", "org_id"), ("social_records", "org_id"), ("governance_records", "org_id"),
    ("esg_record_drafts", "organization_id"),
)


async def is_file_referenced(
    database, file_id: str, organization_id: Optional[str],
    excluding: Iterable[tuple] = (), excluding_report_evidence_ids: Iterable[str] = (),
) -> bool:
    """True when any record, draft or report-evidence row (other than the excluded ones) still points at the file."""
    excluded = set(excluding)
    org_filter = {"organization_id": organization_id} if organization_id else {}
    if await database.report_evidence.find_one(
        {**org_filter, "file_id": file_id, "id": {"$nin": list(excluding_report_evidence_ids)}, "state": {"$ne": "removed"}}, {"_id": 0, "id": 1}
    ):
        return True
    for name, org_key in _REFERENCE_COLLECTIONS:
        query = {org_key: organization_id} if organization_id else {}
        async for doc in database[name].find(query, {"_id": 0}):
            if (name, doc.get("id")) in excluded:
                continue
            if file_id in extract_uploaded_file_ids(doc):
                return True
    return False


async def delete_unreferenced_files(
    database, file_ids: Iterable[str], excluding: Iterable[tuple] = (), excluding_report_evidence_ids: Iterable[str] = (),
) -> tuple:
    """Delete files nothing else uses from R2; shared files are kept. Returns (deleted_count, kept_ids)."""
    ids = list(dict.fromkeys(file_id for file_id in file_ids if file_id))
    unreferenced, kept = [], []
    for file_id in ids:
        file_doc = await database.uploaded_files.find_one({"id": file_id}, {"_id": 0, "organization_id": 1})
        if await is_file_referenced(database, file_id, (file_doc or {}).get("organization_id"), excluding, excluding_report_evidence_ids):
            kept.append(file_id)
        else:
            unreferenced.append(file_id)
    return await delete_uploaded_files(database, unreferenced), kept


async def delete_unreferenced_emission_files(
    database, file_ids: Iterable[str], excluding_record_id: str | None = None, excluding_record_ids: Optional[Iterable[str]] = None,
) -> int:
    """Delete evidence only when nothing else (any record in the org) still references its file."""
    excluded_ids = set(excluding_record_ids or [])
    if excluding_record_id:
        excluded_ids.add(excluding_record_id)
    excluding = [(name, record_id) for record_id in excluded_ids for name in ("emission_records", "approved_emission_records")]
    deleted, _ = await delete_unreferenced_files(database, file_ids, excluding)
    return deleted
