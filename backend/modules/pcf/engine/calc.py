"""PCF calculation engine (ISO 14067:2018). Pure functions: no database, no I/O.

Results are per declared unit (one piece, or 1 kg). GWP100 IPCC AR6. Fossil + dLUC emissions make up the PCF;
biogenic removals (carbon stored in bio-based materials) and biogenic CO2 emissions are reported separately
(ISO 14067 6.4.9.4, 7.2), as are aircraft emissions (7.2 e). Recycling follows the cut-off (recycled content)
approach: no credit for material sent to recycling, only its collection and sorting.

Life-cycle stages:
  materials        raw materials and purchased components (incl. production scrap, `waste_pct`)
  packaging        product packaging
  inbound_transport  transport of materials and components to the manufacturing site
  manufacturing    energy, fuels, process emissions, refrigerants, water and waste at the site
  distribution     transport to the customer                          (cradle-to-grave only)
  use              energy and consumables over the product lifetime    (cradle-to-grave only)
  eol              end-of-life treatment                                (cradle-to-grave only)
"""
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Callable

from ..reference.ef_library import DEFAULT_EOL_MIX, grid_id
from ..reference.geo import auto_legs, norm_country
from .units import UnitError, mass_kg, to_base

STAGES = [
    ("materials", "Materials & components"), ("packaging", "Packaging"), ("inbound_transport", "Inbound transport"),
    ("manufacturing", "Manufacturing"), ("distribution", "Distribution"), ("use", "Use phase"), ("eol", "End of life"),
]
GATE_STAGES = {"materials", "packaging", "inbound_transport", "manufacturing"}
MODE_EF = {"road": "tr-road-artic", "rail": "tr-rail", "sea": "tr-sea-container", "inland": "tr-inland", "air": "tr-air-long"}
TREATMENT_EF = {"recycling": "eol-recycling", "landfill": "eol-landfill-inert"}
CO2_PER_C = 44 / 12
EUROPE = {"Germany", "France", "Italy", "Spain", "Poland", "Netherlands", "Belgium", "Austria", "Czechia", "Sweden", "Finland",
          "Denmark", "Portugal", "Romania", "Hungary", "Ireland", "Switzerland", "Norway", "United Kingdom", "Türkiye", "Ukraine"}

Lookup = Callable[[str], dict | None]


@dataclass
class Line:
    section: str
    id: str
    name: str
    stage_parts: dict = field(default_factory=lambda: defaultdict(float))  # stage -> kg CO2e
    parts: list = field(default_factory=list)  # [{label, co2e}] breakdown for the drawer
    trace: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    biogenic_removal: float = 0.0
    biogenic_emission: float = 0.0
    aircraft: float = 0.0
    luc: float = 0.0
    primary: bool = False
    dq: dict = field(default_factory=dict)
    ef: dict | None = None
    excluded: bool = False
    extra: dict = field(default_factory=dict)

    @property
    def co2e(self) -> float:
        return sum(self.stage_parts.values())

    def add(self, stage: str, label: str, value: float):
        self.stage_parts[stage] += value
        self.parts.append({"label": label, "stage": stage, "co2e": value})

    def step(self, label: str, formula: str, value: float, unit: str):
        self.trace.append({"label": label, "formula": formula, "value": value, "unit": unit})


# ------------------------------------------------------------------ data quality (PACT DQR scale 1 = best, 3 = worst)
def _dq(source: str, ef: dict | None, country: str | None, ref_year: int, primary: bool, year: int | None = None) -> dict:
    if primary:
        te = 1
    elif source == "cbam_dv":
        te = 2
    elif ef and ef.get("quality") in ("official", "calculated"):
        te = 2
    else:
        te = 3
    region = (ef or {}).get("region") or ""
    if primary or (country and region == country):
        ge = 1
    elif country and region in ("Europe", "EU-27") and country in EUROPE:
        ge = 2
    elif region and region != "Global" and country and region != country:
        ge = 3
    else:
        ge = 2 if (ef or {}).get("quality") == "calculated" else 3
    y = year or (ef or {}).get("year")
    if primary and not y:
        ti = 1
    elif not y:
        ti = 3
    else:
        gap = abs(int(ref_year) - int(y))
        ti = 1 if gap <= 2 else 2 if gap <= 6 else 3
        if (ef or {}).get("quality") == "calculated":
            ti = min(ti, 2)  # physical constants (IPCC defaults, stoichiometry, GWPs) do not age like statistics
    return {"te": te, "ge": ge, "ti": ti, "score": round((te + ge + ti) / 3, 2)}


