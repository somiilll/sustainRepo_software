"""Supplier side: tasks, the guided PCF builder, uploads and AI help.

Every query filters by the supplier id of the signed-in user (from the database, not from the request).
The supplier never sees emission factor values, other suppliers, shares, product names or volumes.
"""
import time
from collections import defaultdict
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from ..ai import service as ai
from ..core import audit, outbox
from ..core.auth import Principal, supplier_user
from ..core.files import read_file, save_upload
from ..core.store import new_id, now, store
from ..engine import bom
from ..engine.factors_import import SECTORS
from ..engine.pcf import compute_pcf
from ..engine.schemas import Inputs
from ..engine.units import ENERGY_UNITS, MASS_UNITS, VOLUME_UNITS

router = APIRouter(prefix="/api/value-chain/supplier")
EDITABLE = ("Assigned", "In progress", "Returned")
_ai_calls: dict[str, list[float]] = defaultdict(list)
AI_LIMIT_PER_HOUR = 40


def _ai_gate(p: Principal):
    """AI costs money: a simple per-user limit per hour."""
    now_t = time.time()
    calls = [t for t in _ai_calls[p.user_id] if now_t - t < 3600]
    if len(calls) >= AI_LIMIT_PER_HOUR:
        raise HTTPException(429, "Too many AI requests this hour. Please try again later.")
    calls.append(now_t)
    _ai_calls[p.user_id] = calls


async def _task(p: Principal, aid: str) -> dict:
    a = await store.assignments.get(aid, supplier_id=p.supplier_id, customer_id=p.customer_id)
    if not a:
        raise HTTPException(404, "Task not found")
    return a


async def _factors(customer_id: str) -> list[dict]:
    return await store.factors.find({"customer_id": customer_id, "active": True})


def supplier_view(result: dict | None) -> dict | None:
    """Result without factor values."""
    if not result:
        return None
    lines = [{k: v for k, v in l.items() if k not in ("factor", "location_kg", "market_kg", "per_piece_input")} for l in result["lines"]]
    return {**result, "lines": lines}


def _progress(inputs: dict | None) -> float:
    if not inputs:
        return 0.0
    done = [bool((inputs.get("about") or {}).get("unit_mass_kg")), bool(inputs.get("materials")), bool(inputs.get("energy")), bool(inputs.get("transport"))]
    return sum(done) / 4


# ------------------------------------------------------------------ catalogue (plain names, no numbers)
@router.get("/catalog")
async def catalog(p: Principal = Depends(supplier_user)):
    fs = await _factors(p.customer_id)

    def uniq(cat: str):
        seen, out = set(), []
        for f in sorted(fs, key=lambda x: x["name"]):
            if f["category"] == cat and f["key"] not in seen:
                seen.add(f["key"])
                out.append({"key": f["key"], "name": f["name"], "units": f.get("allowed_units") or [f["unit"]]})
        return out

    countries = sorted({f["country"] for f in fs if f["category"] == "electricity" and f.get("country")})
    return {"materials": uniq("material"), "transport": uniq("transport"), "packaging": uniq("packaging"), "waste": uniq("waste"),
            "fuels": uniq("fuel"), "refrigerants": uniq("refrigerant"), "countries": countries, "sectors": SECTORS,
            "energy_units": ENERGY_UNITS, "mass_units": MASS_UNITS, "volume_units": VOLUME_UNITS,
            "processes": [{"key": k, "name": v[0]} for k, v in ai.ESTIMATE_PROCESSES.items()],
            "ai_available": ai.available(), "factors_loaded": bool(fs)}


