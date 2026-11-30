"""REST API for the PCF add-on. Mounted at /api/pcf."""
import csv
import io
import re

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response

from ..adapters import cbam
from ..adapters.base import get_adapter
from ..core import db
from ..core.auth import User, current_user, require_role
from ..core.config import settings
from ..engine.calc import compute, default_eol_lines
from ..engine.units import UNITS
from ..reference.ef_library import CATEGORIES, GWP_SET, grid_id
from ..reference.geo import COUNTRIES
from ..reports import pact, pdf, xlsx
from .factors import all_factors, custom_factors, get_settings, lookup_for, save_settings

router = APIRouter(prefix="/api/pcf")

SECTIONS = ("components", "manufacturing", "distribution", "use", "eol")
HEADER_FIELDS = ("name", "sku", "category", "description", "facility_id", "manufacturing_location", "reference_year",
                 "declared_unit", "unit_weight_kg", "boundary", "production_volume", "lifetime_years", "use_location",
                 "status", "verifier", "pcr", "allocation_method", "notes", "cpc_code")
STATUSES = ("Draft", "In review", "Verified", "Archived")


def _404(doc, what="Product"):
    if doc is None:
        raise HTTPException(404, f"{what} not found")
    return doc


def _safe(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("_")[:60] or "product"


def _num(v, field: str, minimum: float = 0, allow_none=True):
    if v in (None, ""):
        if allow_none:
            return None
        raise HTTPException(422, f"{field} is required")
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise HTTPException(422, f"{field} must be a number") from None
    if x < minimum:
        raise HTTPException(422, f"{field} must be ≥ {minimum:g}")
    return x


def _validate_header(body: dict) -> dict:
    out = {k: body[k] for k in HEADER_FIELDS if k in body}
    if "name" in out and not str(out["name"]).strip():
        raise HTTPException(422, "Product name is required")
    if "boundary" in out and out["boundary"] not in ("cradle-to-gate", "cradle-to-grave"):
        raise HTTPException(422, "Boundary must be cradle-to-gate or cradle-to-grave")
    if "declared_unit" in out and out["declared_unit"] not in ("piece", "kg"):
        raise HTTPException(422, "Declared unit must be 'piece' or 'kg'")
    if "status" in out and out["status"] not in STATUSES:
        raise HTTPException(422, f"Status must be one of {', '.join(STATUSES)}")
    for k in ("unit_weight_kg", "production_volume", "lifetime_years"):
        if k in out:
            out[k] = _num(out[k], k)
    if "reference_year" in out:
        out["reference_year"] = int(_num(out["reference_year"], "reference_year", 2000, False))
    return out


def _validate_line(section: str, body: dict) -> dict:
    line = {k: v for k, v in body.items() if k not in ("org_id",)}
    for k in ("quantity", "unit_mass", "waste_pct", "amount", "allocation_pct", "distance_km", "mass_kg", "factor_value",
              "td_loss_pct", "contract_ef", "lifetime_years", "biogenic_c"):
        if k in line:
            line[k] = _num(line[k], k)
    if section == "components":
        if not str(line.get("name", "")).strip():
            raise HTTPException(422, "Component name is required")
        if not line.get("unit_mass"):
            raise HTTPException(422, "Weight must be greater than 0")
        if (line.get("ef_source") or "library") == "library" and not line.get("ef_id"):
            raise HTTPException(422, "Choose an emission factor")
        if line.get("ef_source") in ("supplier", "custom", "cbam_dv", "cbam_installation") and line.get("factor_value") is None:
            raise HTTPException(422, "Enter the factor value (kgCO₂e per kg)")
        if line.get("waste_pct") and line["waste_pct"] >= 100:
            raise HTTPException(422, "Waste % must be below 100")
    if section in ("manufacturing", "use"):
        if line.get("amount") is None:
            raise HTTPException(422, "Amount is required")
        if line.get("unit") not in UNITS:
            raise HTTPException(422, f"Unit must be one of {', '.join(UNITS)}")
        if line.get("allocation_pct") is not None and line["allocation_pct"] > 100:
            raise HTTPException(422, "Allocation must be between 0 and 100 %")
        if line.get("td_loss_pct") is not None and line["td_loss_pct"] >= 100:
            raise HTTPException(422, "T&D loss must be below 100 %")
    if section == "distribution" and line.get("distance_km") is None:
        raise HTTPException(422, "Distance is required")
    if section == "eol":
        if line.get("treatment") not in ("recycling", "landfill", "incineration"):
            raise HTTPException(422, "Treatment must be recycling, landfill or incineration")
        if line.get("mass_kg") is None:
            raise HTTPException(422, "Mass is required")
    return line


async def _computed(org_id: str, p: dict) -> dict:
    return compute(p, await lookup_for(org_id), await get_settings(org_id))


def _summary(r: dict) -> dict:
    return {k: r[k] for k in ("total", "intensity_per_kg", "dqr", "primary_data_share", "unit_weight_kg", "declared_unit", "boundary")} | {
        "stages": [{k: s[k] for k in ("key", "co2e", "share")} for s in r["stages"]],
        "warnings": len(r["warnings"]), "hotspot": r["hotspots"][0] if r["hotspots"] else None}


async def _product(org_id: str, pid: str) -> dict:
    return _404(await db.get_doc("products", org_id, pid))


async def _with_result(org_id: str, p: dict) -> dict:
    fac = await get_adapter().get_facility(org_id, p.get("facility_id") or "") if p.get("facility_id") else None
    return {**p, "facility": fac, "results": await _computed(org_id, p)}


# ---------------------------------------------------------------- session
@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"user": {k: v for k, v in user.__dict__.items() if k != "token"}, "org": await get_adapter().get_org(user.org_id)}