def dqr_rating(score: float | None) -> str:
    if score is None:
        return "No data"
    return "Very good" if score <= 1.5 else "Good" if score <= 2.0 else "Fair" if score <= 2.5 else "Poor"


def _ef_card(ef: dict | None, **over) -> dict | None:
    if ef is None and not over:
        return None
    base = {k: (ef or {}).get(k) for k in ("id", "name", "category", "unit", "co2e", "region", "year", "source", "quality")}
    return {**base, **over}


# ------------------------------------------------------------------ factor resolution for materials
def _material_factor(c: dict, lookup: Lookup) -> tuple[float | None, dict | None, str, bool, str | None]:
    """Returns (kgCO2e per kg, ef card, source, primary?, warning)."""
    src = c.get("ef_source") or "library"
    if src == "library":
        ef = lookup(c.get("ef_id") or "")
        if not ef:
            return None, None, src, False, "No emission factor selected"
        if ef["unit"] not in ("kg", "t", "g"):
            return None, _ef_card(ef), src, False, f"Factor '{ef['name']}' is per {ef['unit']}, not per kg"
        return to_base(1.0, "kg", ef) * ef["co2e"], _ef_card(ef), src, False, None
    v = c.get("factor_value")
    if v is None:
        return None, None, src, False, "Factor value missing"
    meta = c.get("factor_meta") or {}
    label = {"supplier": "Supplier-specific PCF", "cbam_dv": "CBAM default value", "cbam_installation": "CBAM installation SEE",
             "custom": "Custom factor"}.get(src, src)
    card = {"id": None, "name": c.get("factor_ref") or label, "category": "material", "unit": "kg", "co2e": float(v),
            "region": meta.get("country") or norm_country(c.get("origin")) or "", "year": c.get("factor_year"),
            "source": label + (f" – {meta['ref']}" if meta.get("ref") else ""),
            "quality": "primary" if src in ("supplier", "cbam_installation") else "official" if src == "cbam_dv" else "custom"}
    warn = None
    if src == "cbam_dv" and meta.get("indirect_missing"):
        warn = ("CBAM default value covers direct emissions only for this sector – add upstream electricity "
                "(indirect) separately or use a supplier PCF")
    return float(v), card, src, src in ("supplier", "cbam_installation"), warn


def _material_class(c: dict, lookup: Lookup) -> str:
    if c.get("material_class"):
        return c["material_class"]
    ef = lookup(c.get("ef_id") or "") if (c.get("ef_source") or "library") == "library" else None
    if ef and ef.get("material_class"):
        return ef["material_class"]
    sector = (c.get("factor_meta") or {}).get("sector", "")
    return "metal" if sector in ("Iron and steel", "Aluminium") else "mineral" if sector == "Cement" else "other"


def _biogenic_c(c: dict, lookup: Lookup) -> float:
    if c.get("biogenic_c") is not None:
        return float(c["biogenic_c"])
    ef = lookup(c.get("ef_id") or "") if (c.get("ef_source") or "library") == "library" else None
    return float((ef or {}).get("biogenic_c") or 0)


