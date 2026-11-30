"""Corrective action plans (CAPs): the customer asks a supplier to fix data quality or reduce emissions and follows it to closure.

Flow:  Open -> Plan submitted -> In progress -> Verification -> Closed        (Overdue is shown when the due date has passed)
  customer opens the CAP (by hand or from a suggestion)        supplier writes root cause + actions and submits the plan
  customer accepts the plan (or sends it back)                 supplier does the actions, then asks for verification
  customer closes the CAP (or reopens it with a comment)       closing records the footprint after the action next to the one before
A supplier sees only its own CAPs, the finding, the target and its own plan. Never other suppliers or their numbers.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..core import audit, outbox
from ..core.auth import Principal, can_write, customer_user, supplier_user
from ..core.settings import get_settings
from ..core.store import new_id, now, store
from ..engine.rollup import compare_suppliers
from .review import approved_pcfs

router = APIRouter(prefix="/api/value-chain/customer/caps")
sup_router = APIRouter(prefix="/api/value-chain/supplier/caps")
STATUSES = ["Open", "Plan submitted", "In progress", "Verification", "Closed"]
KINDS = ("data_quality", "outlier", "engagement", "manual")
SEVERITIES = ("low", "medium", "high")


class CapIn(BaseModel):
    supplier_id: str
    item_id: str = ""
    kind: str = "manual"
    severity: str = "medium"
    title: str = Field(min_length=1, max_length=160)
    finding: str = Field(default="", max_length=2000)
    target_text: str = Field(default="", max_length=500)
    due_date: str = ""
    baseline_kg: float | None = None


class ActionIn(BaseModel):
    id: str = ""
    action: str = Field(max_length=300)
    owner: str = Field(default="", max_length=100)
    due_date: str = Field(default="", max_length=10)
    done: bool = False


class PlanIn(BaseModel):
    root_cause: str = Field(default="", max_length=2000)
    actions: list[ActionIn] = Field(default_factory=list, max_length=30)


class Comment(BaseModel):
    comment: str = Field(default="", max_length=1000)


def _event(cap: dict, event: str, by: str, comment: str = "") -> list[dict]:
    return [*cap.get("history", []), {"at": now(), "event": event, "by": by, "comment": comment}]


async def _view(cap: dict, today: str, supplier_side: bool = False) -> dict:
    item = await store.items.get(cap["item_id"]) if cap.get("item_id") else None
    sup = await store.suppliers.get(cap["supplier_id"]) or {}
    actions = (cap.get("plan") or {}).get("actions", [])
    out = {**cap, "item_name": (item or {}).get("name", ""), "supplier_name": sup.get("name", "?"),
           "overdue": cap["status"] != "Closed" and bool(cap.get("due_date")) and cap["due_date"] < today,
           "actions_done": sum(1 for a in actions if a.get("done")), "actions_total": len(actions)}
    if supplier_side:
        out.pop("customer_id", None)
        out.pop("created_by", None)
    return out


# ------------------------------------------------------------------ customer
@router.get("")
async def list_caps(status: str = "", supplier_id: str = "", p: Principal = Depends(customer_user)):
    q: dict = {"customer_id": p.customer_id}
    if status:
        q["status"] = status
    if supplier_id:
        q["supplier_id"] = supplier_id
    today = date.today().isoformat()
    return [await _view(c, today) for c in await store.caps.find(q, sort=[("created_at", -1)])]


@router.get("/suggestions")
async def suggestions(p: Principal = Depends(customer_user)):
    """Cases that probably need a CAP. Nothing is created: the customer decides."""
    cfg = await get_settings(p.customer_id)
    items = {i["id"]: i for i in await store.items.find({"customer_id": p.customer_id})}
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": p.customer_id})}
    assigns = await store.assignments.find({"customer_id": p.customer_id})
    docs = {d["assignment_id"]: d for d in await store.supplier_pcfs.find({"customer_id": p.customer_id})}
    existing = {(c["supplier_id"], c.get("item_id", ""), c["kind"]) for c in await store.caps.find({"customer_id": p.customer_id}) if c["status"] != "Closed"}
    today = date.today().isoformat()
    out: list[dict] = []

    def add(kind, severity, a, title, finding, target, baseline=None):
        if (a["supplier_id"], a["item_id"], kind) in existing:
            return
        out.append({"kind": kind, "severity": severity, "supplier_id": a["supplier_id"], "supplier": sups.get(a["supplier_id"], {}).get("name", "?"),
                    "item_id": a["item_id"], "item": items.get(a["item_id"], {}).get("name", "?"), "title": title, "finding": finding,
                    "target_text": target, "baseline_kg": baseline})

    for a in assigns:
        d = docs.get(a["id"])
        vers = (d or {}).get("versions", [])
        name = items.get(a["item_id"], {}).get("name", "this item")
        if vers:
            ms = vers[-1]["result"].get("measured_share", 0.0) * 100
            if ms < cfg["min_measured_pct"]:
                add("data_quality", "medium", a, f"Improve data quality for {name}",
                    f"Only {ms:.0f}% of the footprint is based on measured data (target at least {cfg['min_measured_pct']}%).",
                    f"Measured data at least {cfg['min_measured_pct']}%", vers[-1]["result"]["total"])
            if sum(1 for v in vers if v.get("status") == "Returned") >= 2:
                add("data_quality", "high", a, f"Footprint for {name} returned repeatedly",
                    "The footprint was returned twice or more because of data problems.", "An approved footprint at the next submission")
        if a["status"] in ("Assigned", "In progress", "Returned") and (a.get("due_date") or "9999") < today and a.get("reminders_sent", 0) >= cfg["max_reminders"]:
            add("engagement", "high", a, f"No response on {name}", f"The task is overdue (due {a['due_date']}) and {a.get('reminders_sent', 0)} reminders had no result.",
                "Submit the footprint by an agreed date")
    pc = await approved_pcfs(p.customer_id)
    for iid in {a["item_id"] for a in assigns}:
        cmp = compare_suppliers(iid, await store.allocations.find({"item_id": iid}), assigns, pc, sups, threshold=float(cfg["outlier_pct"]))
        for r in cmp["suppliers"]:
            if r["outlier"]:
                a = next(x for x in assigns if x["item_id"] == iid and x["supplier_id"] == r["supplier_id"])
                add("outlier", "high", a, f"High footprint for {items[iid]['name']}",
                    f"The footprint is {r['vs_median_pct']:.0f}% above the median of the suppliers of this item ({r['pcf_kg']:.2f} kg CO2e per piece, median {cmp['median']:.2f}).",
                    f"Reduce by at least {r['vs_median_pct'] / 2:.0f}% within the next year", r["pcf_kg"])
    return out


@router.post("")
async def create_cap(body: CapIn, p: Principal = Depends(can_write)):
    if body.kind not in KINDS or body.severity not in SEVERITIES:
        raise HTTPException(422, "Unknown kind or severity")
    sup = await store.suppliers.get(body.supplier_id, customer_id=p.customer_id)
    if not sup:
        raise HTTPException(404, "Supplier not found")
    asg = None
    if body.item_id:
        if not await store.items.get(body.item_id, customer_id=p.customer_id):
            raise HTTPException(404, "Item not found")
        asg = await store.assignments.one({"item_id": body.item_id, "supplier_id": body.supplier_id})
    if body.due_date:
        try:
            date.fromisoformat(body.due_date)
        except ValueError:
            raise HTTPException(422, "due_date must look like 2027-03-31")
    cap = await store.caps.insert({**body.model_dump(), "customer_id": p.customer_id, "assignment_id": (asg or {}).get("id", ""), "status": "Open",
                                   "plan": {"root_cause": "", "actions": []}, "result_kg": None, "created_by": p.email,
                                   "history": [{"at": now(), "event": "Opened", "by": p.email, "comment": ""}]})
    for u in await store.supplier_users.find({"supplier_id": body.supplier_id, "status": "active"}):
        await outbox.send(p.customer_id, u["email"], f"Action plan requested: {body.title}", "Please open the supplier portal and describe how you will fix this.", kind="notice")
    await audit.log(p.customer_id, p.email, "cap.created", cap["id"], {"kind": body.kind})
    return await _view(cap, date.today().isoformat())


async def _cap(p: Principal, cid: str) -> dict:
    c = await store.caps.get(cid, customer_id=p.customer_id)
    if not c:
        raise HTTPException(404, "Action plan not found")
    return c


@router.get("/{cid}")
async def get_cap(cid: str, p: Principal = Depends(customer_user)):
    return await _view(await _cap(p, cid), date.today().isoformat())


async def _move(p: Principal, cid: str, frm: str, to: str, event: str, comment: str, extra: dict | None = None) -> dict:
    cap = await _cap(p, cid)
    if cap["status"] != frm:
        raise HTTPException(409, f"This action plan is {cap['status']}, not {frm}")
    cap = await store.caps.update(cid, {"status": to, "history": _event(cap, event, p.email, comment), **(extra or {})})
    await audit.log(p.customer_id, p.email, f"cap.{to.lower().replace(' ', '_')}", cid, {})
    for u in await store.supplier_users.find({"supplier_id": cap["supplier_id"], "status": "active"}):
        await outbox.send(p.customer_id, u["email"], f"Action plan '{cap['title']}': {event}", comment or "No comment.", kind="notice")
    return await _view(cap, date.today().isoformat())


@router.post("/{cid}/accept-plan")
async def accept_plan(cid: str, body: Comment, p: Principal = Depends(can_write)):
    return await _move(p, cid, "Plan submitted", "In progress", "Plan accepted", body.comment)


@router.post("/{cid}/reject-plan")
async def reject_plan(cid: str, body: Comment, p: Principal = Depends(can_write)):
    if not body.comment.strip():
        raise HTTPException(422, "Tell the supplier what the plan is missing")
    return await _move(p, cid, "Plan submitted", "Open", "Plan sent back", body.comment.strip())


@router.post("/{cid}/reopen")
async def reopen(cid: str, body: Comment, p: Principal = Depends(can_write)):
    if not body.comment.strip():
        raise HTTPException(422, "Tell the supplier what is still missing")
    return await _move(p, cid, "Verification", "In progress", "Reopened", body.comment.strip())


@router.post("/{cid}/close")
async def close(cid: str, body: Comment, p: Principal = Depends(can_write)):
    """Closing records the latest approved footprint of the item and supplier, so before and after can be compared."""
    cap = await _cap(p, cid)
    after = None
    if cap.get("assignment_id"):
        after = (await approved_pcfs(p.customer_id)).get(cap["assignment_id"], {}).get("total")
    return await _move(p, cid, "Verification", "Closed", "Closed", body.comment, {"result_kg": after, "closed_at": now()})


# ------------------------------------------------------------------ supplier
async def _own(p: Principal, cid: str) -> dict:
    c = await store.caps.get(cid, supplier_id=p.supplier_id, customer_id=p.customer_id)
    if not c:
        raise HTTPException(404, "Action plan not found")
    return c


@sup_router.get("")
async def my_caps(p: Principal = Depends(supplier_user)):
    today = date.today().isoformat()
    return [await _view(c, today, True) for c in await store.caps.find({"supplier_id": p.supplier_id, "customer_id": p.customer_id}, sort=[("created_at", -1)])]


@sup_router.get("/{cid}")
async def my_cap(cid: str, p: Principal = Depends(supplier_user)):
    return await _view(await _own(p, cid), date.today().isoformat(), True)


@sup_router.put("/{cid}/plan")
async def save_plan(cid: str, body: PlanIn, p: Principal = Depends(supplier_user)):
    cap = await _own(p, cid)
    if cap["status"] not in ("Open", "In progress"):
        raise HTTPException(409, f"The plan cannot be changed while the action plan is {cap['status']}")
    old = {a["id"]: a for a in (cap.get("plan") or {}).get("actions", [])}
    acts = []
    for a in body.actions:
        if not a.action.strip():
            continue
        row = {**a.model_dump(), "id": a.id if a.id in old else new_id()}
        if cap["status"] == "In progress" and a.id not in old:        # after acceptance the agreed actions are fixed; only progress changes
            raise HTTPException(409, "The plan was accepted. Mark actions as done; to add actions, ask your customer.")
        if cap["status"] == "In progress":
            row = {**old[a.id], "done": a.done}
        acts.append(row)
    root = body.root_cause if cap["status"] == "Open" else cap["plan"]["root_cause"]
    cap = await store.caps.update(cid, {"plan": {"root_cause": root, "actions": acts}})
    return await _view(cap, date.today().isoformat(), True)


@sup_router.post("/{cid}/submit-plan")
async def submit_plan(cid: str, p: Principal = Depends(supplier_user)):
    cap = await _own(p, cid)
    if cap["status"] != "Open":
        raise HTTPException(409, f"This action plan is {cap['status']}")
    plan = cap.get("plan") or {}
    if not plan.get("root_cause", "").strip() or not plan.get("actions"):
        raise HTTPException(422, "Describe the root cause and add at least one action")
    cap = await store.caps.update(cid, {"status": "Plan submitted", "history": _event(cap, "Plan submitted", p.email)})
    await _notify_customer(p, cap, "Plan submitted")
    return await _view(cap, date.today().isoformat(), True)


@sup_router.post("/{cid}/request-verification")
async def request_verification(cid: str, body: Comment, p: Principal = Depends(supplier_user)):
    cap = await _own(p, cid)
    if cap["status"] != "In progress":
        raise HTTPException(409, f"This action plan is {cap['status']}")
    if any(not a.get("done") for a in cap["plan"]["actions"]):
        raise HTTPException(422, "Mark every action as done first")
    cap = await store.caps.update(cid, {"status": "Verification", "history": _event(cap, "Verification requested", p.email, body.comment)})
    await _notify_customer(p, cap, "Verification requested")
    return await _view(cap, date.today().isoformat(), True)


async def _notify_customer(p: Principal, cap: dict, event: str):
    sup = await store.suppliers.get(p.supplier_id) or {}
    for u in await store.customer_users.find({"customer_id": p.customer_id, "status": "active"}):
        if u["role"] in ("admin", "editor"):
            await outbox.send(p.customer_id, u["email"], f"{sup.get('name')}: {event} for '{cap['title']}'", "Open the action plans page to review.", kind="notice")
    await audit.log(p.customer_id, p.email, f"cap.{event.lower().replace(' ', '_')}", cap["id"], {})
