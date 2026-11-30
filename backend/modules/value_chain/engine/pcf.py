"""Supplier product carbon footprint, cradle to gate, per declared unit of the item.

  total = materials + energy at the site + inbound transport + packaging + production waste
  materials : mass x (1 + scrap %) x factor
  energy    : quantity per piece x factor. A period value (a monthly bill) becomes per piece with
              quantity x share % / pieces made in the period
  transport : tonne-km = mass(t) x km, x factor of the mode (inbound to the supplier site; outbound is not included)
  Electricity is location-based (grid of the site country). A green contract gives a market-based figure which
  counts only after the customer approves the evidence (`market_approved`).
  Inputs with no matching factor are left out of the total and listed in `unmapped` (the result is then incomplete).
"""
from .match import pick_factor, pick_grid
from .schemas import Inputs
from .units import UnitError, to_kg, to_kwh

STAGES = ["materials", "energy", "transport", "packaging", "waste"]
DEFAULT_STEP = "Production"
KG_PER_KG_LOW, KG_PER_KG_HIGH = 0.2, 60.0     # plausibility range for kg CO2e per kg of product


def _fac(f: dict | None, rule: str) -> dict | None:
    return None if not f else {"id": f["id"], "name": f["name"], "co2e": f["co2e"], "unit": f["unit"], "source": f.get("source", ""),
                               "year": f.get("year"), "version": f.get("version", 1), "rule": rule}


