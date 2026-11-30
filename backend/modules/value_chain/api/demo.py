"""Load the demo data (suppliers, products, footprints, action plans) for the signed-in customer."""
import asyncio

from fastapi import APIRouter, Depends, HTTPException

from ..core.auth import Principal, admin_only
from ..core.store import store

router = APIRouter(prefix="/api/value-chain/customer/demo")
_runs: dict[str, dict] = {}
WIPE = ("products", "items", "product_lines", "allocations", "assignments", "supplier_pcfs", "caps", "files", "outbox", "audit")


async def _run(cid: str, replace: bool):
    from ..demo_seed import run_demo

    try:
        if replace:
            for name in WIPE:
                await getattr(store, name).delete_many({"customer_id": cid})
            await store.suppliers.delete_many({"customer_id": cid, "demo": True})
        _runs[cid] = {"state": "running", "log": []}
        log = await run_demo(cid)
        _runs[cid] = {"state": "done", "log": [x for x in log if "logins" not in x]}
    except Exception as e:                      # surfaced to the admin, not swallowed
        _runs[cid] = {"state": "failed", "log": [f"{type(e).__name__}: {e}"]}


@router.post("/load")
async def load(replace: bool = False, p: Principal = Depends(admin_only)):
    if _runs.get(p.customer_id, {}).get("state") == "running":
        raise HTTPException(409, "Demo data is already loading")
    if not replace and await store.products.count({"customer_id": p.customer_id}):
        raise HTTPException(409, "This organization already has PCF products")
    _runs[p.customer_id] = {"state": "running", "log": []}
    asyncio.create_task(_run(p.customer_id, replace))
    return {"state": "running"}


@router.get("/status")
async def status(p: Principal = Depends(admin_only)):
    return _runs.get(p.customer_id, {"state": "idle", "log": []})