# ------------------------------------------------------------------ tasks
@router.get("/tasks")
async def tasks(p: Principal = Depends(supplier_user)):
    rows = await store.assignments.find({"supplier_id": p.supplier_id, "customer_id": p.customer_id}, sort=[("due_date", 1)])
    items = {i["id"]: i for i in await store.items.find({"customer_id": p.customer_id})}
    pcfs = {d["assignment_id"]: d for d in await store.supplier_pcfs.find({"supplier_id": p.supplier_id})}
    today = date.today().isoformat()
    out = []
    for a in rows:
        it, doc = items.get(a["item_id"], {}), pcfs.get(a["id"])
        comment = next((h for h in reversed(a.get("history", [])) if h.get("comment")), None)
        out.append({"id": a["id"], "status": a["status"], "due_date": a.get("due_date"),
                    "overdue": a["status"] in EDITABLE and (a.get("due_date") or "9999") < today,
                    "item": {"name": it.get("name"), "part_number": it.get("part_number"), "declared_unit": it.get("declared_unit")},
                    "progress": _progress(doc["inputs"]) if doc else 0.0, "total": (doc or {}).get("result", {}).get("total") if doc else None,
                    "last_comment": comment})
    return out


@router.get("/tasks/{aid}")
async def task(aid: str, p: Principal = Depends(supplier_user)):
    a = await _task(p, aid)
    it = await store.items.get(a["item_id"]) or {}
    doc = await store.supplier_pcfs.one({"assignment_id": aid})
    files = await store.files.find({"assignment_id": aid, "supplier_id": p.supplier_id})
    return {"id": a["id"], "status": a["status"], "due_date": a.get("due_date"), "editable": a["status"] in EDITABLE,
            "item": {"name": it.get("name"), "part_number": it.get("part_number"), "declared_unit": it.get("declared_unit"),
                     "unit_mass_kg": it.get("unit_mass_kg"), "description": it.get("description", "")},
            "inputs": (doc or {}).get("inputs"), "result": supplier_view((doc or {}).get("result")),
            "versions": [{"version": v["version"], "submitted_at": v["submitted_at"], "total": v["result"]["total"], "status": v.get("status", "Submitted"),
                          "comment": v.get("comment", "")} for v in (doc or {}).get("versions", [])],
            "history": [{"at": h["at"], "event": h["event"], "comment": h.get("comment", "")} for h in a.get("history", [])],
            "files": [{"id": f["id"], "name": f["name"], "kind": f["kind"], "size": f["size"]} for f in files]}


class InputsBody(BaseModel):
    inputs: Inputs


async def _recalc(a: dict, inputs: Inputs, customer_id: str) -> dict:
    doc = await store.supplier_pcfs.one({"assignment_id": a["id"]})
    return compute_pcf(inputs, await _factors(customer_id), market_approved=bool(doc and doc.get("market_approved")))


@router.post("/tasks/{aid}/calculate")
async def calculate(aid: str, body: InputsBody, p: Principal = Depends(supplier_user)):
    """Dry run: nothing is saved."""
    a = await _task(p, aid)
    return supplier_view(await _recalc(a, body.inputs, p.customer_id))


@router.put("/tasks/{aid}/inputs")
async def save_inputs(aid: str, body: InputsBody, p: Principal = Depends(supplier_user)):
    a = await _task(p, aid)
    if a["status"] not in EDITABLE:
        raise HTTPException(409, f"This task is {a['status']} and cannot be changed now")
    result = await _recalc(a, body.inputs, p.customer_id)
    data = body.inputs.model_dump()
    doc = await store.supplier_pcfs.one({"assignment_id": aid})
    if doc:
        await store.supplier_pcfs.update(doc["id"], {"inputs": data, "result": result})
    else:
        await store.supplier_pcfs.insert({"assignment_id": aid, "customer_id": p.customer_id, "supplier_id": p.supplier_id, "item_id": a["item_id"],
                                          "inputs": data, "result": result, "versions": [], "market_approved": False})
    if a["status"] == "Assigned":
        await store.assignments.update(aid, {"status": "In progress", "history": [*a["history"], {"at": now(), "event": "Started", "by": p.email}]})
    return supplier_view(result)