# ---------------------------------------------------------------- SustainRepo platform data
@router.get("/platform/facilities")
async def facilities(user: User = Depends(current_user)):
    return await get_adapter().list_facilities(user.org_id)


@router.get("/platform/suppliers")
async def suppliers(user: User = Depends(current_user)):
    return await get_adapter().list_suppliers(user.org_id)


# ---------------------------------------------------------------- reference data
@router.get("/reference/meta")
async def meta(user: User = Depends(current_user)):
    return {"categories": list(CATEGORIES), "units": UNITS, "countries": sorted(COUNTRIES), "gwp_set": GWP_SET, "statuses": list(STATUSES)}


@router.get("/factors")
async def list_factors(category: str = "", q: str = "", unit_kind: str = "", user: User = Depends(current_user)):
    rows = await all_factors(user.org_id)
    ql = q.lower()
    out = []
    for f in rows:
        if category and f.get("category") != category:
            continue
        if ql and ql not in f"{f.get('name', '')} {f.get('region', '')} {f.get('source', '')}".lower():
            continue
        if unit_kind == "mass" and f.get("unit") not in ("kg", "g", "t"):
            continue
        out.append(f)
    return out


def _validate_factor(body: dict) -> dict:
    name = str(body.get("name", "")).strip()
    if not name:
        raise HTTPException(422, "Factor name is required")
    if body.get("unit") not in UNITS:
        raise HTTPException(422, f"Unit must be one of {', '.join(UNITS)}")
    cat = body.get("category") or "custom"
    if cat not in CATEGORIES:
        raise HTTPException(422, f"Category must be one of {', '.join(CATEGORIES)}")
    out = {"name": name, "category": cat, "unit": body["unit"], "co2e": _num(body.get("co2e"), "kgCO₂e per unit", 0, False),
           "region": body.get("region") or "Global", "year": int(_num(body.get("year") or 2026, "year", 1990)),
           "source": body.get("source") or "Custom", "quality": body.get("quality") if body.get("quality") in ("official", "indicative", "custom", "primary") else "custom",
           "biogenic_co2": _num(body.get("biogenic_co2"), "biogenic CO₂") or 0.0, "biogenic_c": _num(body.get("biogenic_c"), "biogenic carbon") or 0.0,
           "luc": _num(body.get("luc"), "dLUC") or 0.0, "material_class": body.get("material_class") or None,
           "notes": body.get("notes", ""), "alt_units": {}}
    if out["category"] == "electricity":
        out["td_loss"] = (_num(body.get("td_loss_pct"), "T&D loss") or 0) / 100
    return out


@router.post("/factors")
async def create_factor(body: dict, user: User = Depends(require_role("admin", "editor"))):
    data = _validate_factor(body)
    return await db.insert_doc("factors", user.org_id, data, user.email)


@router.put("/factors/{fid}")
async def update_factor(fid: str, body: dict, user: User = Depends(require_role("admin", "editor"))):
    return _404(await db.update_doc("factors", user.org_id, fid, _validate_factor(body), user.email), "Custom factor")


