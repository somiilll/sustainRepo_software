"""Customer side: products, the item catalogue, product lines, supplier allocations and assignments.

Model:
  product      what the customer makes (a car), with a yearly volume
  item         a purchased part in the catalogue (part number, declared unit). One item can sit in many products.
  product_line one row of a product: item + quantity per product. The same item can have several lines.
  allocation   which suppliers deliver an item and in which share. Set per item, as % or as yearly quantity.
  assignment   the task given to one supplier for one item (the supplier then submits a PCF).
"""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..core import audit
from ..core.auth import Principal, can_write, customer_user
from ..core.settings import get_settings
from ..core.store import store

router = APIRouter(prefix="/api/value-chain/customer")
DECLARED_UNITS = ["piece", "kg", "m", "m2", "L", "set"]
OPEN = ("Assigned", "In progress", "Submitted", "Returned")
WAITING_ON_SUPPLIER = ("Assigned", "In progress", "Returned")   # only these can be overdue
TOL = 0.01


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    code: str = Field(default="", max_length=60)
    reporting_year: int = Field(ge=2000, le=2100)
    volume: float = Field(ge=0, le=1e12)
    unit: str = Field(default="pcs", max_length=20)


class ItemIn(BaseModel):
    part_number: str = Field(default="", max_length=60)
    name: str = Field(min_length=1, max_length=160)
    declared_unit: str = "piece"
    unit_mass_kg: float | None = Field(default=None, ge=0, le=1e6)
    description: str = Field(default="", max_length=500)


class LineIn(BaseModel):
    item_id: str = ""
    new_item: ItemIn | None = None
    qty: float = Field(default=1, gt=0, le=1e9)
    position: str = Field(default="", max_length=80)


class AllocRow(BaseModel):
    supplier_id: str
    share_pct: float | None = Field(default=None, ge=0, le=100)
    yearly_qty: float | None = Field(default=None, ge=0, le=1e12)
    price: float | None = Field(default=None, ge=0, le=1e9)     # purchase price per declared unit, in the customer's currency


class AllocIn(BaseModel):
    mode: str
    rows: list[AllocRow]


def _bad_unit(u: str):
    if u not in DECLARED_UNITS:
        raise HTTPException(422, f"declared_unit must be one of {', '.join(DECLARED_UNITS)}")


async def _product(p: Principal, pid: str) -> dict:
    d = await store.products.get(pid, customer_id=p.customer_id)
    if not d:
        raise HTTPException(404, "Product not found")
    return d


async def _item(p: Principal, iid: str) -> dict:
    d = await store.items.get(iid, customer_id=p.customer_id)
    if not d:
        raise HTTPException(404, "Item not found")
    return d


def alloc_state(item: dict, allocs: list[dict]) -> dict:
    total = round(sum(a.get("share_pct") or 0 for a in allocs), 4)
    return {"mode": item.get("alloc_mode") or "share", "total_pct": total,
            "complete": bool(allocs) and abs(total - 100) <= TOL}


async def item_view(item: dict) -> dict:
    allocs = await store.allocations.find({"item_id": item["id"]})
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": item["customer_id"]})}
    asg = {a["supplier_id"]: a for a in await store.assignments.find({"item_id": item["id"]})}
    rows = []
    for a in allocs:
        s = sups.get(a["supplier_id"], {})
        t = asg.get(a["supplier_id"])
        rows.append({**a, "supplier_name": s.get("name", "?"), "supplier_country": s.get("country", ""),
                     "assignment": {"id": t["id"], "status": t["status"], "due_date": t.get("due_date")} if t else None})
    return {**item, "allocations": rows, "alloc": alloc_state(item, allocs)}


