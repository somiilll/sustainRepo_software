"""Credits: every paid step (document reading, AI answers, peer extraction) becomes a usage event.

Same rules as the OCR extraction credits: 1 credit = $0.001, customers see credits and never USD,
failed calls cost nothing, an unknown model is charged at the default rate and flagged as estimated,
and work is refused (HTTP 402) when the balance is used up.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone

from fastapi import HTTPException

from .config import settings

USD_PER_CREDIT = 0.001
MARKUP = 1.0                      # multiply provider cost by this before charging
TRIAL_CREDITS = 5000

# USD per million tokens (input, output). List prices; not checked against the account's invoices.
MODEL_PRICES = {
    "claude-opus-5-5": (4.0, 20.0), "claude-sonnet-5-5": (2.0, 10.0), "claude-haiku-5-5": (0.10, 0.50),
    "claude-opus-5": (5.0, 25.0), "claude-sonnet-5": (2.0, 10.0),
}
DEFAULT_MODEL_PRICE = (4.0, 20.0)
# USD per page sent to the document reader: LlamaParse credits per page x $1.50 per 1,000 (pay-as-you-go).
READER_PRICES = {"cost_effective": 0.0045, "agentic": 0.015, "agentic_plus": 0.0375, "fast": 0.0015}
DEFAULT_READER_PRICE = 0.015

FEATURES = {"documents.read": "Document reading", "repo_pilot.ask": "Repo-Pilot question",
            "peers.extract": "Peer KPI extraction", "peers.briefing": "Executive briefing"}


def ai_cost(model: str, input_tokens: int, output_tokens: int) -> tuple[float, bool]:
    """(USD, estimated). Dated or unknown model names fall back to the default rate and are flagged."""
    price = next((p for name, p in MODEL_PRICES.items() if model == name or model.startswith(name + "-")), None)
    rate_in, rate_out = price or DEFAULT_MODEL_PRICE
    return (input_tokens * rate_in + output_tokens * rate_out) / 1_000_000, price is None


def reader_cost(tier: str, pages: int) -> tuple[float, bool]:
    price = READER_PRICES.get(tier)
    return pages * (price if price is not None else DEFAULT_READER_PRICE), price is None


def to_credits(usd: float) -> float:
    return round(usd * MARKUP / USD_PER_CREDIT, 2)


GRANTS, EVENTS = "ocr_ext_credit_grants", "ocr_ext_usage_events"   # the OCR extraction ledger: one balance per organisation
TRIAL_CREDITS = 1000
SOURCES = {"documents.read": "REPO_PILOT", "repo_pilot.ask": "REPO_PILOT", "peers.extract": "PEERS", "peers.briefing": "PEERS"}


def _app_db():
    from shared.database.mongo import db as app_db
    return app_db


async def _sum(collection: str, org_id: str) -> float:
    rows = await _app_db()[collection].aggregate([{"$match": {"organization_id": org_id}}, {"$group": {"_id": None, "c": {"$sum": "$credits"}}}]).to_list(1)
    return float(rows[0]["c"]) if rows else 0.0


async def balance(org_id: str) -> float:
    """Credits left, shared with OCR extraction. A new organisation starts with the trial grant."""
    granted = await _sum(GRANTS, org_id)
    if not granted:
        await grant(org_id, TRIAL_CREDITS, "Trial credits", "system")
        granted = TRIAL_CREDITS
    return round(granted - await _sum(EVENTS, org_id), 2)


async def require(org_id: str) -> None:
    """Refuse paid work when nothing is left."""
    if await balance(org_id) <= 0:
        raise HTTPException(402, "No credits left. Ask an administrator to add credits.")


async def grant(org_id: str, credits: float, note: str, user: str) -> None:
    await _app_db()[GRANTS].insert_one({"organization_id": org_id, "ts": time.time(), "credits": round(credits, 2), "note": note, "source": "REPO_PILOT"})


async def _event(org_id: str, user: str, feature: str, ref, detail: str, provider: str, model: str, usd: float, estimated: bool, **extra) -> dict:
    row = {"organization_id": org_id, "job_id": ref or feature, "ts": time.time(), "step": feature, "provider": provider, "model": model, "calls": 1, "ok": True,
           "input_tokens": 0, "output_tokens": 0, "seconds": 0.0, "cost_usd": round(usd, 6), "cost_basis": "tokens" if provider == "anthropic" else "pages",
           "estimated": estimated, "credits": to_credits(usd), "source": SOURCES.get(feature, "REPO_PILOT"), "user_name": user, "detail": detail[:160], **extra}
    await _app_db()[EVENTS].insert_one(dict(row))
    row.pop("_id", None)
    return row


async def record_ai(org_id: str, user: str, feature: str, usage: dict | None, detail: str = "", ref: str | None = None) -> dict | None:
    """One event for one or more AI calls. `usage` = {model, input_tokens, output_tokens}."""
    if not usage or not (usage.get("input_tokens") or usage.get("output_tokens")):
        return None                       # a failed call returned no usage: free
    model = usage.get("model") or "claude-opus-5-5"
    usd, est = ai_cost(model, usage.get("input_tokens", 0), usage.get("output_tokens", 0))
    return await _event(org_id, user, feature, ref, detail, "anthropic", model, usd, est,
                        input_tokens=usage.get("input_tokens", 0), output_tokens=usage.get("output_tokens", 0))


async def record_reader(org_id: str, user: str, pages: int, detail: str = "", ref: str | None = None) -> dict | None:
    if pages <= 0:
        return None                       # nothing sent, or served from the cache: free
    usd, est = reader_cost(settings.reader_tier, pages)
    return await _event(org_id, user, "documents.read", ref, detail, "llamaparse", settings.reader_tier, usd, est, pages=pages)


async def summary(org_id: str) -> dict:
    bal = await balance(org_id)
    used = [r async for r in _app_db()[EVENTS].find({"organization_id": org_id, "step": {"$in": list(FEATURES)}}, {"_id": 0}).sort("ts", -1).limit(500)]
    by_feature = []
    for key, label in FEATURES.items():
        mine = [r for r in used if r["step"] == key]
        by_feature.append({"feature": key, "label": label, "events": len(mine), "credits": round(sum(r["credits"] for r in mine), 2),
                           "average": round(sum(r["credits"] for r in mine) / len(mine), 2) if mine else None})
    public = [{"id": f"{r['ts']}", "at": datetime.fromtimestamp(r["ts"], timezone.utc).isoformat(), "type": "usage", "feature": r["step"], "detail": r.get("detail", ""),
               "user": r.get("user_name"), "credits": r["credits"], "estimated": r.get("estimated"), "pages": r.get("pages"),
               "input_tokens": r.get("input_tokens"), "output_tokens": r.get("output_tokens"), "model": r.get("model")} for r in used[:200]]
    return {"balance": bal, "granted": round(await _sum(GRANTS, org_id), 2), "used": round(await _sum(EVENTS, org_id), 2),
            "by_feature": by_feature, "events": public, "feature_labels": FEATURES}