@router.delete("/factors/{fid}")
async def delete_factor(fid: str, user: User = Depends(require_role("admin", "editor"))):
    used = [p["name"] for p in await db.list_docs("products", user.org_id)
            if any(l.get("ef_id") == fid for s in SECTIONS for l in p.get(s, []))]
    if used:
        raise HTTPException(409, f"Factor is used by: {', '.join(used[:5])}")
    if not await db.delete_doc("factors", user.org_id, fid, user.email):
        raise HTTPException(404, "Custom factor not found")
    return {"ok": True}


@router.post("/factors/import")
async def import_factors(file: UploadFile = File(...), user: User = Depends(require_role("admin", "editor"))):
    """CSV columns: name, category, unit, co2e, region, year, source[, biogenic_c, material_class]."""
    text = (await file.read()).decode("utf-8-sig")
    created, errors = 0, []
    for i, row in enumerate(csv.DictReader(io.StringIO(text)), start=2):
        try:
            await db.insert_doc("factors", user.org_id, _validate_factor({k.strip(): (v or "").strip() for k, v in row.items() if k}), user.email)
            created += 1
        except HTTPException as e:
            errors.append(f"Row {i}: {e.detail}")
    return {"created": created, "errors": errors}


# ---------------------------------------------------------------- methodology settings
@router.get("/settings")
async def read_settings(user: User = Depends(current_user)):
    return await get_settings(user.org_id)


@router.put("/settings")
async def write_settings(body: dict, user: User = Depends(require_role("admin"))):
    try:
        return await save_settings(user.org_id, body, user.email)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


# ---------------------------------------------------------------- products
@router.get("/products")
async def list_products(user: User = Depends(current_user)):
    lookup, st = await lookup_for(user.org_id), await get_settings(user.org_id)
    facs = {f["id"]: f for f in await get_adapter().list_facilities(user.org_id)}
    out = []
    for p in await db.list_docs("products", user.org_id):
        r = compute(p, lookup, st)
        out.append({**{k: p.get(k) for k in (*HEADER_FIELDS, "id", "updated_at", "created_at", "version_no")},
                    "facility_name": facs.get(p.get("facility_id") or "", {}).get("name"),
                    "counts": {s: len(p.get(s, [])) for s in SECTIONS}, "summary": _summary(r)})
    return out


@router.post("/products")
async def create_product(body: dict, user: User = Depends(require_role("admin", "editor"))):
    data = _validate_header({"declared_unit": "piece", "boundary": "cradle-to-gate", "reference_year": 2026, "status": "Draft", **body})
    if not data.get("name"):
        raise HTTPException(422, "Product name is required")
    if not data.get("manufacturing_location") and data.get("facility_id"):
        fac = await get_adapter().get_facility(user.org_id, data["facility_id"])
        if fac:
            data["manufacturing_location"] = f"{fac.get('city', '')}, {fac['country']}".strip(", ")
    for s in SECTIONS:
        data[s] = []
    data["version_no"] = 0
    p = await db.insert_doc("products", user.org_id, data, user.email)
    return await _with_result(user.org_id, p)


@router.get("/products/{pid}")
async def get_product(pid: str, user: User = Depends(current_user)):
    return await _with_result(user.org_id, await _product(user.org_id, pid))


@router.put("/products/{pid}")
async def update_product(pid: str, body: dict, user: User = Depends(require_role("admin", "editor"))):
    await _product(user.org_id, pid)
    p = await db.update_doc("products", user.org_id, pid, _validate_header(body), user.email)
    return await _with_result(user.org_id, p)


@router.delete("/products/{pid}")
async def delete_product(pid: str, user: User = Depends(require_role("admin"))):
    if not await db.delete_doc("products", user.org_id, pid, user.email):
        raise HTTPException(404, "Product not found")
    return {"ok": True}


@router.post("/products/{pid}/duplicate")
async def duplicate_product(pid: str, user: User = Depends(require_role("admin", "editor"))):
    p = await _product(user.org_id, pid)
    data = {k: v for k, v in p.items() if k not in ("id", "org_id", "created_at", "updated_at", "created_by")}
    data.update(name=f"{p['name']} (copy)", status="Draft", verifier="", version_no=0)
    for s in SECTIONS:
        data[s] = [{**l, "id": db.new_id()} for l in p.get(s, [])]
    return await _with_result(user.org_id, await db.insert_doc("products", user.org_id, data, user.email))


