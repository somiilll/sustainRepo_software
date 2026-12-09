"""Approved reporting scope as seen by the GRI questionnaire and tracker."""
import re
from typing import Optional, Set

from .core import db


def fy_label(reporting_period: str) -> Optional[str]:
    """The app's period ("FY 2026-2027" / "CY 2026") is also how assessments store their year."""
    return (reporting_period or "").strip() or None


def disclosure_key(disclosure_id: str) -> str:
    return re.split(r"[:( ]", (disclosure_id or "").strip(), maxsplit=1)[0]


async def find_scope(org_id: str, fy: Optional[str]):
    """(scope doc, carried) for a year: the scope approved for that year, else the latest earlier approved scope (carried forward)."""
    if not fy:
        return None, False
    exact = await db.col("scopes").find_one({"org_id": org_id, "fy": fy, "status": "active"})
    if exact:
        return exact, False
    from .reference import gri_catalog as gri
    try:
        end = gri.fy_end(fy)
    except Exception:
        return None, False
    best = None
    async for s in db.col("scopes").find({"org_id": org_id, "status": "active"}):
        try:
            e = gri.fy_end(s["fy"])
        except Exception:
            continue
        if e < end and (best is None or (e, s.get("seq", 0)) > best[0]):
            best = ((e, s.get("seq", 0)), s)
    return (best[1], True) if best else (None, False)


async def approved_disclosure_ids(org_id: str, reporting_period: str) -> Optional[Set[str]]:
    """GRI disclosure numbers (e.g. '305-1') in scope, or None when no assessment is approved for that year or earlier (show everything)."""
    sdoc, _ = await find_scope(org_id, fy_label(reporting_period))
    if not sdoc:
        return None
    from .api.routes import _scope_payload
    payload = await _scope_payload(org_id, db.clean(sdoc))
    return set(payload["match_ids"])


def in_scope(config: dict, ids: Set[str]) -> bool:
    key, year = disclosure_key(config.get("disclosure_id") or ""), config.get("standard_year")
    if key.startswith("1-"):
        return True
    if year:
        return f"{key}: {year}" in ids
    return any(i.split(":")[0] == key for i in ids)


async def reportable_families() -> dict:
    """GRI topics shown in GRI -> Reporting, as {topic number: topic name used there}."""
    from shared.database.mongo import db as app_db
    from .reference import gri_catalog as gri

    rows = await app_db.esg_question_configs.aggregate([{"$match": {"framework": "GRI", "material_topic_id": {"$in": list(gri.FAMILIES)}}},
                                                        {"$group": {"_id": {"id": "$material_topic_id", "name": "$material_topic"}, "n": {"$sum": 1}}}]).to_list(None)
    out: dict = {}
    for r in sorted(rows, key=lambda r: -r["n"]):
        out.setdefault(r["_id"]["id"], r["_id"]["name"])
    return out