@router.post("/tasks/{aid}/submit")
async def submit(aid: str, p: Principal = Depends(supplier_user)):
    a = await _task(p, aid)
    if a["status"] not in EDITABLE:
        raise HTTPException(409, f"This task is {a['status']}")
    doc = await store.supplier_pcfs.one({"assignment_id": aid})
    if not doc:
        raise HTTPException(422, "Nothing entered yet")
    result = compute_pcf(Inputs.model_validate(doc["inputs"]), await _factors(p.customer_id), market_approved=bool(doc.get("market_approved")))
    if not result["complete"]:
        raise HTTPException(422, "The footprint is not complete yet. Fix the red points on the last step first.")
    version = len(doc["versions"]) + 1
    snap = {"version": version, "submitted_at": now(), "by": p.email, "inputs": doc["inputs"], "result": result, "status": "Submitted"}
    await store.supplier_pcfs.update(doc["id"], {"result": result, "versions": [*doc["versions"], snap], "overrides": {}})
    await store.assignments.update(aid, {"status": "Submitted", "submitted_at": now(),
                                         "history": [*a["history"], {"at": now(), "event": f"Submitted (version {version})", "by": p.email}]})
    item, sup = await store.items.get(a["item_id"]), await store.suppliers.get(p.supplier_id)
    for u in await store.customer_users.find({"customer_id": p.customer_id, "status": "active"}):
        if u["role"] in ("admin", "editor"):
            await outbox.send(p.customer_id, u["email"], f"{sup['name']} submitted a footprint for {item['name']}",
                              f"Version {version} is waiting for your review.", kind="notice")
    await audit.log(p.customer_id, p.email, "pcf.submitted", aid, {"version": version})
    return {"ok": True, "version": version}


# ------------------------------------------------------------------ files, BOM, invoices
@router.post("/tasks/{aid}/files")
async def upload_evidence(aid: str, file: UploadFile = File(...), kind: str = Form("evidence"), p: Principal = Depends(supplier_user)):
    a = await _task(p, aid)
    if a["status"] not in EDITABLE:
        raise HTTPException(409, "This task cannot be changed now")
    doc, _ = await save_upload(file, customer_id=p.customer_id, supplier_id=p.supplier_id, assignment_id=aid, uploader=p.email,
                               kind=kind if kind in ("evidence", "bom", "invoice") else "evidence")
    return {"id": doc["id"], "name": doc["name"], "size": doc["size"], "kind": doc["kind"]}


@router.get("/files/{fid}")
async def download(fid: str, p: Principal = Depends(supplier_user)):
    f = await store.files.get(fid, supplier_id=p.supplier_id, customer_id=p.customer_id)
    if not f:
        raise HTTPException(404, "File not found")
    return Response(await read_file(fid), media_type=f["mime"], headers={"Content-Disposition": f'attachment; filename="{f["name"]}"',
                                                                  "X-Content-Type-Options": "nosniff"})


@router.post("/tasks/{aid}/bom")
async def read_bom(aid: str, file: UploadFile = File(...), p: Principal = Depends(supplier_user)):
    """Excel or CSV bill of materials -> proposed material lines. Nothing is saved until the supplier confirms."""
    a = await _task(p, aid)
    if a["status"] not in EDITABLE:
        raise HTTPException(409, "This task cannot be changed now")
    doc, raw = await save_upload(file, customer_id=p.customer_id, supplier_id=p.supplier_id, assignment_id=aid, uploader=p.email, kind="bom")
    if not doc["name"].lower().endswith((".xlsx", ".csv")):
        raise HTTPException(415, "A bill of materials must be an Excel (.xlsx) or CSV file")
    try:
        res = bom.parse_bom(raw, doc["name"])
    except Exception:
        raise HTTPException(422, "The file could not be read")
    cat = [{"key": f["key"], "name": f["name"]} for f in await _factors(p.customer_id) if f["category"] == "material"]
    unknown = [l["source_text"] for l in res["lines"] if not l["material_key"]]
    if unknown and ai.available():
        _ai_gate(p)
        guess = await ai.suggest_materials(sorted(set(unknown)), cat)
        for l in res["lines"]:
            if not l["material_key"] and guess.get(l["source_text"]):
                l["material_key"], l["by_ai"] = guess[l["source_text"]], True
    valid = {c["key"] for c in cat}
    for l in res["lines"]:
        if l["material_key"] and l["material_key"] not in valid:
            l["material_key"] = ""                               # key not in this customer's list
    return {**res, "file_id": doc["id"]}


