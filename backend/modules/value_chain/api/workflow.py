"""Customer side: workflow settings (due dates, reminders, escalation) and manual reminders."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field

from ..core import audit, workflow
from ..core.auth import Principal, admin_only, can_write, customer_user
from ..core.settings import get_settings, save_settings
from ..core.store import now, store

router = APIRouter(prefix="/api/value-chain/customer")


class SettingsIn(BaseModel):
    default_due_days: int = Field(ge=1, le=365)
    reminder_every_days: int = Field(ge=1, le=60)
    max_reminders: int = Field(ge=0, le=20)
    escalation_email: EmailStr | str = ""
    outlier_pct: float = Field(ge=1, le=500)
    min_measured_pct: float = Field(ge=0, le=100)
    auto_reminders: bool = True
    carbon_price: float = Field(default=100, ge=0, le=100000)   # internal carbon price per tonne, for the cost curve
    currency: str = Field(default="EUR", pattern="^(EUR|USD|GBP|INR|CHF|SEK|PLN|JPY|CNY)$")   # for purchase prices


@router.get("/settings")
async def read_settings(p: Principal = Depends(customer_user)):
    return await get_settings(p.customer_id)


@router.put("/settings")
async def write_settings(body: SettingsIn, p: Principal = Depends(admin_only)):
    out = await save_settings(p.customer_id, body.model_dump())
    await audit.log(p.customer_id, p.email, "settings.saved", "", out)
    return out


@router.post("/workflow/run")
async def run_now(p: Principal = Depends(admin_only)):
    """Run the reminder and escalation check now (it also runs every hour)."""
    return await workflow.run_once(customer_id=p.customer_id)


@router.post("/assignments/{aid}/remind")
async def remind(aid: str, p: Principal = Depends(can_write)):
    a = await store.assignments.get(aid, customer_id=p.customer_id)
    if not a:
        raise HTTPException(404, "Task not found")
    if a["status"] not in workflow.WITH_SUPPLIER:
        raise HTTPException(409, f"The task is {a['status']}. The supplier has nothing to do.")
    if not await store.supplier_users.count({"supplier_id": a["supplier_id"], "status": "active"}):
        raise HTTPException(409, "This supplier has no active user to remind. Invite one first.")
    return {"mails": await workflow.remind_one(p.customer_id, a, p.email, manual=True)}


@router.put("/assignments/{aid}/due")
async def change_due(aid: str, body: dict, p: Principal = Depends(can_write)):
    a = await store.assignments.get(aid, customer_id=p.customer_id)
    if not a:
        raise HTTPException(404, "Task not found")
    try:
        d = date.fromisoformat(str((body or {}).get("due_date", "")))
    except ValueError:
        raise HTTPException(422, "due_date must look like 2027-03-31")
    await store.assignments.update(aid, {"due_date": d.isoformat(), "escalated": False,
                                         "history": [*a["history"], {"at": now(), "event": f"Due date set to {d.isoformat()}", "by": p.email}]})
    return {"due_date": d.isoformat()}
