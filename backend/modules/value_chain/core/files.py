"""Uploaded files: evidence, BOMs, invoices. Kept in object storage by id, never by the user's file name."""
import re

from fastapi import HTTPException, UploadFile

from r2_storage import get_r2_storage

from .store import store

MAX_BYTES = 10 * 1024 * 1024
ALLOWED = {
    ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".csv": "text/csv",
}
MAGIC = {".pdf": b"%PDF", ".png": b"\x89PNG", ".jpg": b"\xff\xd8", ".jpeg": b"\xff\xd8", ".xlsx": b"PK"}


BUCKET = "supplier_assessment"


def _key(file_id: str) -> str:
    return f"value_chain/uploads/{file_id}.bin"


def safe_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._ -]", "_", name or "file")[:120]


async def save_upload(file: UploadFile, *, customer_id: str, supplier_id: str, assignment_id: str, uploader: str, kind: str) -> tuple[dict, bytes]:
    name = safe_name(file.filename or "file")
    ext = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in ALLOWED:
        raise HTTPException(415, "File type not allowed. Use PDF, PNG, JPG, XLSX or CSV.")
    raw = await file.read(MAX_BYTES + 1)             # stop reading at the limit
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "File is larger than 10 MB")
    if not raw:
        raise HTTPException(422, "The file is empty")
    if ext in MAGIC and not raw.startswith(MAGIC[ext]):
        raise HTTPException(415, "The file content does not match its type")
    doc = await store.files.insert({"customer_id": customer_id, "supplier_id": supplier_id, "assignment_id": assignment_id,
                                    "name": name, "mime": ALLOWED[ext], "size": len(raw), "kind": kind, "uploaded_by": uploader})
    up = await get_r2_storage().upload_file(raw, name, BUCKET, ALLOWED[ext], object_key=_key(doc["id"]))
    if up.get("error"):
        await store.files.delete(doc["id"])
        raise HTTPException(415, up["error"])
    return doc, raw


async def read_file(file_id: str) -> bytes:
    try:
        return (await get_r2_storage().get_file(BUCKET, _key(file_id)))[0]
    except FileNotFoundError:
        raise HTTPException(404, "File not found")