@router.post("/tasks/{aid}/invoice")
async def read_invoice(aid: str, file: UploadFile = File(...), p: Principal = Depends(supplier_user)):
    a = await _task(p, aid)
    if a["status"] not in EDITABLE:
        raise HTTPException(409, "This task cannot be changed now")
    doc, raw = await save_upload(file, customer_id=p.customer_id, supplier_id=p.supplier_id, assignment_id=aid, uploader=p.email, kind="invoice")
    fuels = [{"key": f["key"], "name": f["name"]} for f in await _factors(p.customer_id) if f["category"] == "fuel" and f["sector"] == "Manufacturing"]
    if ai.available():
        _ai_gate(p)
    res = await ai.extract_invoice(raw, doc["mime"], fuels)
    return {**res, "file_id": doc["id"]}


class HelpBody(BaseModel):
    topic: str = Field(max_length=30)
    question: str = Field(min_length=1, max_length=800)
    context: str = Field(default="", max_length=800)


@router.post("/ai/help")
async def help_(body: HelpBody, p: Principal = Depends(supplier_user)):
    if ai.available():
        _ai_gate(p)
    return await ai.help_answer(body.question, body.topic, body.context)


class EstimateBody(BaseModel):
    process: str = Field(max_length=30)
    mass_kg: float = Field(gt=0, le=1e6)


@router.post("/ai/estimate-energy")
async def estimate(body: EstimateBody, p: Principal = Depends(supplier_user)):
    return ai.estimate_energy(body.process, body.mass_kg)


@router.get("/history")
async def history(p: Principal = Depends(supplier_user)):
    """All events and customer comments over all tasks of this supplier, newest first."""
    rows = await store.assignments.find({"supplier_id": p.supplier_id, "customer_id": p.customer_id})
    items = {i["id"]: i for i in await store.items.find({"customer_id": p.customer_id})}
    out = []
    for a in rows:
        for h in a.get("history", []):
            out.append({"task_id": a["id"], "item": items.get(a["item_id"], {}).get("name", "?"), "at": h["at"], "event": h["event"],
                        "comment": h.get("comment", "")})
    return sorted(out, key=lambda x: x["at"], reverse=True)[:500]


# ------------------------------------------------------------------ anonymised comparison and certificate
MIN_PEERS = 2   # fewer other suppliers than this and a comparison would point at one company, so none is shown
TIPS = {
    "materials": "Materials are your largest gap. Ask your material suppliers for their own footprints, use more recycled content, or cut scrap and weight.",
    "energy": "Energy is your largest gap. Renewable electricity (a supply contract or on-site solar) and more efficient equipment have the biggest effect.",
    "transport": "Transport is your largest gap. Use rail or sea instead of road or air where you can, and fill trucks better.",
    "packaging": "Packaging is your largest gap. Reusable or lighter packaging lowers this part quickly.",
    "waste": "Waste is your largest gap. Recycle more of your production waste instead of sending it to landfill.",
}


def _median(xs: list[float]) -> float:
    s = sorted(xs)
    n = len(s)
    return (s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2) if n else 0.0


def compare_anonymised(own: dict, others: list[dict]) -> dict:
    """own / others: {"total": kg per unit, "stages": {...}, "measured_share": x}. Only group figures leave this function."""
    if len(others) < MIN_PEERS:
        return {"available": False, "peers": len(others)}
    totals = [o["total"] for o in others]
    med = _median(totals)
    below = sum(1 for t in totals if t < own["total"])
    pos = below / len(totals)
    band = "lower" if pos <= 0.25 else "upper" if pos >= 0.75 else "middle"
    stages = []
    for k in sorted({k for o in [own, *others] for k in o["stages"]}):
        peer = _median([o["stages"].get(k, 0.0) for o in others])
        stages.append({"stage": k, "own_kg": own["stages"].get(k, 0.0), "peer_median_kg": peer})
    gap = max(stages, key=lambda s: s["own_kg"] - s["peer_median_kg"], default=None)
    tip = TIPS.get(gap["stage"]) if gap and gap["own_kg"] - gap["peer_median_kg"] > 0.05 * max(med, 1e-9) else None
    return {"available": True, "peers": len(others), "own_kg": own["total"], "peer_median_kg": med,
            "vs_median_pct": ((own["total"] - med) / med * 100) if med else 0.0, "band": band,
            "own_measured_pct": own.get("measured_share", 0.0) * 100,
            "peer_measured_pct": _median([o.get("measured_share", 0.0) for o in others]) * 100,
            "stages": stages, "tip": tip}