# ------------------------------------------------------------------ sections
def _component(c: dict, p: dict, lookup: Lookup, ref_year: int) -> Line:
    ln = Line("components", c["id"], c.get("name") or "Component")
    is_pack = c.get("type") == "packaging"
    stage = "packaging" if is_pack else "materials"
    try:
        unit_kg = mass_kg(float(c.get("unit_mass") or 0), c.get("mass_unit") or "kg")
    except UnitError as e:
        ln.warnings.append(str(e)); unit_kg = 0.0
    qty = float(c.get("quantity") or 1)
    net = unit_kg * qty
    waste = max(0.0, float(c.get("waste_pct") or 0)) / 100
    gross = net * (1 + waste)
    ln.extra.update(net_mass_kg=net, gross_mass_kg=gross, material_class=_material_class(c, lookup), is_packaging=is_pack)
    ln.step("Net mass", f"{qty:g} × {unit_kg:g} kg", net, "kg")
    if waste:
        ln.step("Gross mass incl. production scrap", f"{net:g} kg × (1 + {waste * 100:g}%)", gross, "kg")
    factor, card, src, primary, warn = _material_factor(c, lookup)
    if warn:
        ln.warnings.append(warn)
    ln.ef, ln.primary = card, primary
    country = norm_country(c.get("origin"))
    if factor is not None:
        prod = gross * factor
        ef_lib = lookup(c.get("ef_id") or "") if src == "library" else None
        ln.luc = gross * float((ef_lib or {}).get("luc") or 0)
        ln.add(stage, "Production", prod)
        ln.step("Production", f"{gross:.4g} kg × {factor:.4g} kgCO₂e/kg", prod, "kgCO₂e")
    if waste and gross > net:
        ef_w = lookup("eol-recycling")
        w = (gross - net) * ef_w["co2e"]
        ln.add(stage, "Production scrap treatment", w)
        ln.step("Scrap to recycling", f"{gross - net:.4g} kg × {ef_w['co2e']} kgCO₂e/kg", w, "kgCO₂e")
    # inbound transport
    mode = c.get("transport_mode") or "auto"
    legs: list[dict] = []
    if mode == "auto":
        legs, tw = auto_legs(c.get("origin"), p.get("manufacturing_location"))
        if tw:
            ln.warnings.append(tw)
        ln.extra["transport_estimated"] = True
    elif mode == "manual":
        legs = c.get("transport_legs") or []
    for leg in legs:
        ef_t = lookup(leg.get("ef_id") or MODE_EF.get(leg.get("mode", "road"), "tr-road-artic"))
        if not ef_t:
            ln.warnings.append(f"Unknown transport mode {leg.get('mode')}"); continue
        tkm = gross / 1000 * float(leg.get("distance_km") or 0)
        e = tkm * ef_t["co2e"]
        ln.add("inbound_transport", f"Transport – {leg.get('mode', 'road')} {float(leg.get('distance_km') or 0):,.0f} km", e)
        ln.step(f"Transport ({leg.get('mode')})", f"{gross / 1000:.5g} t × {float(leg.get('distance_km') or 0):,.0f} km × {ef_t['co2e']} kgCO₂e/tkm", e, "kgCO₂e")
        if ef_t.get("mode") == "air":
            ln.aircraft += e
    ln.extra["transport_legs"] = legs
    bc = _biogenic_c(c, lookup)
    if bc:
        ln.biogenic_removal = net * bc * CO2_PER_C
        ln.step("Biogenic carbon stored (reported separately)", f"{net:.4g} kg × {bc} kgC/kg × 44/12", ln.biogenic_removal, "kgCO₂")
    ln.dq = _dq(src, card, country or (card or {}).get("region"), ref_year, primary, c.get("factor_year"))
    ln.extra["origin_country"] = country
    return ln


def _per_unit_amount(m: dict, p: dict, ln: Line) -> float:
    amt = float(m.get("amount") or 0)
    if (m.get("basis") or "per_unit") == "per_period":
        vol = float(p.get("production_volume") or 0)
        alloc = float(m.get("allocation_pct") if m.get("allocation_pct") is not None else 100) / 100
        if vol <= 0:
            ln.warnings.append("Production volume is 0 – cannot allocate site totals to one unit")
            return 0.0
        per = amt * alloc / vol
        ln.step("Allocated to one unit", f"{amt:,.6g} {m.get('unit')} × {alloc * 100:g}% ÷ {vol:,.0f} units", per, m.get("unit") or "")
        return per
    return amt


