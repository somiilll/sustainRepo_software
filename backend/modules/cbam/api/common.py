"""Small helpers shared by the API routers."""
import re

from fastapi import HTTPException, UploadFile
from fastapi.responses import Response

from r2_storage import get_r2_storage

from ..core import db

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _safe(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("_")


def _404(x):
    if x is None:
        raise HTTPException(404, "Not found")
    return x


async def _store(file: UploadFile) -> str:
    name = f"{db.new_id()}_{''.join(c for c in file.filename if c.isalnum() or c in '._-')}"
    up = await get_r2_storage().upload_file(await file.read(), name, "esg_reporting_evidence", file.content_type or "application/octet-stream", object_key=f"cbam/{name}")
    if up.get("error"):
        raise HTTPException(415, up["error"])
    return name


def download(data: bytes, media_type: str, filename: str) -> Response:
    return Response(data, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{_safe(filename)}"'})