@router.get("/benchmark")
async def benchmark(p: Principal = Depends(supplier_user)):
    """For each of this supplier's approved footprints: how it compares with other suppliers of the same item, without naming them."""
    from .review import approved_pcfs
    pcfs = await approved_pcfs(p.customer_id)
    assigns = await store.assignments.find({"customer_id": p.customer_id, "status": "Approved"})
    items = {i["id"]: i for i in await store.items.find({"customer_id": p.customer_id})}
    out = []
    for a in assigns:
        if a["supplier_id"] != p.supplier_id or a["id"] not in pcfs:
            continue
        others = [pcfs[b["id"]] for b in assigns if b["item_id"] == a["item_id"] and b["supplier_id"] != p.supplier_id and b["id"] in pcfs]
        it = items.get(a["item_id"], {})
        out.append({"task_id": a["id"], "item": it.get("name", "?"), "part_number": it.get("part_number", ""), "declared_unit": it.get("declared_unit", "piece"),
                    "version": pcfs[a["id"]]["version"], **compare_anonymised(pcfs[a["id"]], others)})
    return sorted(out, key=lambda x: (not x.get("available"), -(x.get("vs_median_pct") or 0)))


def certificate_code(aid: str, version: int, total: float) -> str:
    import hashlib
    return "SR-" + hashlib.sha256(f"{aid}:{version}:{total:.6f}".encode()).hexdigest()[:10].upper()


async def _certificate(a: dict) -> dict | None:
    d = await store.supplier_pcfs.one({"assignment_id": a["id"]})
    v = next((v for v in reversed((d or {}).get("versions", [])) if v.get("status") == "Approved"), None)
    if not v:
        return None
    it = await store.items.get(a["item_id"]) or {}
    s = await store.suppliers.get(a["supplier_id"]) or {}
    c = await store.customers.get(a["customer_id"]) or {}
    r = v["result"]
    return {"code": certificate_code(a["id"], v["version"], r["total"]), "supplier": s.get("name", ""), "supplier_country": s.get("country", ""),
            "customer": c.get("name", ""), "item": it.get("name", ""), "part_number": it.get("part_number", ""),
            "declared_unit": it.get("declared_unit", "piece"), "total_kg": r["total"], "stages": r["stages"],
            "measured_pct": r.get("measured_share", 0.0) * 100, "version": v["version"], "approved_at": v.get("approved_at"),
            "site_country": ((v.get("inputs") or {}).get("about") or {}).get("site_country", ""),
            "method": "Cradle-to-gate product carbon footprint per declared unit, following ISO 14067 and the GHG Protocol Product Standard. "
                      "Calculated in SustainRepo and reviewed and approved by the customer named on this certificate."}


@router.get("/tasks/{aid}/certificate")
async def certificate(aid: str, p: Principal = Depends(supplier_user)):
    cert = await _certificate(await _task(p, aid))
    if not cert:
        raise HTTPException(409, "A certificate is available after your customer approves the footprint")
    return cert


verify_router = APIRouter(prefix="/api/value-chain")


@verify_router.get("/verify/{code}")
async def verify(code: str):
    """Public check of a certificate code. Returns only what is printed on the certificate."""
    code = code.strip().upper()
    if not code.startswith("SR-") or len(code) != 13:
        raise HTTPException(404, "Unknown certificate code")
    for a in await store.assignments.find({"status": "Approved"}):
        cert = await _certificate(a)
        if cert and cert["code"] == code:
            keep = ("code", "supplier", "customer", "item", "part_number", "declared_unit", "total_kg", "version", "approved_at")
            return {"valid": True, **{k: cert[k] for k in keep}}
    raise HTTPException(404, "Unknown certificate code, or the footprint was replaced by a newer version")