# ---------------------------------------------------------------- lines
@router.post("/products/{pid}/lines/{section}")
async def add_line(pid: str, section: str, body: dict, user: User = Depends(require_role("admin", "editor"))):
    if section not in SECTIONS:
        raise HTTPException(404, "Unknown section")
    p = await _product(user.org_id, pid)
    line = {**_validate_line(section, body), "id": db.new_id()}
    p = await db.update_doc("products", user.org_id, pid, {section: [*p.get(section, []), line]}, user.email)
    return await _with_result(user.org_id, p)


@router.put("/products/{pid}/lines/{section}/{lid}")
async def update_line(pid: str, section: str, lid: str, body: dict, user: User = Depends(require_role("admin", "editor"))):
    if section not in SECTIONS:
        raise HTTPException(404, "Unknown section")
    p = await _product(user.org_id, pid)
    rows = p.get(section, [])
    if not any(l["id"] == lid for l in rows):
        raise HTTPException(404, "Line not found")
    rows = [{**_validate_line(section, {**l, **body}), "id": lid} if l["id"] == lid else l for l in rows]
    if section == "eol":
        rows = [{**l, "auto": False} if l["id"] == lid else l for l in rows]
    p = await db.update_doc("products", user.org_id, pid, {section: rows}, user.email)
    return await _with_result(user.org_id, p)


@router.delete("/products/{pid}/lines/{section}/{lid}")
async def delete_line(pid: str, section: str, lid: str, user: User = Depends(require_role("admin", "editor"))):
    p = await _product(user.org_id, pid)
    rows = [l for l in p.get(section, []) if l["id"] != lid]
    if len(rows) == len(p.get(section, [])):
        raise HTTPException(404, "Line not found")
    p = await db.update_doc("products", user.org_id, pid, {section: rows}, user.email)
    return await _with_result(user.org_id, p)


@router.post("/products/{pid}/eol/auto")
async def auto_eol(pid: str, user: User = Depends(require_role("admin", "editor"))):
    """Replace auto-generated end-of-life lines with defaults from the BOM. Hand-edited lines are kept."""
    p = await _product(user.org_id, pid)
    st = await get_settings(user.org_id)
    keep = [l for l in p.get("eol", []) if not l.get("auto")]
    gen = [{"id": db.new_id(), **r} for r in default_eol_lines(p, await lookup_for(user.org_id), st["eol_mix"])]
    p = await db.update_doc("products", user.org_id, pid, {"eol": keep + gen}, user.email)
    return await _with_result(user.org_id, p)


BOM_COLUMNS = ["name", "type", "quantity", "unit_mass_kg", "origin", "factor_id", "waste_pct", "supplier_pcf_kgco2e_per_kg"]


@router.get("/bom-template.csv")
async def bom_template():
    rows = [BOM_COLUMNS, ["Aluminium frame", "component", "1", "0.95", "Angul, India", "mat-al-primary", "8", ""],
            ["Shipping carton", "packaging", "1", "0.45", "Pune, India", "mat-corrugated", "0", ""],
            ["LED driver", "component", "1", "0.12", "Shenzhen, China", "", "0", "25.0"]]
    buf = io.StringIO()
    csv.writer(buf).writerows(rows)
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="pcf_bom_template.csv"'})


