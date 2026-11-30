"""Customer side: review of submitted footprints, factor override, and the roll-up for the dashboards."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from ..core import audit, outbox
from ..core.auth import Principal, can_write, customer_user
from ..core.files import read_file
from ..core.store import now, store
from ..engine.pcf import compute_pcf
from ..engine.rollup import abatement_options, analysis_facts, compare_suppliers, compute_rollup, sourcing_options
from ..engine.schemas import Inputs

router = APIRouter(prefix="/api/value-chain/customer")


async def _assignment(p: Principal, aid: str) -> dict:
    a = await store.assignments.get(aid, customer_id=p.customer_id)
    if not a:
        raise HTTPException(404, "Task not found")
    return a


async def _factors(customer_id: str) -> list[dict]:
    return await store.factors.find({"customer_id": customer_id, "active": True})


async def approved_pcfs(customer_id: str) -> dict[str, dict]:
    """assignment_id -> figures of the latest APPROVED version. Drafts and unreviewed submissions never count."""
    out = {}
    approved = {a["id"] for a in await store.assignments.find({"customer_id": customer_id, "status": "Approved"})}
    for d in await store.supplier_pcfs.find({"customer_id": customer_id}):
        if d["assignment_id"] not in approved:
            continue
        v = next((v for v in reversed(d.get("versions", [])) if v.get("status") == "Approved"), None)
        if v:
            r = v["result"]
            out[d["assignment_id"]] = {"total": r["total"], "stages": r["stages"], "measured_share": r.get("measured_share", 0.0),
                                       "version": v["version"], "approved_at": v.get("approved_at")}
    return out


# ------------------------------------------------------------------ review
@router.get("/reviews/{aid}")
async def review_detail(aid: str, p: Principal = Depends(customer_user)):
    a = await _assignment(p, aid)
    item = await store.items.get(a["item_id"]) or {}
    sup = await store.suppliers.get(a["supplier_id"]) or {}
    doc = await store.supplier_pcfs.one({"assignment_id": aid})
    files = await store.files.find({"assignment_id": aid})
    return {"id": a["id"], "status": a["status"], "due_date": a.get("due_date"), "history": a.get("history", []),
            "item": {"id": item.get("id"), "name": item.get("name"), "part_number": item.get("part_number"), "declared_unit": item.get("declared_unit")},
            "supplier": {"id": sup.get("id"), "name": sup.get("name"), "country": sup.get("country")},
            "inputs": (doc or {}).get("inputs"), "result": (doc or {}).get("result"), "overrides": (doc or {}).get("overrides", {}),
            "market_approved": bool((doc or {}).get("market_approved")),
            "versions": [{"version": v["version"], "submitted_at": v["submitted_at"], "total": v["result"]["total"], "status": v.get("status"),
                          "comment": v.get("comment", "")} for v in (doc or {}).get("versions", [])],
            "files": [{"id": f["id"], "name": f["name"], "kind": f["kind"], "size": f["size"]} for f in files],
            "peers": await _peer_summary(p, a)}


async def _peer_summary(p: Principal, a: dict) -> dict:
    allocs = await store.allocations.find({"item_id": a["item_id"]})
    assigns = await store.assignments.find({"item_id": a["item_id"]})
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": p.customer_id})}
    pc = await approved_pcfs(p.customer_id)
    doc = await store.supplier_pcfs.one({"assignment_id": a["id"]})
    if doc and a["status"] == "Submitted":            # the submission under review is a comparison value too
        pc = {**pc, a["id"]: {"total": doc["result"]["total"], "stages": doc["result"]["stages"], "measured_share": doc["result"].get("measured_share")}}
    return compare_suppliers(a["item_id"], allocs, assigns, pc, sups)


@router.get("/files/{fid}")
async def download(fid: str, p: Principal = Depends(customer_user)):
    """Evidence a supplier uploaded (invoices, contracts). Only files of this customer."""
    f = await store.files.get(fid, customer_id=p.customer_id)
    if not f:
        raise HTTPException(404, "File not found")
    return Response(read_file(fid), media_type=f["mime"], headers={"Content-Disposition": f'attachment; filename="{f["name"]}"',
                                                                  "X-Content-Type-Options": "nosniff"})


class OverrideBody(BaseModel):
    overrides: dict[str, str] = Field(default_factory=dict)


@router.put("/reviews/{aid}/overrides")
async def set_overrides(aid: str, body: OverrideBody, p: Principal = Depends(can_write)):
    """Change the emission factor of single lines. Recalculates and returns the new result (saved with the submission)."""
    a = await _assignment(p, aid)
    if a["status"] != "Submitted":
        raise HTTPException(409, "Only a submitted footprint can be changed")
    doc = await store.supplier_pcfs.one({"assignment_id": aid})
    facs = await _factors(p.customer_id)
    valid = {f["id"] for f in facs}
    if any(v not in valid for v in body.overrides.values()):
        raise HTTPException(404, "Factor not found")
    result = compute_pcf(Inputs.model_validate(doc["inputs"]), facs, market_approved=bool(doc.get("market_approved")), overrides=body.overrides)
    await store.supplier_pcfs.update(doc["id"], {"overrides": body.overrides, "result": result})
    await audit.log(p.customer_id, p.email, "pcf.override", aid, {"lines": len(body.overrides)})
    return result


class DecisionBody(BaseModel):
    comment: str = Field(default="", max_length=1000)
    market_approved: bool = False


async def _finish(p: Principal, a: dict, status: str, comment: str, market: bool | None = None):
    doc = await store.supplier_pcfs.one({"assignment_id": a["id"]})
    if a["status"] != "Submitted" or not doc or not doc.get("versions"):
        raise HTTPException(409, "This footprint is not waiting for review")
    facs = await _factors(p.customer_id)
    patch: dict = {}
    result = doc["result"]
    if market is not None:
        patch["market_approved"] = market
        result = compute_pcf(Inputs.model_validate(doc["inputs"]), facs, market_approved=market, overrides=doc.get("overrides") or {})
        patch["result"] = result
    versions = list(doc["versions"])
    last = {**versions[-1], "status": status, "comment": comment, "reviewed_at": now(), "reviewed_by": p.email, "result": result}
    if status == "Approved":
        last["approved_at"] = now()
    versions[-1] = last
    patch["versions"] = versions
    await store.supplier_pcfs.update(doc["id"], patch)
    await store.assignments.update(a["id"], {"status": status, "history": [*a["history"], {"at": now(), "event": status, "by": p.email, "comment": comment}]})
    item = await store.items.get(a["item_id"])
    for u in await store.supplier_users.find({"supplier_id": a["supplier_id"], "status": "active"}):
        await outbox.send(p.customer_id, u["email"], f"Your footprint for {item['name']} was {status.lower()}", comment or "No comment.", kind="notice")
    await audit.log(p.customer_id, p.email, f"pcf.{status.lower()}", a["id"], {"market_approved": market})


@router.post("/reviews/{aid}/approve")
async def approve(aid: str, body: DecisionBody, p: Principal = Depends(can_write)):
    a = await _assignment(p, aid)
    doc = await store.supplier_pcfs.one({"assignment_id": aid})
    has_green = bool(doc and doc["inputs"]["electricity_contract"].get("green"))
    await _finish(p, a, "Approved", body.comment, market=body.market_approved if has_green else False)
    return {"ok": True}


@router.post("/reviews/{aid}/return")
async def return_(aid: str, body: DecisionBody, p: Principal = Depends(can_write)):
    if not body.comment.strip():
        raise HTTPException(422, "Tell the supplier what to fix")
    await _finish(p, await _assignment(p, aid), "Returned", body.comment.strip())
    return {"ok": True}


# ------------------------------------------------------------------ roll-up and dashboards
async def _rollup(p: Principal, year: int | None) -> dict:
    cid = p.customer_id
    return compute_rollup(await store.products.find({"customer_id": cid}), await store.product_lines.find({"customer_id": cid}),
                          await store.items.find({"customer_id": cid}), await store.allocations.find({"customer_id": cid}),
                          await store.assignments.find({"customer_id": cid}), await approved_pcfs(cid),
                          await store.suppliers.find({"customer_id": cid}), year, date.today().isoformat())


async def _cap_summary(customer_id: str, r: dict) -> dict:
    """Open and overdue action plans, and the emissions that sit under an open one (supplier + item)."""
    today = date.today().isoformat()
    open_caps = [c for c in await store.caps.find({"customer_id": customer_id}) if c["status"] != "Closed"]
    keys = {(c["supplier_id"], c["item_id"]) for c in open_caps if c.get("item_id")}
    under = 0.0
    for pr in r["products"]:
        for l in pr["lines"]:
            for s in l["suppliers"]:
                if (s["supplier_id"], l["item_id"]) in keys:
                    under += l["qty"] * s["contrib_kg"] * pr["volume"]
    return {"open": len(open_caps), "overdue": sum(1 for c in open_caps if c.get("due_date") and c["due_date"] < today), "emissions_t": under / 1000}


@router.get("/dashboard")
async def dashboard(year: int | None = None, p: Principal = Depends(customer_user)):
    r = await _rollup(p, year)
    r["years"] = sorted({int(x["reporting_year"]) for x in await store.products.find({"customer_id": p.customer_id}) if x.get("reporting_year")})
    r["awaiting_review"] = await store.assignments.count({"customer_id": p.customer_id, "status": "Submitted"})
    r["caps"] = await _cap_summary(p.customer_id, r)
    return r


@router.get("/simulator")
async def simulator(year: int | None = None, p: Principal = Depends(customer_user)):
    """Data for the sourcing simulator. The page does the what-if maths; nothing here changes the real shares."""
    r = await _rollup(p, year)
    years = sorted({int(x["reporting_year"]) for x in await store.products.find({"customer_id": p.customer_id}) if x.get("reporting_year")})
    from ..core.settings import get_settings
    cfg = await get_settings(p.customer_id)
    opts = sourcing_options(r)
    return {"scope3_t": r["scope3_t"], "years": years, "items": opts, "options": abatement_options(opts),
            "currency": cfg["currency"], "carbon_price": cfg["carbon_price"]}


@router.get("/analysis")
async def analysis(year: int | None = None, p: Principal = Depends(customer_user)):
    """Flat rows for the analysis page (one per product line x supplier). The page groups, filters and compares them."""
    cid = p.customer_id
    products = await store.products.find({"customer_id": cid})
    rows = analysis_facts(products, await store.product_lines.find({"customer_id": cid}), await store.items.find({"customer_id": cid}),
                          await store.allocations.find({"customer_id": cid}), await store.assignments.find({"customer_id": cid}),
                          await approved_pcfs(cid), await store.suppliers.find({"customer_id": cid}), year)
    years = sorted({int(x["reporting_year"]) for x in products if x.get("reporting_year")})
    return {"years": years, "rows": rows}


@router.get("/products/{pid}/rollup")
async def product_rollup(pid: str, p: Principal = Depends(customer_user)):
    if not await store.products.get(pid, customer_id=p.customer_id):
        raise HTTPException(404, "Product not found")
    r = await _rollup(p, None)
    return {"product": next((x for x in r["products"] if x["id"] == pid), None), "gaps": [g for g in r["gaps"] if g["product_id"] == pid]}


@router.get("/items/{iid}/compare")
async def item_compare(iid: str, p: Principal = Depends(customer_user)):
    if not await store.items.get(iid, customer_id=p.customer_id):
        raise HTTPException(404, "Item not found")
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": p.customer_id})}
    return compare_suppliers(iid, await store.allocations.find({"item_id": iid}), await store.assignments.find({"item_id": iid}),
                             await approved_pcfs(p.customer_id), sups)
