"""Customer side: emission factors. List, edit, import from Excel/CSV, load the starter sets.

A factor keeps its history: a changed factor is stored as a new version and the old one is marked inactive.
"""
import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..core import audit
from ..core.auth import Principal, admin_only, can_write, customer_user
from ..core.store import new_id, store
from ..engine import factors_import as fi

router = APIRouter(prefix="/api/value-chain/customer/factors")
MAX_UPLOAD = 10 * 1024 * 1024
_pending: dict[str, dict] = {}        # import_id -> {customer_id, raw, filename, kind}


class FactorIn(BaseModel):
    category: str
    key: str = Field(default="", max_length=80)
    name: str = Field(min_length=1, max_length=160)
    unit: str = Field(min_length=1, max_length=20)
    co2e: float = Field(ge=0, le=1e7)
    country: str = Field(default="", max_length=60)
    sector: str = Field(default="", max_length=60)
    source: str = Field(default="", max_length=200)
    year: int | None = Field(default=None, ge=1990, le=2100)
    notes: str = Field(default="", max_length=500)


def identity(f: dict) -> tuple:
    return (f["category"], f["key"], (f.get("country") or "").lower(), (f.get("sector") or "").lower())


async def upsert(customer_id: str, cands: list[dict], quality: str, batch: str) -> dict:
    """Insert candidates. A changed value becomes version n+1 and the old row is kept as inactive."""
    existing = {identity(f): f for f in await store.factors.find({"customer_id": customer_id, "active": True})}
    res = {"added": 0, "updated": 0, "unchanged": 0, "duplicates": 0}
    by_id: dict[tuple, dict] = {}
    for c in cands:                                  # same identity twice in one file: the last row wins
        if identity(c) in by_id:
            res["duplicates"] += 1
        by_id[identity(c)] = c
    for c in by_id.values():
        old = existing.get(identity(c))
        if old and abs(old["co2e"] - c["co2e"]) < 1e-12 and old.get("source") == c.get("source"):
            res["unchanged"] += 1
            continue
        version = 1
        if old:
            await store.factors.update(old["id"], {"active": False})
            version = old.get("version", 1) + 1
            res["updated"] += 1
        else:
            res["added"] += 1
        await store.factors.insert({**c, "customer_id": customer_id, "active": True, "version": version,
                                    "quality": quality, "batch": batch})
    return res


@router.get("")
async def list_factors(category: str = "", q: str = "", country: str = "", sector: str = "", inactive: bool = False,
                       limit: int = 500, p: Principal = Depends(customer_user)):
    query: dict = {"customer_id": p.customer_id}
    if not inactive:
        query["active"] = True
    if category:
        query["category"] = category
    rows = await store.factors.find(query, sort=[("category", 1), ("name", 1)])
    if q:
        ql = q.lower()
        rows = [r for r in rows if ql in r["name"].lower() or ql in r["key"]]
    if country:
        rows = [r for r in rows if (r.get("country") or "").lower() == country.lower()]
    if sector:
        rows = [r for r in rows if (r.get("sector") or "") == sector]
    return {"total": len(rows), "rows": rows[: max(1, min(limit, 2000))]}


@router.get("/summary")
async def summary(p: Principal = Depends(customer_user)):
    rows = await store.factors.find({"customer_id": p.customer_id, "active": True})
    by: dict[str, dict] = {}
    for r in rows:
        d = by.setdefault(r["category"], {"category": r["category"], "count": 0, "sources": set()})
        d["count"] += 1
        d["sources"].add(r.get("source", ""))
    return [{**d, "sources": sorted(d["sources"])} for d in by.values()]


@router.get("/countries")
async def countries(p: Principal = Depends(customer_user)):
    rows = await store.factors.find({"customer_id": p.customer_id, "active": True, "category": "electricity"})
    return sorted({r["country"] for r in rows if r.get("country")})


@router.post("")
async def create_factor(body: FactorIn, p: Principal = Depends(can_write)):
    d = body.model_dump()
    if d["category"] not in fi.CATEGORIES:
        raise HTTPException(422, f"category must be one of {', '.join(fi.CATEGORIES)}")
    d["key"] = fi.slug(d["key"] or d["name"])
    res = await upsert(p.customer_id, [{**d, "biogenic_co2": 0.0}], "custom", f"manual-{new_id()}")
    await audit.log(p.customer_id, p.email, "factor.saved", d["key"], {"co2e": d["co2e"]})
    return res