@router.post("/products/{pid}/bom")
async def upload_bom(pid: str, file: UploadFile = File(...), user: User = Depends(require_role("admin", "editor"))):
    p = await _product(user.org_id, pid)
    lookup = await lookup_for(user.org_id)
    text = (await file.read()).decode("utf-8-sig")
    added, errors = [], []
    for i, row in enumerate(csv.DictReader(io.StringIO(text)), start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
        try:
            sup = row.get("supplier_pcf_kgco2e_per_kg")
            fid = row.get("factor_id")
            if fid and not lookup(fid):
                raise HTTPException(422, f"Unknown factor_id '{fid}'")
            line = _validate_line("components", {
                "name": row.get("name"), "type": row.get("type") or "component", "quantity": row.get("quantity") or 1,
                "unit_mass": row.get("unit_mass_kg"), "mass_unit": "kg", "origin": row.get("origin"), "waste_pct": row.get("waste_pct") or 0,
                "ef_source": "supplier" if sup else "library", "ef_id": fid or None, "factor_value": sup or None,
                "factor_ref": "Supplier PCF (BOM upload)" if sup else None, "transport_mode": "auto"})
            added.append({**line, "id": db.new_id()})
        except HTTPException as e:
            errors.append(f"Row {i}: {e.detail}")
    if added:
        p = await db.update_doc("products", user.org_id, pid, {"components": [*p.get("components", []), *added]}, user.email)
    return {"added": len(added), "errors": errors, "product": await _with_result(user.org_id, p)}


# ---------------------------------------------------------------- versions
@router.post("/products/{pid}/versions")
async def save_version(pid: str, body: dict, user: User = Depends(require_role("admin", "editor"))):
    p = await _product(user.org_id, pid)
    r = await _computed(user.org_id, p)
    no = int(p.get("version_no") or 0) + 1
    snap = {k: v for k, v in p.items() if k not in ("org_id",)}
    v = await db.insert_doc("versions", user.org_id, {"product_id": pid, "version_no": no, "label": body.get("label") or f"Version {no}",
                                                       "snapshot": snap, "summary": _summary(r), "status": p.get("status")}, user.email)
    await db.update_doc("products", user.org_id, pid, {"version_no": no}, user.email)
    return v


@router.get("/products/{pid}/versions")
async def list_versions(pid: str, user: User = Depends(current_user)):
    return [{k: v for k, v in d.items() if k != "snapshot"} for d in await db.list_docs("versions", user.org_id, {"product_id": pid}, sort="version_no")]


@router.post("/products/{pid}/versions/{vid}/restore")
async def restore_version(pid: str, vid: str, user: User = Depends(require_role("admin", "editor"))):
    v = _404(await db.get_doc("versions", user.org_id, vid), "Version")
    snap = {k: x for k, x in v["snapshot"].items() if k not in ("id", "created_at", "created_by", "updated_at", "version_no")}
    p = await db.update_doc("products", user.org_id, pid, snap, user.email)
    return await _with_result(user.org_id, _404(p))


@router.get("/products/{pid}/audit")
async def product_audit(pid: str, user: User = Depends(current_user)):
    cur = db.col("audit").find({"org_id": user.org_id, "entity_id": pid}).sort("at", -1).limit(50)
    return [{k: d.get(k) for k in ("user", "action", "at")} async for d in cur]


# ---------------------------------------------------------------- exports
@router.get("/products/{pid}/export.{fmt}")
async def export(pid: str, fmt: str, user: User = Depends(current_user)):
    p = await _product(user.org_id, pid)
    r = await _computed(user.org_id, p)
    st = await get_settings(user.org_id)
    fac = await get_adapter().get_facility(user.org_id, p.get("facility_id") or "") if p.get("facility_id") else None
    name = f"PCF_{_safe(p.get('sku') or p['name'])}_{p.get('reference_year', '')}"
    if fmt == "pdf":
        return Response(pdf.build(p, r, st, fac), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}.pdf"'})
    if fmt == "xlsx":
        return Response(xlsx.build(p, r, st), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})
    if fmt == "json":
        try:
            body = pact.build(p, r, st)
        except pact.PactError as e:
            raise HTTPException(422, str(e)) from e
        return Response(pact.dumps(body), media_type="application/json", headers={"Content-Disposition": f'attachment; filename="{name}_PACT.json"'})
    raise HTTPException(404, "Format must be pdf, xlsx or json")


# ---------------------------------------------------------------- portfolio dashboard
@router.get("/dashboard")
async def dashboard(user: User = Depends(current_user)):
    lookup, st = await lookup_for(user.org_id), await get_settings(user.org_id)
    rows, material_hot = [], {}
    stage_tot: dict[str, float] = {}
    for p in await db.list_docs("products", user.org_id):
        r = compute(p, lookup, st)
        rows.append({"id": p["id"], "name": p["name"], "sku": p.get("sku"), "status": p.get("status"), "boundary": r["boundary"],
                     "declared_unit": r["declared_unit"], "total": r["total"], "intensity_per_kg": r["intensity_per_kg"],
                     "dqr": (r["dqr"] or {}).get("overall"), "primary_data_share": r["primary_data_share"],
                     "stages": {s["key"]: s["co2e"] for s in r["stages"]}, "gate_total": r["gate_total"],
                     "gate_intensity_per_kg": (r["gate_total"] / r["unit_weight_kg"]) if r["unit_weight_kg"] else None})
        for s in r["stages"]:
            if s["key"] in ("materials", "packaging", "inbound_transport", "manufacturing"):
                stage_tot[s["key"]] = stage_tot.get(s["key"], 0) + s["co2e"] / (r["gate_total"] or 1)
        for l in r["lines"]:
            if l["section"] == "components" and l["ef"]:
                key = l["ef"].get("name") or l["name"]
                m = material_hot.setdefault(key, {"name": key, "co2e_share_sum": 0.0, "products": 0, "quality": l["ef"].get("quality")})
                m["co2e_share_sum"] += l["co2e"] / (r["gate_total"] or 1)
                m["products"] += 1
    n = len(rows) or 1
    return {
        "products": rows, "count": len(rows),
        "verified": sum(1 for r in rows if r["status"] == "Verified"),
        "avg_pds": sum(r["primary_data_share"] for r in rows) / n,
        "avg_dqr": (sum(r["dqr"] for r in rows if r["dqr"]) / max(1, sum(1 for r in rows if r["dqr"]))) if rows else None,
        "gate_mix": {k: v / n for k, v in stage_tot.items()},
        "material_hotspots": sorted(material_hot.values(), key=lambda m: -m["co2e_share_sum"])[:8],
    }


