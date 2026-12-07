"""Approved reporting scope as seen by the GRI questionnaire and tracker."""
import re
from typing import Optional, Set

from .core import db


def fy_label(reporting_period: str) -> Optional[str]:
    """The app's period ("FY 2026-2027" / "CY 2026") is also how assessments store their year."""
    return (reporting_period or "").strip() or None


def disclosure_key(disclosure_id: str) -> str:
    return re.split(r"[:( ]", (disclosure_id or "").strip(), maxsplit=1)[0]


async def approved_disclosure_ids(org_id: str, reporting_period: str) -> Optional[Set[str]]:
    """GRI disclosure numbers (e.g. '305-1') in scope, or None when no assessment is approved for that year (show everything)."""
    fy = fy_label(reporting_period)
    sdoc = fy and await db.col("scopes").find_one({"org_id": org_id, "fy": fy, "status": "active"})
    if not sdoc:
        return None
    from .api.routes import _scope_payload
    payload = await _scope_payload(org_id, db.clean(sdoc))
    return {disclosure_key(i) for i in payload["match_ids"]}


def in_scope(config: dict, ids: Set[str]) -> bool:
    key = disclosure_key(config.get("disclosure_id") or "")
    return key in ids or key.startswith("1-")


async def reportable_families() -> Set[str]:
    """GRI topic families the app can report on (GRI -> Reporting). A superseded family counts when its replacement is reportable."""
    from shared.database.mongo import db as app_db
    from .reference import gri_catalog as gri

    prefixes = {re.split(r"[-( ]", i.strip(), maxsplit=1)[0] for i in await app_db.esg_question_configs.distinct("disclosure_id", {"framework": "GRI"}) if i}
    return {f for f in gri.FAMILIES if f in prefixes or gri._REPLACED_BY.get(f) in prefixes}
