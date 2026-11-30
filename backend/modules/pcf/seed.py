"""Demo data for the test version: three products that exercise every data path.

- LED panel light: cradle-to-grave, site energy allocated per unit, supplier PCFs, CBAM default values,
  use phase and auto end-of-life.
- Hot-rolled steel bracket: cradle-to-gate, CBAM default value for the steel input, site energy allocated per unit.
- Aluminium extrusion profile: per-kg declared unit, library factors, per-unit energy.
Supplier PCF values marked "demo" are illustrative, not real supplier data.
"""
from .core import db
from .engine.calc import default_eol_lines
from .api.factors import lookup_for

ORG = "org1"
USER = "seed@sustainrepo"

CBAM_DV_REF = "Impl. Reg. (EU) 2025/2621 corr. 2026/1740"


def _c(name, mass, origin, src="library", ef_id=None, value=None, ref=None, qty=1, waste=0, typ="component", **kw):
    row = {"id": db.new_id(), "name": name, "type": typ, "quantity": qty, "unit_mass": mass, "mass_unit": "kg", "origin": origin,
           "waste_pct": waste, "ef_source": src, "ef_id": ef_id, "transport_mode": "auto"}
    if value is not None:
        row.update(factor_value=value, factor_ref=ref)
    row.update(kw)
    return row


def _m(kind, name, amount, unit, basis="per_unit", alloc=None, **kw):
    return {"id": db.new_id(), "kind": kind, "name": name, "amount": amount, "unit": unit, "basis": basis,
            "allocation_pct": alloc, **kw}