# ---------------------------------------------------------------- CBAM add-on integration
def _token_of(user: User) -> str:
    return user.token


@router.get("/integrations/cbam/status")
async def cbam_status(user: User = Depends(current_user)):
    return await cbam.status(_token_of(user))


@router.get("/integrations/cbam/dv")
async def cbam_dv(cn: str, country: str = "", user: User = Depends(current_user)):
    try:
        return await cbam.resolve_dv(_token_of(user), cn, country or None)
    except cbam.CbamUnavailable as e:
        raise HTTPException(503, str(e)) from e


@router.get("/integrations/cbam/installations")
async def cbam_installations(user: User = Depends(current_user)):
    try:
        return await cbam.list_installations(_token_of(user))
    except cbam.CbamUnavailable as e:
        raise HTTPException(503, str(e)) from e


@router.get("/reference/grid")
async def grid(country: str, user: User = Depends(current_user)):
    lookup = await lookup_for(user.org_id)
    return lookup(grid_id(country)) or lookup(grid_id("Global"))


# ---------------------------------------------------------------- AI features (Claude, with rule-based fallback)
from ..ai import client as ai_client  # noqa: E402
from ..ai import features as ai  # noqa: E402

MAX_PDF_BYTES = 15 * 1024 * 1024


@router.get("/ai/status")
async def ai_status(user: User = Depends(current_user)):
    return {"enabled": ai_client.enabled()}


@router.post("/ai/suggest-factor")
async def ai_suggest_factor(body: dict, user: User = Depends(current_user)):
    if not str(body.get("name", "")).strip():
        raise HTTPException(422, "Enter a component name first")
    cands = [f for f in await all_factors(user.org_id)
             if f.get("unit") in ("kg", "g", "t") and f.get("category") in ("material", "custom")]
    return await ai.suggest_factors(body, cands)


@router.post("/products/{pid}/ai/insights")
async def ai_insights(pid: str, user: User = Depends(current_user)):
    p = await _product(user.org_id, pid)
    lookup, st = await lookup_for(user.org_id), await get_settings(user.org_id)
    return await ai.insights(p, compute(p, lookup, st), lookup, st)


@router.post("/products/{pid}/levers/{lever_id}/apply")
async def apply_lever(pid: str, lever_id: str, user: User = Depends(require_role("admin", "editor"))):
    """Apply a reduction lever. The lever is re-derived server-side from its id – the client never sends field values."""
    p = await _product(user.org_id, pid)
    lookup, st = await lookup_for(user.org_id), await get_settings(user.org_id)
    lv = next((x for x in ai.levers_with_savings(p, compute(p, lookup, st), lookup, st) if x["id"] == lever_id), None)
    if not lv:
        raise HTTPException(404, "This option no longer applies – refresh the insights")
    rows = [{**l, **lv["change"]} if l["id"] == lv["line_id"] else l for l in p.get(lv["section"], [])]
    p = await db.update_doc("products", user.org_id, pid, {lv["section"]: rows}, user.email)
    return await _with_result(user.org_id, p)


@router.post("/ai/extract-pcf")
async def ai_extract_pcf(file: UploadFile = File(...), reference_year: int = 2026, user: User = Depends(current_user)):
    data = await file.read()
    if not data.startswith(b"%PDF"):
        raise HTTPException(422, "Upload a PDF document")
    if len(data) > MAX_PDF_BYTES:
        raise HTTPException(422, "PDF is larger than 15 MB")
    try:
        return await ai.extract_pcf(data, reference_year)
    except ai_client.AIUnavailable as e:
        raise HTTPException(503, str(e)) from e
