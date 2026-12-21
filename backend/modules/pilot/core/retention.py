"""How long Repo-Pilot keeps questions, answers and metrics, and how it deletes them when an organisation leaves."""
from __future__ import annotations

import asyncio
import time
from datetime import datetime, timedelta, timezone

from shared.database.mongo import db as app_db

RETENTION_DAYS = 730      # questions, answers, metrics and audit rows older than this are deleted
ORG_COLLECTIONS = ("pilot_answers", "pilot_metrics", "pilot_aliases", "ai_audit")
_last = {"at": 0.0}


async def purge_expired() -> dict:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)).isoformat(timespec="seconds")
    return {name: (await app_db[name].delete_many({"created_at": {"$lt": cutoff}})).deleted_count for name in ORG_COLLECTIONS}


def purge_daily() -> None:
    """Called on each question: starts the purge in the background at most once a day for this server."""
    if time.time() - _last["at"] > 86400:
        _last["at"] = time.time()
        asyncio.create_task(purge_expired())


async def purge_org(org_id: str) -> dict:
    """All Repo-Pilot questions, answers, metrics, aliases and audit rows of an organisation that has left SustainRepo. Uploaded documents are deleted by the document tools."""
    return {name: (await app_db[name].delete_many({"org_id": org_id})).deleted_count for name in ORG_COLLECTIONS}
