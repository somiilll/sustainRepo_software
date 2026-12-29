"""Lines of a running job, saved part by part so they can be looked at (read only) before the job finishes."""
from __future__ import annotations

import time

from extractor_core import environment

from .store import DB

PAGE = 50
CHUNK = 2000      # lines per stored document, well under the document size limit


def _classification(item: dict, decision: dict, tax) -> str:
    kind = (item.get("env") or {}).get("kind") or environment.candidate(decision)
    if environment.water_by_code(item) or kind == "water":
        return "Water"
    if kind == "waste":
        return "Waste"
    if factor := decision.get("factor_match"):
        return f"{factor.get('category')} · {factor.get('name')}"
    activity = decision.get("activity_id")
    return tax.get(activity)["label"] if activity else "Not identified"


def save(org: str, job_id: str, items: list[dict], decisions: dict, tax) -> None:
    lines = [{"file": it["source"].get("file"), "row": it["source"].get("row"), "item": str(it.get("description_en") or it.get("description") or "")[:200],
              "quantity": it.get("quantity"), "unit": it.get("unit"), "amount": it.get("amount"), "currency": it.get("currency"),
              "classification": _classification(it, decisions.get(it["group_key"], {}), tax)} for it in items]
    for at in range(0, len(lines), CHUNK):
        part = lines[at:at + CHUNK]
        DB.ocr_ext_partial.insert_one({"organization_id": org, "job_id": job_id, "count": len(part), "lines": part, "deleted_at": None})


def page(org: str, job_id: str, number: int) -> dict:
    parts = list(DB.ocr_ext_partial.find({"organization_id": org, "job_id": job_id, "deleted_at": None}, {"count": 1}).sort("_id", 1))
    total = sum(p["count"] for p in parts)
    rows, skip = [], number * PAGE
    for part in parts:
        if len(rows) >= PAGE:
            break
        if skip >= part["count"]:
            skip -= part["count"]
            continue
        doc = DB.ocr_ext_partial.find_one({"_id": part["_id"]}, {"_id": 0, "lines": {"$slice": [skip, PAGE - len(rows)]}})
        rows += doc.get("lines") or []
        skip = 0
    return {"total": total, "page": number, "pages": max(1, -(-total // PAGE)), "rows": rows}


def clear(org: str, job_id: str) -> None:
    """Soft delete: the preview of a finished, restarted or removed run is hidden and its lines are emptied."""
    DB.ocr_ext_partial.update_many({"organization_id": org, "job_id": job_id, "deleted_at": None}, {"$set": {"deleted_at": time.time()}, "$unset": {"lines": ""}})
