"""Customer side: supplier companies, linked to the platform's supplier relationships (sign-in is the platform login)."""
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from shared.database.mongo import db as host_db

from ..core import audit
from ..core.auth import Principal, can_write, customer_user
from ..core.store import store

router = APIRouter(prefix="/api/value-chain/customer")


class SupplierIn(BaseModel):
    relationship_id: str = ""
    country: str = Field(default="", max_length=60)
    sector: str = Field(default="Manufacturing", max_length=60)
    contact_name: str = Field(default="", max_length=80)
    notes: str = Field(default="", max_length=500)


async def _own_supplier(p: Principal, sid: str) -> dict:
    s = await store.suppliers.get(sid, customer_id=p.customer_id)
    if not s:
        raise HTTPException(404, "Supplier not found")
    return s


@router.get("/suppliers/available")
async def available_suppliers(p: Principal = Depends(customer_user)):
    """Platform suppliers (Supplier Assessment) that are not yet part of Value Chain."""
    taken = {s.get("relationship_id") for s in await store.suppliers.find({"customer_id": p.customer_id})}
    rels = host_db.supplier_relationships.find({"customer_org_id": p.customer_id, "is_active": {"$ne": False}}, {"_id": 0})
    return [{"relationship_id": r["id"], "name": r.get("company_name") or r.get("vendor_code", ""),
             "contact_email": r.get("contact_email", ""), "contact_name": r.get("contact_person", ""),
             "status": r.get("invitation_status", "")}
            async for r in rels if r["id"] not in taken]


@router.get("/suppliers")
async def list_suppliers(p: Principal = Depends(customer_user)):
    sups = await store.suppliers.find({"customer_id": p.customer_id}, sort=[("name", 1)])
    users = await store.supplier_users.find({"customer_id": p.customer_id})
    assigns = await store.assignments.find({"customer_id": p.customer_id})
    for s in sups:
        s["users"] = [u for u in users if u["supplier_id"] == s["id"]]
        mine = [a for a in assigns if a["supplier_id"] == s["id"]]
        s["tasks"] = {"total": len(mine), "approved": sum(1 for a in mine if a["status"] == "Approved")}
    return [{k: v for k, v in x.items() if k != "_id"} for x in sups]


@router.post("/suppliers")
async def create_supplier(body: SupplierIn, p: Principal = Depends(can_write)):
    rel = await host_db.supplier_relationships.find_one({"id": body.relationship_id, "customer_org_id": p.customer_id, "is_active": {"$ne": False}}, {"_id": 0})
    if not rel:
        raise HTTPException(422, "Pick a supplier from your Supplier Assessment list")
    if await store.suppliers.one({"customer_id": p.customer_id, "relationship_id": rel["id"]}):
        raise HTTPException(409, "This supplier is already in Value Chain")
    data = body.model_dump(mode="json", exclude={"relationship_id"})
    s = await store.suppliers.insert({**data, "name": rel.get("company_name") or rel.get("vendor_code", ""),
                                      "contact_email": rel.get("contact_email", ""), "contact_name": data["contact_name"] or rel.get("contact_person", ""),
                                      "customer_id": p.customer_id, "status": "active", "relationship_id": rel["id"],
                                      "supplier_org_id": rel["supplier_org_id"]})
    await audit.log(p.customer_id, p.email, "supplier.created", s["id"], {"name": s["name"]})
    return s


@router.put("/suppliers/{sid}")
async def update_supplier(sid: str, body: SupplierIn, p: Principal = Depends(can_write)):
    await _own_supplier(p, sid)
    s = await store.suppliers.update(sid, body.model_dump(mode="json", exclude={"relationship_id"}))
    await audit.log(p.customer_id, p.email, "supplier.updated", sid)
    return s


@router.post("/suppliers/{sid}/status")
async def set_supplier_status(sid: str, body: dict, p: Principal = Depends(can_write)):
    """Disable or enable a supplier in Value Chain: its users lose access to these requests at once."""
    await _own_supplier(p, sid)
    status = body.get("status")
    if status not in ("active", "disabled"):
        raise HTTPException(422, "status must be active or disabled")
    s = await store.suppliers.update(sid, {"status": status})
    await audit.log(p.customer_id, p.email, f"supplier.{status}", sid)
    return s


@router.get("/outbox")
async def outbox_list(p: Principal = Depends(customer_user)):
    return await store.outbox.find({"customer_id": p.customer_id}, sort=[("created_at", -1)], limit=200)


@router.get("/audit")
async def audit_list(targets: str = "", prefix: str = "", limit: int = 200, p: Principal = Depends(customer_user)):
    """Change history. Shown next to the data it belongs to: filter by target ids and/or action prefixes (comma lists)."""
    q: dict = {"customer_id": p.customer_id}
    if targets:
        q["target"] = {"$in": [t for t in targets.split(",") if t] or [""]}
    if prefix:
        q["action"] = {"$regex": "^(" + "|".join(re.escape(x) for x in prefix.split(",") if x) + ")"}
    rows = await store.audit.find(q, sort=[("created_at", -1)], limit=max(1, min(limit, 500)))
    names: dict[str, str] = {}
    cid = {"customer_id": p.customer_id}
    for coll, key in (("suppliers", "name"), ("products", "name"), ("items", "name")):
        for d in await getattr(store, coll).find(cid):
            names[d["id"]] = d.get(key, "")
    if not prefix or "factor" in prefix:
        for d in await store.factors.find(cid):
            names.setdefault(d.get("key", ""), d.get("name", ""))
    for r in rows:
        r["target_name"] = names.get(r.get("target", ""), "")
    return [{k: v for k, v in x.items() if k != "_id"} for x in rows]