def compute_pcf(inputs: Inputs, factors: list[dict], market_approved: bool = False, overrides: dict[str, str] | None = None) -> dict:
    """overrides: input line id -> factor id chosen by the customer during review. Applies when the factor is active and of the same category."""
    overrides = overrides or {}
    by_id = {f["id"]: f for f in factors if f.get("active", True)}

    def pick(line_id: str, category: str, key: str, country: str = "", sector: str = ""):
        o = by_id.get(overrides.get(line_id, ""))
        if o and o["category"] == category:
            return o, "customer override"
        return pick_factor(factors, category, key, country, sector)

    lines: list[dict] = []
    warnings: list[dict] = []
    unmapped: list[dict] = []
    stages = {s: 0.0 for s in STAGES}
    steps = {s.id: s.name for s in inputs.steps}
    steps_kg: dict[str, float] = {}
    measured_kg = 0.0
    biogenic = 0.0
    country, sector = inputs.about.site_country, inputs.about.sector
    elec_location = elec_market = 0.0
    has_market = inputs.electricity_contract.green and inputs.electricity_contract.factor_kg_per_kwh is not None
    material_mass = sum(m.mass_kg for m in inputs.materials)

    def add(section: str, line_id: str, label: str, step_id: str, base_qty: float, base_unit: str, factor: dict | None, rule: str,
            kg: float, measured: bool, extra: dict | None = None):
        nonlocal measured_kg
        stages[section] += kg
        sname = steps.get(step_id) or DEFAULT_STEP
        steps_kg[sname] = steps_kg.get(sname, 0.0) + kg
        if measured:
            measured_kg += kg
        lines.append({"section": section, "id": line_id, "label": label, "step": sname, "qty": base_qty, "unit": base_unit,
                      "factor": _fac(factor, rule), "kg": kg, "measured": measured, **(extra or {})})

    def miss(section: str, line_id: str, label: str, why: str):
        unmapped.append({"section": section, "id": line_id, "label": label, "reason": why})

    # ---- materials
    for m in inputs.materials:
        f, rule = pick(m.id, "material", m.material_key, country)
        label = m.name or m.material_key
        if not f:
            miss("materials", m.id, label, "No emission factor for this material. Your customer is told.")
            continue
        qty = m.mass_kg * (1 + m.scrap_pct / 100)
        label = m.name if (m.name and m.name != m.material_key) else f["name"]
        add("materials", m.id, label, m.step_id, qty, "kg", f, rule, qty * f["co2e"], m.measured)

    # ---- energy
    for e in inputs.energy:
        per_piece = e.qty
        if e.basis == "period":
            if not e.pieces_in_period:
                miss("energy", e.id, e.fuel_key or e.kind, "Say how many pieces were made in that period.")
                continue
            per_piece = e.qty * (e.share_pct / 100) / e.pieces_in_period
        try:
            if e.kind == "electricity":
                kwh = to_kwh(per_piece, e.unit)
                g, rule = pick_grid(factors, country)
                if not g:
                    miss("energy", e.id, "Electricity", "No grid factor loaded.")
                    continue
                loc = kwh * g["co2e"]
                elec_location += loc
                mkt = kwh * inputs.electricity_contract.factor_kg_per_kwh if has_market else None
                if mkt is not None:
                    elec_market += mkt
                use_market = has_market and market_approved
                add("energy", e.id, "Electricity", e.step_id, kwh, "kWh", g, rule, mkt if use_market else loc, e.measured,
                    {"location_kg": loc, "market_kg": mkt, "per_piece_input": per_piece})
            elif e.kind == "fuel":
                f, rule = pick(e.id, "fuel", e.fuel_key, country, sector)
                if not f:
                    miss("energy", e.id, e.fuel_key, "No emission factor for this fuel.")
                    continue
                kg_fuel = to_kg(per_piece, e.unit, f.get("density_kg_per_l"))
                biogenic += kg_fuel * (f.get("biogenic_co2") or 0.0)
                add("energy", e.id, f["name"], e.step_id, kg_fuel, "kg", f, rule, kg_fuel * f["co2e"], e.measured)
            else:                                                        # refrigerant leakage
                f, rule = pick(e.id, "refrigerant", e.fuel_key)
                if not f:
                    miss("energy", e.id, e.fuel_key, "No emission factor for this gas.")
                    continue
                kg_gas = to_kg(per_piece, e.unit)
                add("energy", e.id, f"{f['name']} leakage", e.step_id, kg_gas, "kg", f, rule, kg_gas * f["co2e"], e.measured)
        except UnitError as ex:
            miss("energy", e.id, e.fuel_key or e.kind, str(ex))

    # ---- transport (inbound, to the supplier site)
    for t in inputs.transport:
        f, rule = pick(t.id, "transport", t.mode)
        if not f:
            miss("transport", t.id, t.mode, "No emission factor for this transport mode.")
            continue
        mass = t.mass_kg if t.mass_kg is not None else material_mass
        tkm = mass / 1000 * t.distance_km
        add("transport", t.id, f"{f['name']} {t.distance_km:g} km", "", tkm, "tkm", f, rule, tkm * f["co2e"], t.measured)

    # ---- packaging and waste
    for p in inputs.packaging:
        f, rule = pick(p.id, "packaging", p.packaging_key)
        if not f:
            miss("packaging", p.id, p.packaging_key, "No emission factor for this packaging.")
            continue
        add("packaging", p.id, f["name"], "", p.mass_kg, "kg", f, rule, p.mass_kg * f["co2e"], False)
    for w in inputs.waste:
        f, rule = pick(w.id, "waste", w.waste_key)
        if not f:
            miss("waste", w.id, w.waste_key, "No emission factor for this waste route.")
            continue
        add("waste", w.id, f["name"], "", w.mass_kg, "kg", f, rule, w.mass_kg * f["co2e"], False)

    total = sum(stages.values())
    unit_mass = inputs.about.unit_mass_kg
    n_energy = sum(1 for e in inputs.energy if e.kind == "electricity")

    # ---- plausibility checks (rules; the customer sees them too)
    def warn(level: str, text: str, section: str = ""):
        warnings.append({"level": level, "text": text, "section": section})

    if not inputs.materials:
        warn("error", "No materials entered. Add what the piece is made of.", "materials")
    if not unit_mass:
        warn("error", "Enter the weight of one piece.", "about")
    if inputs.materials and unit_mass and abs(material_mass - unit_mass) / unit_mass > 0.15:
        warn("warn", f"The materials add up to {material_mass:.3g} kg but the piece weighs {unit_mass:.3g} kg. Check both numbers.", "materials")
    if inputs.materials and not n_energy and not any(e.kind == "fuel" for e in inputs.energy):
        warn("warn", "No energy entered. Making a piece always needs some electricity or fuel.", "energy")
    if not inputs.about.site_country:
        warn("warn", "No country for your site. The world-average electricity factor will be used.", "about")
    for e in inputs.energy:
        if e.basis == "period" and e.share_pct < 100 and not e.period_label:
            warn("info", "Tell the period (for example 'Mar 2026') for a bill so your customer can check it.", "energy")
            break
    if unit_mass and total > 0:
        per_kg = total / unit_mass
        if per_kg > KG_PER_KG_HIGH:
            warn("warn", f"{per_kg:.1f} kg CO₂e per kg of product is very high. Check units and weights.", "result")
        elif per_kg < KG_PER_KG_LOW:
            warn("warn", f"{per_kg:.2f} kg CO₂e per kg of product is very low. Is something missing?", "result")
    if inputs.electricity_contract.green and not inputs.electricity_contract.evidence_file_id:
        warn("warn", "A green electricity contract needs a document as proof. Without it your customer cannot count it.", "energy")
    if unmapped:
        warn("error", f"{len(unmapped)} input(s) cannot be calculated yet. They are left out of the total.", "result")
    if any(mm.mass_kg == 0 for mm in inputs.materials):
        warn("warn", "A material has a weight of 0 kg.", "materials")

    blocking = [w for w in warnings if w["level"] == "error"]
    return {
        "total": total, "per_kg": (total / unit_mass) if unit_mass else None, "stages": stages, "steps": steps_kg,
        "lines": lines, "unmapped": unmapped, "warnings": warnings, "biogenic_kg": biogenic,
        "measured_share": (measured_kg / total) if total else 0.0,
        "electricity": {"location_kg": elec_location, "market_kg": elec_market if has_market else None,
                        "market_applied": bool(has_market and market_approved)},
        "complete": not blocking and total > 0, "unit_mass_kg": unit_mass, "boundary": "cradle-to-gate",
    }
