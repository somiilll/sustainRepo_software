"""Credit ledger of one organisation (super admin). OCR, Repo-Pilot and Peer Benchmarking spend the same balance."""
import time

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from modules.auth.dependencies import get_super_admin_user
from modules.pilot.core.credits import EVENTS, GRANTS, TRIAL_CREDITS
from shared.database.mongo import db

router = APIRouter(prefix="/credits")


class CreditEntry(BaseModel):
    credits: float = Field(gt=0, le=1_000_000)
    note: str = Field(default="", max_length=200)
    invoice_file_id: str | None = None


async def _total(collection: str, org_id: str) -> float:
    rows = await db[collection].aggregate([{"$match": {"organization_id": org_id}}, {"$group": {"_id": None, "c": {"$sum": "$credits"}}}]).to_list(1)
    return float(rows[0]["c"]) if rows else 0.0


async def _ledger(org_id: str) -> dict:
    # reading the ledger never grants the trial, so a first entry of 2,000 shows as 2,000
    added, used = await _total(GRANTS, org_id), await _total(EVENTS, org_id)
    entries = await db[GRANTS].find({"organization_id": org_id}, {"_id": 0, "organization_id": 0}).sort("ts", -1).to_list(500)
    return {"added": round(added, 2), "used": round(used, 2), "balance": round(added - used, 2),
            "trial_credits": TRIAL_CREDITS, "entries": entries}


@router.get("")
async def get_ledger(org_id: str = Query(...), user: dict = Depends(get_super_admin_user)):
    return await _ledger(org_id)


@router.post("")
async def add_entry(entry: CreditEntry, org_id: str = Query(...), user: dict = Depends(get_super_admin_user)):
    if not await db.organizations.find_one({"id": org_id}, {"_id": 1}):
        raise HTTPException(404, "Organization not found")
    invoice = None
    if entry.invoice_file_id:
        invoice = await db.uploaded_files.find_one({"id": entry.invoice_file_id, "bucket_type": "superadmin"}, {"_id": 0, "original_filename": 1})
        if not invoice:
            raise HTTPException(400, "The invoice file was not found. Upload it again.")
    await db[GRANTS].insert_one({
        "organization_id": org_id, "ts": time.time(), "credits": round(entry.credits, 2), "note": entry.note.strip() or "Top-up",
        "source": "SUPERADMIN", "added_by": user.get("full_name") or user.get("email"),
        "invoice_file_id": entry.invoice_file_id, "invoice_name": (invoice or {}).get("original_filename"),
    })
    return await _ledger(org_id)
