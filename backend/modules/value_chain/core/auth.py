"""PCF auth: reuses the platform login. Two principals, picked by the platform user type.

`customer_user` and `supplier_user` are separate dependencies, so a supplier can never reach a customer route and the
other way round. Supplier routes always filter by the supplier record linked to the user's organization, never by a
value sent by the browser.
"""
from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from modules.auth.dependencies import get_current_user
from modules.entitlements.service import resolve_entitlements
from shared.database.mongo import db as host_db

from .store import store

ADMIN_ROLES = {"admin", "super_admin"}


class Principal(BaseModel):
    kind: str                 # customer | supplier
    user_id: str
    email: str
    name: str = ""
    role: str = ""            # customer roles only
    customer_id: str = ""
    supplier_id: str = ""     # suppliers only


def _is_supplier(u: dict) -> bool:
    return u.get("user_type") == "supplier"


async def customer_user(host_user: dict = Depends(get_current_user)) -> Principal:
    if _is_supplier(host_user):
        raise HTTPException(403, "This area is for customer users")
    org_id = host_user.get("organization_id")
    if not org_id:
        raise HTTPException(400, "No organization assigned")
    return Principal(kind="customer", user_id=host_user["id"], email=host_user.get("email", ""),
                     name=host_user.get("full_name", ""), customer_id=org_id,
                     role="admin" if host_user.get("role") in ADMIN_ROLES else "viewer")


async def supplier_user(request: Request, host_user: dict = Depends(get_current_user)) -> Principal:
    if not _is_supplier(host_user):
        raise HTTPException(403, "This area is for supplier users")
    org_id = host_user.get("organization_id")
    links = await store.suppliers.find({"supplier_org_id": org_id, "status": {"$ne": "disabled"}}, sort=[("created_at", 1)])
    live = []
    for s in links:
        rel = await host_db.supplier_relationships.find_one({"customer_org_id": s["customer_id"], "supplier_org_id": org_id}, {"is_active": 1})
        if rel and rel.get("is_active") is not False:
            ent = await resolve_entitlements(s["customer_id"])
            if ent.get("supplier_assessment") and ent.get("value_chain"):
                live.append(s)
    if not live:
        raise HTTPException(403, "No customer has set up PCF footprint requests for your company")
    wanted = request.headers.get("X-VC-Customer")
    s = next((x for x in live if x["customer_id"] == wanted), live[0])
    return Principal(kind="supplier", user_id=host_user["id"], email=host_user.get("email", ""),
                     name=host_user.get("full_name", ""), customer_id=s["customer_id"], supplier_id=s["id"])


def need_role(*roles: str):
    async def dep(p: Principal = Depends(customer_user)) -> Principal:
        if p.role not in roles:
            raise HTTPException(403, "Only organization admins can change PCF data")
        return p
    return dep


can_write = need_role("admin", "editor")
admin_only = need_role("admin")