def _energy_like(m: dict, p: dict, lookup: Lookup, ref_year: int, section: str, stage: str, default_country: str | None) -> Line:
    ln = Line(section, m["id"], m.get("name") or m.get("kind", "Item").title())
    kind = m.get("kind") or "other"
    amount = _per_unit_amount(m, p, ln) if section == "manufacturing" else float(m.get("amount") or 0)
    if section == "use" and (m.get("basis") == "per_year"):
        years = float(m.get("lifetime_years") or p.get("lifetime_years") or 1)
        ln.step("Over product lifetime", f"{amount:g} {m.get('unit')}/yr × {years:g} yr", amount * years, m.get("unit") or "")
        amount *= years
    unit = m.get("unit") or "kWh"
    src = m.get("ef_source") or "library"
    primary = section == "manufacturing" and not m.get("estimated")
    country = norm_country(m.get("country")) or default_country
    if kind == "electricity" and src != "custom":
        ef = lookup(m.get("ef_id") or grid_id(country or "Global"))
        if not ef:
            ln.warnings.append(f"No grid factor for {country or 'unknown country'} – global average used")
            ef = lookup(grid_id("Global"))
        kwh = to_base(amount, unit, ef)
        contract = m.get("contract_ef")
        gen_ef = float(contract) if contract not in (None, "") else ef["co2e"]
        td = float(m["td_loss_pct"]) / 100 if m.get("td_loss_pct") not in (None, "") else float(ef.get("td_loss") or 0)
        gen = kwh * gen_ef
        tdl = gen * td / (1 - td) if td < 1 else 0
        ln.add(stage, "Generation" + (" (contractual instrument)" if contract not in (None, "") else ""), gen)
        ln.step("Generation", f"{kwh:,.6g} kWh × {gen_ef:.5g} kgCO₂e/kWh", gen, "kgCO₂e")
        if tdl:
            ln.add(stage, "Transmission & distribution losses", tdl)
            ln.step("T&D losses", f"{gen:.5g} × {td * 100:.3g}% ÷ (1 − {td * 100:.3g}%)", tdl, "kgCO₂e")
        ln.ef = _ef_card(ef, co2e=gen_ef) if contract in (None, "") else _ef_card(ef, co2e=gen_ef, name=f"Contract EF ({m.get('contract_label') or 'supplier-specific'})",
                                                                                  source="Market-based contractual instrument", quality="primary")
        ln.extra.update(kwh=kwh, td_loss=td)
        ln.dq = _dq("library", ef, country, ref_year, False)
        if primary:
            ln.dq["te"] = 1 if contract not in (None, "") else ln.dq["te"]
    else:
        if src == "custom" or m.get("factor_value") not in (None, ""):
            v = float(m.get("factor_value") or 0)
            ef = {"id": None, "name": m.get("factor_ref") or "Custom factor", "unit": unit, "co2e": v, "region": country or "",
                  "year": m.get("factor_year"), "source": m.get("factor_ref") or "Custom factor", "quality": "custom", "alt_units": {}}
        else:
            ef = lookup(m.get("ef_id") or "")
        if not ef:
            ln.warnings.append("No emission factor selected")
            ln.dq = _dq(src, None, country, ref_year, False)
            return ln
        try:
            q = to_base(amount, unit, ef)
        except UnitError as e:
            ln.warnings.append(str(e)); q = 0.0
        e = q * ef["co2e"]
        ln.add(stage, ef["name"], e)
        ln.step("Emissions", f"{q:,.6g} {ef['unit']} × {ef['co2e']:.5g} kgCO₂e/{ef['unit']}", e, "kgCO₂e")
        if ef.get("biogenic_co2"):
            ln.biogenic_emission = q * ef["biogenic_co2"]
            ln.step("Biogenic CO₂ (reported separately)", f"{q:,.6g} {ef['unit']} × {ef['biogenic_co2']}", ln.biogenic_emission, "kgCO₂")
        ln.ef = _ef_card(ef)
        ln.dq = _dq(src, ef, country, ref_year, False, m.get("factor_year"))
    ln.primary = primary
    if primary and ln.dq:
        ln.dq["ge"] = min(ln.dq["ge"], 2)
        ln.dq["score"] = round((ln.dq["te"] + ln.dq["ge"] + ln.dq["ti"]) / 3, 2)
    return ln


def _distribution(d: dict, p: dict, lookup: Lookup, ref_year: int, shipped_kg: float) -> Line:
    ln = Line("distribution", d["id"], d.get("name") or "Distribution")
    ef = lookup(d.get("ef_id") or MODE_EF.get(d.get("mode") or "road", "tr-road-artic"))
    mass = float(d["mass_kg"]) if d.get("mass_kg") not in (None, "") else shipped_kg
    km = float(d.get("distance_km") or 0)
    tkm = mass / 1000 * km
    e = tkm * ef["co2e"]
    ln.add("distribution", ef["name"], e)
    ln.step("Distribution", f"{mass:.4g} kg ÷ 1000 × {km:,.0f} km × {ef['co2e']} kgCO₂e/tkm", e, "kgCO₂e")
    if ef.get("mode") == "air":
        ln.aircraft = e
    ln.ef, ln.dq = _ef_card(ef), _dq("library", ef, None, ref_year, False)
    return ln