# ---------------------------------------------------------------- products
@router.get("/products")
async def list_products(p: Principal = Depends(customer_user)):
    prods = await store.products.find({"customer_id": p.customer_id}, sort=[("name", 1)])
    lines = await store.product_lines.find({"customer_id": p.customer_id})
    out = []
    for pr in prods:
        item_ids = {l["item_id"] for l in lines if l["product_id"] == pr["id"]}
        out.append({**pr, "line_count": sum(1 for l in lines if l["product_id"] == pr["id"]), "item_count": len(item_ids)})
    return out


@router.post("/products")
async def create_product(body: ProductIn, p: Principal = Depends(can_write)):
    d = await store.products.insert({**body.model_dump(), "customer_id": p.customer_id})
    await audit.log(p.customer_id, p.email, "product.created", d["id"], {"name": d["name"]})
    return d


@router.put("/products/{pid}")
async def update_product(pid: str, body: ProductIn, p: Principal = Depends(can_write)):
    await _product(p, pid)
    d = await store.products.update(pid, body.model_dump())
    await audit.log(p.customer_id, p.email, "product.updated", pid)
    return d


@router.delete("/products/{pid}")
async def delete_product(pid: str, p: Principal = Depends(can_write)):
    await _product(p, pid)
    await store.product_lines.delete_many({"product_id": pid})
    await store.products.delete(pid)
    await audit.log(p.customer_id, p.email, "product.deleted", pid)
    return {"ok": True}


@router.get("/products/{pid}")
async def get_product(pid: str, p: Principal = Depends(customer_user)):
    pr = await _product(p, pid)
    lines = await store.product_lines.find({"product_id": pid}, sort=[("created_at", 1)])
    items = {i["id"]: i for i in await store.items.find({"customer_id": p.customer_id})}
    out = []
    for l in lines:
        it = items.get(l["item_id"])
        if it:
            out.append({**l, "item": await item_view(it)})
    return {**pr, "lines": out}


@router.post("/products/{pid}/lines")
async def add_line(pid: str, body: LineIn, p: Principal = Depends(can_write)):
    await _product(p, pid)
    if body.new_item:
        _bad_unit(body.new_item.declared_unit)
        item = await store.items.insert({**body.new_item.model_dump(), "customer_id": p.customer_id, "alloc_mode": "share"})
    else:
        item = await _item(p, body.item_id)
    line = await store.product_lines.insert({"customer_id": p.customer_id, "product_id": pid, "item_id": item["id"],
                                             "qty": body.qty, "position": body.position})
    await audit.log(p.customer_id, p.email, "line.added", line["id"], {"product": pid, "item": item["name"]})
    return line


@router.put("/products/{pid}/lines/{lid}")
async def update_line(pid: str, lid: str, body: dict, p: Principal = Depends(can_write)):
    await _product(p, pid)
    line = await store.product_lines.get(lid, product_id=pid)
    if not line:
        raise HTTPException(404, "Line not found")
    patch = {}
    if "qty" in body:
        try:
            q = float(body["qty"])
        except (TypeError, ValueError):
            raise HTTPException(422, "qty must be a number")
        if not 0 < q <= 1e9:
            raise HTTPException(422, "qty must be more than 0")
        patch["qty"] = q
    if "position" in body:
        patch["position"] = str(body["position"])[:80]
    return await store.product_lines.update(lid, patch)


@router.delete("/products/{pid}/lines/{lid}")
async def delete_line(pid: str, lid: str, p: Principal = Depends(can_write)):
    await _product(p, pid)
    if not await store.product_lines.delete(lid, product_id=pid):
        raise HTTPException(404, "Line not found")
    return {"ok": True}


# ---------------------------------------------------------------- items
@router.get("/items")
async def list_items(p: Principal = Depends(customer_user)):
    items = await store.items.find({"customer_id": p.customer_id}, sort=[("name", 1)])
    lines = await store.product_lines.find({"customer_id": p.customer_id})
    return [{**await item_view(i), "used_in": sorted({l["product_id"] for l in lines if l["item_id"] == i["id"]})} for i in items]