def products() -> list[dict]:
    led = {
        "name": "LED Panel Light 36W (600×600)", "sku": "LP-36-6060", "category": "Lighting", "facility_id": "fac-c",
        "manufacturing_location": "Pune, Maharashtra, India", "reference_year": 2026, "declared_unit": "piece",
        "unit_weight_kg": 2.72, "boundary": "cradle-to-grave", "production_volume": 120000, "lifetime_years": 8,
        "use_location": "India", "status": "In review", "description": "Recessed LED troffer panel, 3,600 lm, 50,000 h rated life.",
        "pcr": "", "allocation_method": "Physical (production share of site energy)",
        "components": [
            _c("Aluminium frame (6063 extrusion)", 0.95, "Angul, Odisha, India", "cbam_dv", value=3.444, ref="CBAM default value – CN 7604 29 90 (India)",
               waste=8, factor_year=2026, material_class="metal",
               factor_meta={"cn": "76042990", "country": "India", "sector": "Aluminium", "indirect_missing": True, "ref": CBAM_DV_REF}),
            _c("Back plate – galvanised steel sheet", 0.85, "Jamshedpur, Jharkhand, India", ef_id="mat-steel-bof", waste=5),
            _c("Diffuser – PMMA (opal)", 0.42, "Vapi, Gujarat, India", "supplier", value=3.1, ref="Kaveri Acrylics PCF 2025 (demo value)",
               supplier_id="sup-10", factor_year=2025, material_class="plastic"),
            _c("Light guide plate – PMMA", 0.25, "Vapi, Gujarat, India", ef_id="mat-pmma"),
            _c("LED strips (SMD 2835) on Al-PCB", 0.08, "Shenzhen, China", "supplier", value=38.0, ref="Shenzhen Lumen PCF (demo value)",
               supplier_id="sup-9", factor_year=2025, material_class="other"),
            _c("LED driver 36W", 0.12, "Shenzhen, China", "supplier", value=25.0, ref="Shenzhen Lumen PCF (demo value)",
               supplier_id="sup-9", factor_year=2025, material_class="other"),
            _c("Wiring – copper", 0.03, "China", ef_id="mat-copper"),
            _c("Screws – steel", 0.02, "China", "cbam_dv", value=6.375, ref="CBAM default value – CN 7318 15 (China)", qty=1,
               factor_year=2026, material_class="metal",
               factor_meta={"cn": "731815", "country": "China", "sector": "Iron and steel", "indirect_missing": True, "ref": CBAM_DV_REF}),
            _c("Shipping carton", 0.45, "Pune, Maharashtra, India", ef_id="mat-corrugated", typ="packaging"),
            _c("EPS corner inserts", 0.06, "Pune, Maharashtra, India", ef_id="mat-ps", typ="packaging"),
        ],
        "manufacturing": [
            _m("electricity", "Grid electricity – assembly & ageing test", 410, "MWh", "per_period", 60, country="India"),
            _m("fuel", "Diesel – DG set backup", 6200, "L", "per_period", 60, ef_id="fuel-diesel"),
            _m("fuel", "LPG – soldering & curing ovens", 18, "t", "per_period", 60, ef_id="fuel-lpg"),
            _m("waste", "Assembly scrap to landfill", 0.02, "kg", ef_id="eol-landfill-mixed"),
        ],
        "distribution": [{"id": db.new_id(), "name": "Pune plant → Delhi DC (truck)", "mode": "road", "distance_km": 1450}],
        "use": [{"id": db.new_id(), "kind": "electricity", "name": "Electricity – 36 W × 10 h/day", "amount": 131.4, "unit": "kWh",
                 "basis": "per_year", "lifetime_years": 8, "country": "India"}],
    }
    bracket = {
        "name": "Hot-rolled steel bracket HRB-40", "sku": "HRB-40", "category": "Steel products", "facility_id": "fac-a",
        "manufacturing_location": "Jamshedpur, Jharkhand, India", "reference_year": 2026, "declared_unit": "piece",
        "unit_weight_kg": 4.05, "boundary": "cradle-to-gate", "production_volume": 500000, "status": "Verified",
        "verifier": "", "description": "Structural mounting bracket cut and formed from hot-rolled coil, zinc-coated.",
        "allocation_method": "Physical (mass share of rolling-mill output)",
        "components": [
            _c("Hot-rolled coil (non-alloy)", 4.0, "Jamshedpur, Jharkhand, India", "cbam_dv", value=4.28,
               ref="CBAM default value – CN 7208 (India)", waste=6, factor_year=2026, material_class="metal",
               factor_meta={"cn": "72085120", "country": "India", "sector": "Iron and steel", "indirect_missing": True, "ref": CBAM_DV_REF}),
            _c("Zinc coating", 0.05, "Udaipur, Rajasthan, India", ef_id="mat-zinc"),
            _c("Wooden pallet (share)", 0.08, "Jamshedpur, Jharkhand, India", ef_id="mat-wood-pallet", typ="packaging"),
            _c("LDPE strapping (share)", 0.01, "Jamshedpur, Jharkhand, India", ef_id="mat-ldpe", typ="packaging"),
        ],
        "manufacturing": [
            _m("fuel", "Natural gas – reheating furnace", 4_270_000, "m3", "per_period", 15, ef_id="fuel-ng"),
            _m("electricity", "Grid electricity – rolling & forming", 9000, "MWh", "per_period", 15, country="India"),
        ],
        "distribution": [], "use": [], "eol": [],
    }
    profile = {
        "name": "Aluminium extrusion profile 6063-T5", "sku": "AL-6063-T5", "category": "Aluminium products", "facility_id": "fac-b",
        "manufacturing_location": "Angul, Odisha, India", "reference_year": 2026, "declared_unit": "kg", "unit_weight_kg": 1,
        "boundary": "cradle-to-gate", "production_volume": 0, "status": "Draft",
        "description": "Architectural extrusion, mill finish. Declared unit: 1 kg of profile.",
        "components": [
            _c("Primary aluminium billet", 0.75, "Angul, Odisha, India", ef_id="mat-al-primary", waste=12),
            _c("Recycled aluminium billet", 0.25, "Pune, Maharashtra, India", ef_id="mat-al-recycled", waste=12),
        ],
        "manufacturing": [
            _m("electricity", "Electricity – extrusion press", 0.9, "kWh", country="India"),
            _m("fuel", "Natural gas – billet heating", 1.6, "kWh", ef_id="fuel-ng"),
            _m("water", "Process water", 4, "L", ef_id="water-supply"),
        ],
        "distribution": [], "use": [], "eol": [],
    }
    return [led, bracket, profile]


async def ensure_seeded(org_id: str) -> None:
    """Load the demo products once per organisation (marker survives deleting all demo rows)."""
    from .core.config import settings

    if not settings.seed_demo or await db.col("org_meta").find_one({"org_id": org_id, "seeded": True}):
        return
    await seed(org_id)
    await db.col("org_meta").insert_one({"org_id": org_id, "seeded": True, "at": db.now()})


async def seed(org_id: str):
    ORG = org_id
    if await db.col("products").count_documents({"org_id": ORG}):
        return
    lookup = await lookup_for(ORG)
    for p in products():
        for sec in ("components", "manufacturing", "distribution", "use"):
            p.setdefault(sec, [])
        if p["boundary"] == "cradle-to-grave":
            p["eol"] = [{"id": db.new_id(), **r} for r in default_eol_lines(p, lookup)]
        p.setdefault("eol", [])
        await db.insert_doc("products", ORG, p, USER)