def _eol_line(e: dict, lookup: Lookup, ref_year: int) -> Line:
    ln = Line("eol", e["id"], e.get("name") or "End of life")
    treat = e.get("treatment") or "landfill"
    cls = e.get("material_class") or "other"
    ef_id = e.get("ef_id")
    if not ef_id:
        if treat == "incineration":
            ef_id = e.get("incineration_ef") or ("eol-incin-paper" if cls in ("paper", "wood") else "eol-incin-inert")
        elif treat == "landfill" and cls in ("paper", "wood"):
            ef_id = "eol-landfill-paper"
        else:
            ef_id = TREATMENT_EF.get(treat, "eol-landfill-mixed")
    ef = lookup(ef_id)
    mass = float(e.get("mass_kg") or 0)
    v = mass * ef["co2e"]
    ln.add("eol", f"{treat.title()}", v)
    ln.step(treat.title(), f"{mass:.4g} kg × {ef['co2e']} kgCO₂e/kg", v, "kgCO₂e")
    bc = float(e.get("biogenic_c") or 0)
    if treat == "incineration" and bc:
        ln.biogenic_emission = mass * bc * CO2_PER_C
        ln.step("Biogenic CO₂ released (reported separately)", f"{mass:.4g} kg × {bc} kgC/kg × 44/12", ln.biogenic_emission, "kgCO₂")
    ln.ef, ln.dq = _ef_card(ef), _dq("library", ef, None, ref_year, False)
    ln.extra.update(treatment=treat, material_class=cls)
    return ln


# ------------------------------------------------------------------ helpers used by the API
def default_eol_lines(product: dict, lookup: Lookup, mix: dict | None = None) -> list[dict]:
    """End-of-life lines generated from the bill of materials with default treatment shares per material class."""
    mix = mix or DEFAULT_EOL_MIX
    agg: dict[tuple, dict] = {}
    for c in product.get("components", []):
        cls = _material_class(c, lookup)
        try:
            net = mass_kg(float(c.get("unit_mass") or 0), c.get("mass_unit") or "kg") * float(c.get("quantity") or 1)
        except UnitError:
            continue
        ef = lookup(c.get("ef_id") or "") if (c.get("ef_source") or "library") == "library" else None
        inc = (ef or {}).get("eol_incineration")
        for treat, share in (mix.get(cls) or mix["other"]).items():
            if share <= 0:
                continue
            key = (cls, treat, inc if treat == "incineration" else None)
            row = agg.setdefault(key, {"name": f"{cls.title()} – {treat}", "material_class": cls, "treatment": treat,
                                       "mass_kg": 0.0, "biogenic_c": _biogenic_c(c, lookup), "incineration_ef": key[2], "auto": True})
            row["mass_kg"] += net * share
    out = []
    for row in agg.values():
        if row["incineration_ef"]:
            row["name"] += f" ({lookup(row['incineration_ef'])['name'].split('– ')[-1].replace(' (fossil carbon)', '')})"
        row["mass_kg"] = round(row["mass_kg"], 6)
        out.append(row)
    return out