@router.post("/items")
async def create_item(body: ItemIn, p: Principal = Depends(can_write)):
    _bad_unit(body.declared_unit)
    return await store.items.insert({**body.model_dump(), "customer_id": p.customer_id, "alloc_mode": "share"})


@router.put("/items/{iid}")
async def update_item(iid: str, body: ItemIn, p: Principal = Depends(can_write)):
    await _item(p, iid)
    _bad_unit(body.declared_unit)
    return await store.items.update(iid, body.model_dump())


@router.delete("/items/{iid}")
async def delete_item(iid: str, p: Principal = Depends(can_write)):
    await _item(p, iid)
    if await store.product_lines.count({"item_id": iid}):
        raise HTTPException(409, "This item is still used in a product. Remove it from the product first.")
    if await store.assignments.count({"item_id": iid}):
        raise HTTPException(409, "This item has supplier tasks and cannot be deleted")
    await store.allocations.delete_many({"item_id": iid})
    await store.items.delete(iid)
    return {"ok": True}


@router.put("/items/{iid}/allocations")
async def set_allocations(iid: str, body: AllocIn, p: Principal = Depends(can_write)):
    """Replace the supplier split of an item. mode 'share' = % per supplier; 'quantity' = yearly quantity per supplier
    (shares are then worked out from the quantities). One mode per item."""
    item = await _item(p, iid)
    if body.mode not in ("share", "quantity"):
        raise HTTPException(422, "mode must be share or quantity")
    ids = [r.supplier_id for r in body.rows]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "Each supplier can be listed only once per item")
    own = {s["id"]: s for s in await store.suppliers.find({"customer_id": p.customer_id})}
    if any(i not in own for i in ids):
        raise HTTPException(404, "Supplier not found")
    rows = []
    if body.mode == "share":
        for r in body.rows:
            if r.share_pct is None:
                raise HTTPException(422, "Give a share % for every supplier")
            rows.append({"supplier_id": r.supplier_id, "share_pct": float(r.share_pct), "yearly_qty": None, "price": r.price})
        if sum(r["share_pct"] for r in rows) > 100 + TOL:
            raise HTTPException(422, "The shares add up to more than 100%")
    else:
        total = sum(r.yearly_qty or 0 for r in body.rows)
        for r in body.rows:
            if r.yearly_qty is None:
                raise HTTPException(422, "Give a yearly quantity for every supplier")
            rows.append({"supplier_id": r.supplier_id, "yearly_qty": float(r.yearly_qty), "price": r.price,
                         "share_pct": (100.0 * r.yearly_qty / total) if total else 0.0})
    # A supplier that already works on a task cannot just be dropped from the item.
    asg = {a["supplier_id"]: a for a in await store.assignments.find({"item_id": iid})}
    for sid, a in asg.items():
        if sid not in ids and a["status"] != "Assigned":
            raise HTTPException(409, f"{own[sid]['name']} already works on this item ({a['status']}). Keep the supplier, set the share to 0.")
    for sid, a in asg.items():
        if sid not in ids:
            await store.assignments.delete(a["id"])
    await store.allocations.delete_many({"item_id": iid})
    for r in rows:
        await store.allocations.insert({**r, "item_id": iid, "customer_id": p.customer_id})
    await store.items.update(iid, {"alloc_mode": body.mode})
    await audit.log(p.customer_id, p.email, "allocation.saved", iid, {"mode": body.mode, "suppliers": len(rows), "prices": sum(1 for r in rows if r.get("price") is not None)})
    return await item_view(await store.items.get(iid))


