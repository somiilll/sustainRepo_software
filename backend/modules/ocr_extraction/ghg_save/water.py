"""Copies an uploaded OCR document into the evidence store, once per save run."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from r2_storage import get_r2_storage

from .saver import SaveError


async def evidence_files(db, org: str, user: dict, file_key: str | None, filename: str, cache: dict) -> list[dict]:
    if not file_key:
        return []
    if file_key not in cache:
        r2 = get_r2_storage()
        content, ctype = await r2.get_file("ocr_temp", file_key)
        up = await r2.upload_file(file_content=content, filename=filename, bucket_type="esg_metrics", content_type=ctype or "application/octet-stream", organization_id=org)
        if not up or not up.get("key"):
            raise SaveError("The source document could not be stored as evidence")
        fid = str(uuid.uuid4())
        await db.uploaded_files.insert_one({"id": fid, "original_filename": filename, "stored_filename": up["key"], "bucket_name": up.get("bucket"), "bucket_type": "esg_metrics",
                                            "r2_key": up["key"], "file_size": len(content), "content_type": ctype or "application/octet-stream", "organization_id": org,
                                            "uploaded_by": user.get("id"), "uploaded_at": datetime.now(timezone.utc).isoformat(), "source": "ocr_extraction"})
        cache[file_key] = {"id": fid, "file_id": fid, "filename": filename, "file_type": ctype or "application/octet-stream", "file_size": len(content),
                           "upload_url": f"/api/files/{fid}", "uploaded_at": datetime.now(timezone.utc).isoformat(), "uploaded_by": user.get("id") or ""}
    return [cache[file_key]]