def compute(product: dict, lookup: Lookup, settings: dict | None = None) -> dict:
    settings = settings or {}
    ref_year = int(product.get("reference_year") or 2026)
    boundary = product.get("boundary") or "cradle-to-gate"
    mfg_country = norm_country(product.get("manufacturing_location"))
    lines: list[Line] = []
    for c in product.get("components", []):
        lines.append(_component(c, product, lookup, ref_year))
    for m in product.get("manufacturing", []):
        lines.append(_energy_like(m, product, lookup, ref_year, "manufacturing", "manufacturing", mfg_country))
    comp_net = sum(l.extra.get("net_mass_kg", 0) for l in lines if l.section == "components" and not l.extra.get("is_packaging"))
    declared = product.get("declared_unit") or "piece"
    unit_weight = float(product.get("unit_weight_kg") or 0) or comp_net
    if declared == "kg":
        unit_weight = 1.0
    shipped = sum(l.extra.get("net_mass_kg", 0) for l in lines if l.section == "components") or unit_weight
    for d in product.get("distribution", []):
        lines.append(_distribution(d, product, lookup, ref_year, shipped))
    use_country = norm_country(product.get("use_location")) or mfg_country
    for u in product.get("use", []):
        lines.append(_energy_like(u, product, lookup, ref_year, "use", "use", use_country))
    for e in product.get("eol", []):
        lines.append(_eol_line(e, lookup, ref_year))

    for l in lines:
        if l.section in ("distribution", "use", "eol") and boundary != "cradle-to-grave":
            l.excluded = True
    inc = [l for l in lines if not l.excluded]
    total = sum(l.co2e for l in inc)
    stage_tot = defaultdict(float)
    for l in inc:
        for s, v in l.stage_parts.items():
            stage_tot[s] += v
    stages = [{"key": k, "label": lab, "co2e": stage_tot.get(k, 0.0), "share": (stage_tot.get(k, 0.0) / total) if total else 0,
               "in_boundary": boundary == "cradle-to-grave" or k in GATE_STAGES} for k, lab in STAGES]

    cut_off = float(settings.get("cut_off_pct", 1.0)) / 100
    warnings: list[str] = []
    out_lines = []
    for l in lines:
        share = (l.co2e / total) if total and not l.excluded else 0
        priority = "High" if share >= 0.10 else "Medium" if share >= 0.02 else "Low"
        out_lines.append({
            "section": l.section, "id": l.id, "name": l.name, "co2e": l.co2e, "share": share, "priority": priority,
            "stages": dict(l.stage_parts), "parts": l.parts, "trace": l.trace, "warnings": l.warnings, "ef": l.ef,
            "dq": l.dq, "primary": l.primary, "excluded": l.excluded, "below_cut_off": (not l.excluded) and total > 0 and share < cut_off,
            "biogenic_removal": l.biogenic_removal, "biogenic_emission": l.biogenic_emission, "aircraft": l.aircraft, **l.extra,
        })
        for w in l.warnings:
            warnings.append(f"{l.name}: {w}")

    weighted = [(l.co2e, l.dq) for l in inc if l.dq and l.co2e > 0]
    wsum = sum(w for w, _ in weighted)
    dqr = None
    if wsum:
        dqr = {k: round(sum(w * d[k] for w, d in weighted) / wsum, 2) for k in ("te", "ge", "ti")}
        dqr["overall"] = round((dqr["te"] + dqr["ge"] + dqr["ti"]) / 3, 2)
        dqr["rating"] = dqr_rating(dqr["overall"])
    gate = [l for l in inc if l.section in ("components", "manufacturing")]
    gate_total = sum(l.co2e for l in gate)
    primary_share = (sum(l.co2e for l in gate if l.primary) / gate_total) if gate_total else 0  # PACT: cradle-to-gate
    removals = sum(l.biogenic_removal for l in lines if not l.excluded)
    bio_em = sum(l.biogenic_emission for l in inc)
    aircraft = sum(l.aircraft for l in inc)
    if unit_weight and comp_net and declared == "piece" and product.get("unit_weight_kg"):
        diff = abs(comp_net - unit_weight) / unit_weight
        if diff > 0.05:
            warnings.append(f"Bill of materials weighs {comp_net:.3f} kg but the declared product weight is {unit_weight:.3f} kg "
                            f"({diff * 100:.0f}% difference) – check for missing components")
    if not product.get("components"):
        warnings.append("No materials or components yet")
    if boundary == "cradle-to-grave" and not product.get("eol"):
        warnings.append("Cradle-to-grave boundary but no end-of-life scenario – generate defaults from the bill of materials")
    below = [l for l in out_lines if l["below_cut_off"]]
    hotspots = sorted([l for l in out_lines if not l["excluded"]], key=lambda r: -r["co2e"])[:5]
    return {
        "total": total, "declared_unit": declared, "boundary": boundary, "reference_year": ref_year,
        "unit_weight_kg": unit_weight, "component_mass_kg": comp_net,
        "intensity_per_kg": (total / unit_weight) if unit_weight else None,
        "stages": stages, "lines": out_lines,
        "ghg": {"pcf_excl_biogenic": total, "fossil": total - sum(l.luc for l in inc), "dluc": sum(l.luc for l in inc),
                "biogenic_removals": removals, "biogenic_emissions": bio_em,
                "pcf_incl_biogenic": total - removals + bio_em, "aircraft": aircraft,
                "biogenic_carbon_content_kg": removals / CO2_PER_C},
        "dqr": dqr, "primary_data_share": primary_share, "gate_total": gate_total,
        "cut_off": {"threshold_pct": cut_off * 100, "lines_below": len(below), "share_below": sum(l["share"] for l in below)},
        "hotspots": [{"id": h["id"], "section": h["section"], "name": h["name"], "co2e": h["co2e"], "share": h["share"]} for h in hotspots],
        "warnings": warnings,
    }