@router.delete("/{fid}")
async def deactivate(fid: str, p: Principal = Depends(can_write)):
    f = await store.factors.get(fid, customer_id=p.customer_id)
    if not f:
        raise HTTPException(404, "Factor not found")
    await store.factors.update(fid, {"active": False})
    await audit.log(p.customer_id, p.email, "factor.deactivated", f["key"])
    return {"ok": True}


@router.post("/load-starter")
async def load_starter(p: Principal = Depends(admin_only)):
    """Public starter set (materials, transport, packaging, waste), the grid file and the fuel workbook."""
    batch = f"starter-{new_id()}"
    fuels, warns = fi.parse_fuel_workbook(fi.DATA / "Final_fuel_EF_stationary_mobile_fugitive.xlsx")
    out = {
        "fuels_and_refrigerants": await upsert(p.customer_id, fuels, "workbook", batch),
        "grid": await upsert(p.customer_id, fi.parse_grid_csv(), "public", batch),
        "public": await upsert(p.customer_id, fi.parse_public_csv(), "public", batch),
        "warnings": warns,
    }
    await audit.log(p.customer_id, p.email, "factor.starter_loaded", batch)
    return out


@router.post("/import/preview")
async def import_preview(file: UploadFile = File(...), import_id: str = Form(""), mapping: str = Form(""),
                         default_category: str = Form(""), default_source: str = Form(""),
                         p: Principal = Depends(can_write)):
    """Step 1: send the file. Fuel workbook -> candidates at once. Other table -> headers and a suggested mapping.
    Step 2 (tables): send again with `import_id` and `mapping` to get the candidates."""
    if import_id:
        sess = _pending.get(import_id)
        if not sess or sess["customer_id"] != p.customer_id:
            raise HTTPException(404, "Import session expired. Upload the file again.")
        raw, filename = sess["raw"], sess["filename"]
    else:
        raw = await file.read(MAX_UPLOAD + 1)
        if len(raw) > MAX_UPLOAD:
            raise HTTPException(413, "File is larger than 10 MB")
        filename = file.filename or "upload"
        import_id = new_id()
        _pending[import_id] = {"customer_id": p.customer_id, "raw": raw, "filename": filename}
        if len(_pending) > 50:
            _pending.pop(next(iter(_pending)))
    try:
        if filename.lower().endswith((".xlsx", ".xlsm")):
            import io
            import openpyxl
            wb = openpyxl.load_workbook(io.BytesIO(raw), data_only=True)
            if fi.is_fuel_workbook(wb):
                cands, warns = fi.parse_fuel_workbook(raw)
                _pending[import_id]["cands"] = cands
                return {"import_id": import_id, "kind": "fuel-workbook", "count": len(cands), "sample": cands[:12],
                        "warnings": warns, "errors": []}
        headers, rows = fi.read_table(raw, filename)
    except ValueError as e:
        raise HTTPException(422, str(e))
    except Exception:
        raise HTTPException(422, "The file could not be read. Use .xlsx or .csv.")
    if not mapping:
        return {"import_id": import_id, "kind": "table", "headers": headers, "rows": len(rows), "sample_rows": rows[:5],
                "suggested_mapping": fi.suggest_mapping(headers)}
    try:
        mp = json.loads(mapping)
    except ValueError:
        raise HTTPException(422, "mapping must be JSON")
    defaults = {k: v for k, v in {"category": default_category, "source": default_source}.items() if v}
    cands, errors = fi.rows_with_mapping(rows, mp, defaults)
    _pending[import_id]["cands"] = cands
    return {"import_id": import_id, "kind": "table", "count": len(cands), "sample": cands[:12], "errors": errors[:50],
            "warnings": []}


@router.post("/import/commit")
async def import_commit(body: dict, p: Principal = Depends(can_write)):
    sess = _pending.get(str(body.get("import_id")))
    if not sess or sess["customer_id"] != p.customer_id or not sess.get("cands"):
        raise HTTPException(404, "Nothing to import. Upload and preview the file again.")
    batch = f"import-{new_id()}"
    res = await upsert(p.customer_id, sess["cands"], "imported", batch)
    _pending.pop(body["import_id"], None)
    await audit.log(p.customer_id, p.email, "factor.imported", batch, {"file": sess["filename"], **res})
    return res
