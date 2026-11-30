"""Who am I, for both portals. Sign-in itself is the platform login."""
from fastapi import APIRouter, Depends

from ..core.auth import Principal, customer_user, supplier_user
from ..core.store import store

router = APIRouter(prefix="/api/value-chain")


@router.get("/customer/me")
async def customer_me(p: Principal = Depends(customer_user)):
    c = await store.customers.get(p.customer_id)
    return {"user": p.model_dump(), "customer": c}


@router.get("/supplier/me")
async def supplier_me(p: Principal = Depends(supplier_user)):
    c = await store.customers.get(p.customer_id)
    s = await store.suppliers.get(p.supplier_id)
    mine = await store.suppliers.find({"supplier_org_id": s.get("supplier_org_id")}) if s else []
    customers = [{"id": m["customer_id"], "name": ((await store.customers.get(m["customer_id"])) or {}).get("name", "")} for m in mine]
    return {"user": p.model_dump(), "customer": {"id": c["id"], "name": c["name"]}, "supplier": s, "customers": customers}