# ---------------------------------------------------------------- assignments
async def _assign_item(p: Principal, item: dict, due: str, only_new: bool = True) -> tuple[list[dict], list[str]]:
    allocs = await store.allocations.find({"item_id": item["id"]})
    created, skipped = [], []
    st = alloc_state(item, allocs)
    if not st["complete"]:
        return [], [f"{item['name']}: the shares add up to {st['total_pct']:g}%, not 100%"]
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": p.customer_id})}
    for a in allocs:
        s = sups.get(a["supplier_id"])
        if not s or s.get("status") != "active":
            skipped.append(f"{item['name']}: supplier {s['name'] if s else '?'} is disabled")
            continue
        if await store.assignments.one({"item_id": item["id"], "supplier_id": a["supplier_id"]}):
            continue
        t = await store.assignments.insert({"customer_id": p.customer_id, "item_id": item["id"], "supplier_id": a["supplier_id"],
                                            "status": "Assigned", "due_date": due, "reminders_sent": 0, "last_reminder": None,
                                            "history": [{"at": _now(), "event": "Assigned", "by": p.email}]})
        created.append(t)
    return created, skipped


def _now() -> str:
    from ..core.store import now
    return now()


async def _due(p: Principal, body: dict) -> str:
    due = (body or {}).get("due_date")
    if due:
        try:
            date.fromisoformat(due)
        except ValueError:
            raise HTTPException(422, "due_date must look like 2027-03-31")
        return due
    return (date.today() + timedelta(days=(await get_settings(p.customer_id))["default_due_days"])).isoformat()


@router.post("/products/{pid}/assign")
async def assign_product(pid: str, body: dict | None = None, p: Principal = Depends(can_write)):
    await _product(p, pid)
    due = await _due(p, body or {})
    lines = await store.product_lines.find({"product_id": pid})
    created, skipped, seen = [], [], set()
    for l in lines:
        if l["item_id"] in seen:
            continue
        seen.add(l["item_id"])
        c, s = await _assign_item(p, await store.items.get(l["item_id"]), due)
        created += c
        skipped += s
    await audit.log(p.customer_id, p.email, "assignments.created", pid, {"created": len(created)})
    return {"created": len(created), "skipped": skipped}


@router.post("/assign-all")
async def assign_all(body: dict | None = None, p: Principal = Depends(can_write)):
    """Create the missing tasks for every item whose shares add up to 100%, across all products."""
    due = await _due(p, body or {})
    created, skipped, seen = [], [], set()
    for l in await store.product_lines.find({"customer_id": p.customer_id}):
        if l["item_id"] in seen:
            continue
        seen.add(l["item_id"])
        item = await store.items.get(l["item_id"])
        if not item:
            continue
        c, s = await _assign_item(p, item, due)
        created += c
        skipped += s
    await audit.log(p.customer_id, p.email, "assignments.created", "all", {"created": len(created)})
    return {"created": len(created), "skipped": skipped}


@router.post("/items/{iid}/assign")
async def assign_one_item(iid: str, body: dict | None = None, p: Principal = Depends(can_write)):
    item = await _item(p, iid)
    c, s = await _assign_item(p, item, await _due(p, body or {}))
    await audit.log(p.customer_id, p.email, "assignments.created", iid, {"created": len(c)})
    return {"created": len(c), "skipped": s}


@router.get("/assignments")
async def list_assignments(status: str = "", supplier_id: str = "", p: Principal = Depends(customer_user)):
    q: dict = {"customer_id": p.customer_id}
    if status:
        q["status"] = status
    if supplier_id:
        q["supplier_id"] = supplier_id
    rows = await store.assignments.find(q, sort=[("due_date", 1)])
    items = {i["id"]: i for i in await store.items.find({"customer_id": p.customer_id})}
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": p.customer_id})}
    today = date.today().isoformat()
    out = []
    for a in rows:
        it, s = items.get(a["item_id"], {}), sups.get(a["supplier_id"], {})
        out.append({**a, "item_name": it.get("name", "?"), "part_number": it.get("part_number", ""),
                    "supplier_name": s.get("name", "?"), "overdue": a["status"] in WAITING_ON_SUPPLIER and (a.get("due_date") or "9999") < today})
    return out
