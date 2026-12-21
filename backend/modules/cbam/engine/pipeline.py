"""Turns stored documents (import lines, installations) into fully traced CBAM results."""
from datetime import date

from ..reference.loader import ANNEX_II_SECTORS, ReferenceData, digits
from . import calc, plant
from .carbon_price import carbon_price_eur_per_t
from .exposure import leaving_quantity
from .factors import Factors
from .guards import CbamError, bm_scale_warnings
from .lookups import clean_origin, is_exempt, marked, lookup_benchmark, lookup_dv, sector_of
from .periods import FIRST_YEAR, quarter_of, resolve_reporting_year
from .supplier_check import sefa_ceiling


def _d(v) -> date | None:
    if not v:
        return None
    return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])


BM_LAST_YEAR = 2030
BM_AFTER_2030 = "The benchmark values (Regulation 2025/2620) and the CSCF of 1 apply to production years up to 2030. They are used here for a later year. Check for new values."

# Table 3-1 of Guidance 5d: extra parameters the operator reports to the importer, by aggregated goods category.
ALLOYS = ("mn_pct", "cr_pct", "ni_pct", "other_alloys_pct")
SCRAP = ("scrap_t_per_t", "preconsumer_scrap_pct")
TABLE_3_1 = {
    "Pig iron": ("reducing_agent", *ALLOYS),
    "Ferro-manganese": ("mn_pct", "carbon_pct"),
    "Ferro-chromium": ("cr_pct", "carbon_pct"),
    "Ferro-nickel": ("ni_pct", "carbon_pct"),
    "DRI": ("reducing_agent", *ALLOYS),
    "Crude steel": ("reducing_agent", *ALLOYS, *SCRAP),
    "Iron or steel products": ("reducing_agent", *ALLOYS, *SCRAP),
}
OPTIONAL_3_1 = ("reducing_agent",)      # for steel goods the guidance says "if known"


PRECURSOR_CATEGORIES = ("Pig iron", "DRI", "Crude steel")


def steel_category(cn: str) -> str | None:
    c = digits(cn)
    if c.startswith(SINTERED_ORE) or c[:2] not in ("72", "73"):
        return None
    for prefix, name in (("7201", "Pig iron"), ("720211", "Ferro-manganese"), ("720219", "Ferro-manganese"), ("720241", "Ferro-chromium"),
                         ("720249", "Ferro-chromium"), ("720260", "Ferro-nickel"), ("7203", "DRI"), ("7206", "Crude steel"),
                         ("7207", "Crude steel"), ("7218", "Crude steel"), ("7224", "Crude steel")):
        if c.startswith(prefix):
            return name
    return None if c.startswith("7202") or c.startswith("7204") else "Iron or steel products"


def table_3_1(data: dict, cn: str) -> dict | None:
    """Table 3-1 parameters of one CN code: the values entered, and the ones still missing."""
    cat = steel_category(cn)
    if not cat:
        return None
    fields = TABLE_3_1[cat]
    return {"category": cat, "fields": list(fields), "values": data, "errors": table_3_1_errors(data, fields),
            "missing": [k for k in fields if data.get(k) in (None, "") and not (k in OPTIONAL_3_1 and cat in ("Crude steel", "Iron or steel products"))]}


PCT_FIELDS = ("mn_pct", "cr_pct", "ni_pct", "other_alloys_pct", "carbon_pct", "preconsumer_scrap_pct")
TABLE_3_1_LABEL = {"mn_pct": "Manganese", "cr_pct": "Chromium", "ni_pct": "Nickel", "other_alloys_pct": "Other alloying elements", "carbon_pct": "Carbon",
                   "preconsumer_scrap_pct": "Pre-consumer scrap", "scrap_t_per_t": "Scrap per tonne"}
MAX_SCRAP_T_PER_T = 1.5      # t of scrap per t of product: electric arc furnace with 100 % scrap, plus melt losses


def table_3_1_errors(data: dict, fields) -> list[str]:
    """Percentages must be between 0 and 100. The alloying elements together cannot exceed 100 %. Scrap per tonne must be plausible."""
    out = []
    for k in fields:
        v = data.get(k)
        if v in (None, "") or k == "reducing_agent":
            continue
        try:
            x = float(v)
        except (TypeError, ValueError):
            out.append(f"{TABLE_3_1_LABEL.get(k, k)} must be a number.")
            continue
        if k in PCT_FIELDS and not 0 <= x <= 100:
            out.append(f"{TABLE_3_1_LABEL[k]} is a percentage between 0 and 100. You entered {x:g}.")
        elif k == "scrap_t_per_t" and not 0 <= x <= MAX_SCRAP_T_PER_T:
            out.append(f"Scrap per tonne must be between 0 and {MAX_SCRAP_T_PER_T:g} t/t. You entered {x:g}.")
    alloys = [float(data[k]) for k in ALLOYS if k in fields and data.get(k) not in (None, "") and _is_num(data[k])]
    if sum(alloys) > 100:
        out.append(f"The alloying elements add up to {sum(alloys):g} %. They cannot exceed 100 %.")
    return out


def _is_num(v) -> bool:
    try:
        float(v)
        return True
    except (TypeError, ValueError):
        return False
SINTERED_ORE = "260112"      # iron and steel, but not in Annex II: its indirect emissions count (Guidance 5d, section 2.2.1)


def indirect_in_scope(sector: str | None, cn=None) -> bool:
    return sector in ("Cement", "Fertilisers") or (cn is not None and digits(cn).startswith(SINTERED_ORE))


MAX_MASS = 50_000_000.0      # t (MWh for electricity) in one import line
MAX_SEE = 100.0              # tCO2e per t: above the highest default value of any CBAM good


def actual_values(line: dict, sector: str) -> tuple[float, float, float]:
    """SEE direct, SEE indirect and SEFA of verified actual data. SEE direct and SEFA must be entered (0 is a value). None is negative."""
    def get(key: str, label: str, required: bool) -> float:
        v = line.get(key)
        if v in (None, ""):
            if required:
                raise CbamError(f"{label} is required for verified actual data. Enter 0 if it is truly zero.")
            return 0.0
        try:
            x = float(v)
        except (TypeError, ValueError) as e:
            raise CbamError(f"{label} must be a number.") from e
        if not 0 <= x <= MAX_SEE:
            raise CbamError(f"{label} must be between 0 and {MAX_SEE:g} tCO2e/t. You entered {x:g}.")
        return x
    sefa_required = sector != "Electricity"
    return get("see_direct", "SEE direct", True), get("see_indirect", "SEE indirect", False), get("sefa", "SEFA", sefa_required)


# ---------------------------------------------------------------- importer: one import line
def compute_import_line(line: dict, ref: ReferenceData, f: Factors) -> dict:
    out: dict = {"steps": [], "warnings": [], "error": None}
    try:
        cn = digits(line["cn_code"])
        sector = line.get("sector") or sector_of(ref, cn)
        if not sector:
            raise CbamError(f"CN {line['cn_code']} is not an Annex I CBAM good")
        imp = _d(line["import_date"])
        if imp.year < FIRST_YEAR:
            raise CbamError(f"Goods imported before 1 January {FIRST_YEAR} fall in the transitional period. They carry no certificate obligation, so they are not entered here.")
        if line.get("country_of_origin"):
            clean_origin(ref, line["country_of_origin"])
        basis = line.get("basis", "default")
        year = resolve_reporting_year(imp, basis, _d(line.get("production_date")), sector)
        q = quarter_of(imp)
        mass = float(line["net_mass"])
        if not 0 < mass <= MAX_MASS:
            raise CbamError(f"Net mass must be greater than 0 and not more than {MAX_MASS:,.0f}. You entered {mass:,.3f}.")
        factor, cscf = f.factor(year), f.cscf_for(year)
        out.update(sector=sector, reporting_year=year, quarter=q, indirect_in_scope=indirect_in_scope(sector, cn))
        out["steps"].append(calc.Step("Reporting year", f"import {imp.isoformat()}, basis {basis}", year).as_dict())
        if year > BM_LAST_YEAR:
            out["warnings"].append(BM_AFTER_2030)

        if basis == "default":
            if sector == "Electricity":
                ef = line.get("electricity_ef")
                if ef is None:
                    raise CbamError("Electricity default needs the Annex III emission factor (tCO2e/MWh)")
                dv_total, route, src = float(ef), "", "Annex III of 2025/2621 (entered)"
                dv_dir, dv_ind, mu = dv_total, 0.0, 0.0
                m_dir, m_ind, m_tot = dv_total, 0.0, dv_total
            else:
                hit = lookup_dv(ref, line.get("country_of_origin"), cn)
                route, src = line.get("route") or hit.route, f"{hit.country_table} / {hit.code}"
                dv_dir = hit.direct if hit.direct is not None else hit.total
                dv_ind = hit.indirect or 0.0
                # Annex II goods count direct emissions only, even where the table also lists indirect.
                dv_total = hit.total if indirect_in_scope(sector, cn) else dv_dir
                mu = f.markup_for(year, sector)
                m_dir, m_ind, m_tot = marked(hit, year, sector, mu)
            if sector == "Electricity":
                see = see_dir = dv_total
            else:
                see = m_tot if indirect_in_scope(sector, cn) else m_dir      # the published column with mark-up (three decimals)
                see_dir = min(m_dir, see)
            see_indir_counted = see - see_dir  # published totals are rounded; the remainder is the indirect part
            see_indir_info = 0.0 if indirect_in_scope(sector, cn) else m_ind
            out["steps"] += [
                calc.Step("Default value (total)", src, dv_total, "tCO2e/t").as_dict(),
                calc.Step("Mark-up", f"{year}, {sector}", mu).as_dict(),
                calc.Step("SEE (default)", f"{dv_total} x (1 + {mu}), rounded to 3 decimals", see, "tCO2e/t").as_dict(),
            ]
            if sector == "Electricity":
                sefa, bm, bm_ind = 0.0, None, ""
            else:
                bm, bm_ind = lookup_benchmark(ref, cn, "B", route or None, year)
                calc.check_pairing("default", "B", False)
                s = calc.sefa_default(bm, factor, cscf)
                sefa = s.value
                out["steps"] += [st.as_dict() for st in s.steps]
            out.update(dv_total=dv_total, markup=mu, route=route, bm=bm, bm_column="B", bm_indicator=bm_ind, cn=cn)
        else:
            see_dir, see_indir, sefa_in = actual_values(line, sector)
            if sefa_in > see_dir + (see_indir if indirect_in_scope(sector, cn) else 0.0) + 1e-12:
                out["warnings"].append("SEFA is higher than SEE. The certificates will be 0. Check that SEFA is per tonne of goods and is not a total.")
            see = see_dir + (see_indir if indirect_in_scope(sector, cn) else 0.0)
            see_indir_counted = see_indir if indirect_in_scope(sector, cn) else 0.0
            see_indir_info = 0.0 if indirect_in_scope(sector, cn) else see_indir
            dv_dir = dv_ind = None
            sefa = 0.0 if sector == "Electricity" else sefa_in
            out["steps"] += [
                calc.Step("SEE (verified actual)", f"{see_dir} + {'%s' % see_indir if indirect_in_scope(sector, cn) else '0 (indirect out of scope)'}",
                          see, "tCO2e/t").as_dict(),
                calc.Step("SEFA (from operator report)", "Column A + precursors, per verified report", sefa, "tCO2e/t").as_dict(),
            ]
            out.update(markup=0.0, route=line.get("route", ""), bm_column="A", cn=cn)

        if dv_dir is None and sector != "Electricity":  # actual line: keep the default for comparison
            try:
                hit = lookup_dv(ref, line.get("country_of_origin"), cn)
                dv_dir, dv_ind = (hit.direct if hit.direct is not None else hit.total), (hit.indirect or 0.0)
            except CbamError:
                pass
        rp = f.reference_price(imp.year)
        cp = carbon_price_eur_per_t(line.get("carbon_price"), line.get("carbon_price_paid"))
        out["warnings"] += cp.warnings
        secpp = cp.value
        cert = calc.certificates(see, sefa, mass, secpp, rp)
        out["steps"] += [st.as_dict() for st in cp.steps + cert.steps]
        out["warnings"] += cert.warnings
        price = f.price_or_average(imp.year, q)
        out.update(
            see=see, sefa=sefa, cbam_factor=factor, cscf=cscf,
            see_direct=see_dir, see_indirect_counted=see_indir_counted, see_indirect_info=see_indir_info,
            dv_direct=dv_dir, dv_indirect=dv_ind,
            emb_direct=see_dir * mass, emb_indirect_counted=see_indir_counted * mass, emb_indirect_info=see_indir_info * mass,
            secpp=secpp, markup_cost=(see - see / (1 + mu)) * mass if basis == "default" else 0.0,
            embedded=see * mass, faa=sefa * mass,
            cp_deduction=(secpp / rp * mass) if (secpp and rp) else 0.0,
            certificates=cert.value, floored=cert.floored, price=price,
            price_is_estimate=f.price(imp.year, q) is None,
            cost=(cert.value * price) if price else None,
        )
    except (CbamError, KeyError, ValueError, TypeError) as e:
        out["error"] = f"Missing field {e}" if isinstance(e, KeyError) else str(e)
    return out


# ---------------------------------------------------------------- operator: one installation
def _stream_emissions(s: dict) -> float:
    total = 0.0
    for m in s.get("months", []):
        qty = m.get("qty")
        if qty in (None, ""):
            continue
        ncv = m.get("ncv") if m.get("ncv_override") else s.get("ncv")
        total += calc.source_stream_emissions(s.get("kind", "combustion"), float(qty), ncv, s.get("ef"),
                                              s.get("of", 1.0), s.get("carbon_content"))
    return total * (1 - float(s.get("biomass_fraction") or 0))


STREAM_PARAMETERS = {"combustion": {"ncv": "NCV", "ef": "EF"}, "process": {"ef": "EF"}, "mass_balance": {"carbon_content": "carbon content"}}


def _factor_warnings(streams: list[dict]) -> list[str]:
    """A stream with a quantity but a missing parameter counts as 0 emissions; say so."""
    out = []
    for s in streams:
        if not any(m.get("qty") not in (None, "", 0) for m in s.get("months", [])):
            continue
        missing = [label for key, label in STREAM_PARAMETERS.get(s.get("kind", "combustion"), {}).items() if not s.get(key)]
        if missing:
            out.append(f"Stream '{s.get('name')}' has quantity but no {' and '.join(missing)}. Its emissions count as 0. Enter the value or choose a fuel to look up the factor.")
    return out


def good_sefa(result: dict, cn: str | None) -> float:
    """SEFA of one good of a process. A process with one good, or an unknown CN code, gives the process SEFA."""
    match = next((g for g in result.get("goods") or [] if digits(g["cn_code"]) == digits(cn or "")), None)
    return match["sefa"] if match else result["sefa"]


def _benchmark_pair(ref: ReferenceData, cn: str, route: str | None, year: int) -> tuple[float, str, float | None]:
    bm_a, indicator = lookup_benchmark(ref, cn, "A", route, year)
    try:
        bm_b, _ = lookup_benchmark(ref, cn, "B", route, year)
    except CbamError:
        bm_b = None
    return bm_a, indicator, bm_b


def _good_benchmarks(ref: ReferenceData, cn: str, route: str | None, mix: list[dict], year: int) -> tuple[float, str, float | None]:
    """Benchmark of a CN code. Made by several routes: the average of their benchmarks weighted by tonnes (Guidance 5d, section 2.2)."""
    mix = [m for m in mix if m.get("route") and float(m.get("quantity") or 0) > 0]
    if len(mix) < 2:
        return _benchmark_pair(ref, cn, route, year)
    total = sum(float(m["quantity"]) for m in mix)
    pairs = [(float(m["quantity"]) / total, _benchmark_pair(ref, cn, m["route"], year)) for m in mix]
    bm_b = None if any(p[2] is None for _, p in pairs) else sum(w * p[2] for w, p in pairs)
    label = "weighted: " + ", ".join(f"{m['route']} {float(m['quantity']) / total:.0%}" for m in mix)
    return sum(w * p[0] for w, p in pairs), label, bm_b


def _goods_rows(proc: dict, inst: dict, ref: ReferenceData, f: Factors, year: int, see_value: float, al: float, p_inputs: list) -> list[dict]:
    """Every good of the process shares one SEE (Guidance 5d, Table 4-5). Each has the free allocation of its own CN code (Table 4-6)."""
    goods = proc.get("goods") or [{"name": proc.get("name"), "cn_code": proc["cn_code"], "quantity": al}]
    calc.check_pairing("actual", "A", True)
    steel_data, rows = inst.get("steel_data") or {}, []
    for g in goods:
        if not g.get("cn_code"):
            raise CbamError(f"'{g.get('name')}' has no CN code.")
        bm_a, bm_ind, bm_b = _good_benchmarks(ref, g["cn_code"], proc.get("route") or None, (inst.get("route_mix") or {}).get(digits(g["cn_code"])) or [], year)
        sefa = calc.sefa_actual(bm_a, f.factor(year), f.cscf_for(year), al, p_inputs)
        values = steel_data.get(digits(g["cn_code"])) or (proc.get("table_3_1") if len(goods) == 1 else None) or {}
        rows.append({"product_id": g.get("product_id"), "name": g.get("name"), "cn_code": g["cn_code"], "quantity": g.get("quantity"), "table_3_1": table_3_1(values, g["cn_code"]), "bm_a": bm_a, "bm_indicator": bm_ind, "bm_b": bm_b,
                     "sefa": sefa.value, "net_per_t": max(0.0, see_value - sefa.value), "sefa_result": sefa})
    return rows


# Table 4-2 of Guidance 3: the precursors typical for each aggregated goods category.
ALLOWED_PRECURSORS = {
    "Sintered ore": (),
    "Pig iron": ("Sintered ore", "Ferro-alloys", "Pig iron", "DRI"),
    "Crude steel": ("Ferro-alloys", "Pig iron", "DRI", "Crude steel"),
    "Iron or steel products": ("Ferro-alloys", "Pig iron", "DRI", "Crude steel", "Iron or steel products"),
}


def _goods_category(cn: str) -> str | None:
    """Aggregated goods category of a CN code, with sintered ore and the ferro-alloys grouped for the precursor rules."""
    if digits(cn).startswith(SINTERED_ORE):
        return "Sintered ore"
    cat = steel_category(cn)
    return "Ferro-alloys" if cat and cat.startswith("Ferro") else cat


def _category_warnings(proc: dict, inst: dict) -> list[str]:
    """Checks of the CN codes against the aggregated goods categories of Guidance 5d, Table 2-1, and Guidance 3, Table 4-2."""
    cats = [_goods_category(g["cn_code"]) for g in proc.get("goods") or []]
    out = []
    if len(set(cats)) > 1:
        out.append("The goods of this process belong to different aggregated goods categories. Guidance 5d uses one production process for each category.")
    own = cats[0] if cats else None
    inputs = {_goods_category(p["cn_code"]) for p in inst.get("precursors", []) if p.get("process_id") == proc["id"] and p.get("cn_code")} - {None}
    if own in PRECURSOR_CATEGORIES and own in inputs:
        out.append(f"This process makes {own.lower()} from {own.lower()}. A forming process (rolling, forging) makes 'iron or steel products' "
                   "with a CN code such as 7208, 7213 or 7302 10. Check the CN code of its output.")
    if own in ALLOWED_PRECURSORS and (odd := sorted(inputs - set(ALLOWED_PRECURSORS[own]))):
        out.append(f"{', '.join(odd)} is not a typical precursor of {own.lower()} (Guidance 3, Table 4-2). Check the inputs of this process.")
    return out


def _precursor_inputs(precs: list[dict], year: int, ref: ReferenceData, f: Factors, done: dict | None = None) -> tuple[list, list, list]:
    inputs, rows, warnings = [], [], []
    for p in precs:
        cn = digits(p.get("cn_code", ""))
        psector = p.get("sector") or sector_of(ref, cn) or ""
        row = {**p, "sector": psector}
        if p.get("internal_from"):  # made by another process of this installation: use that process's own SEE and SEFA
            up = (done or {}).get(p["internal_from"])
            if not up or up.get("error"):
                raise CbamError(f"The process that makes '{p.get('name')}' has an error or is part of a loop. Fix it first.")
            see_dir, see_indir, sefa = up["see_direct"], up["see_indirect"], good_sefa(up, p.get("cn_code"))
            row["basis"] = "own"
            row["note"] = "Made in this installation: SEE and SEFA of the upstream process"
            if p.get("bubble"):
                sefa = 0.0
                row["note"] = "Made in this installation and fully used here: all emissions of the upstream process pass on (bubble approach). Its SEFA is left out."
        elif p.get("is_scrap") or cn.startswith("7204"):  # scrap is not a CBAM good: zero embedded emissions (Guidance 5d, footnote 10); its carbon stays in the mass balance
            see_dir = see_indir = sefa = 0.0
            row["note"] = "Scrap: zero embedded emissions. Carbon in scrap belongs in the mass balance."
        elif p.get("origin_eu") or is_exempt(p.get("country")):  # EU / Annex III origin -> counts as zero (still reported)
            see_dir = see_indir = sefa = 0.0
            row["note"] = "EU / exempt origin: SEE and SEFA count as zero"
        elif p.get("basis") == "verified":
            see_dir, see_indir, sefa = float(p.get("see_direct") or 0), float(p.get("see_indirect") or 0), float(p.get("sefa") or 0)
            if min(see_dir, see_indir, sefa) < 0 or max(see_dir, see_indir) > MAX_SEE or sefa > MAX_SEE:
                raise CbamError(f"Supplier data of '{p.get('name')}': SEE and SEFA must be between 0 and {MAX_SEE:g} tCO2e/t.")
            ceiling = sefa_ceiling(ref, f, cn, p.get("route"), year, p.get("ceiling_col") or "B")
            if ceiling is not None and sefa > ceiling * 1.0001 + 1e-9:
                warnings.append(f"Supplier SEFA {sefa:g} of '{p.get('name')}' is above the benchmark-based maximum {ceiling:.3f} (CBAM factor x CSCF x benchmark). {ceiling:.3f} is used.")
                row["sefa_supplier"], sefa = sefa, ceiling
        else:
            hit = lookup_dv(ref, p.get("country") or None, cn, precursor=True)
            mu = f.markup_for(year, psector)
            m_dir, m_ind, m_tot = marked(hit, year, psector, mu)
            if hit.direct is not None:
                see_dir, see_indir = m_dir, m_ind
            else:
                see_dir, see_indir = m_tot, 0.0
            bm, _ = lookup_benchmark(ref, cn, "B", p.get("route") or hit.route or None, year)
            sefa = calc.sefa_default(bm, f.factor(year), f.cscf_for(year)).value
            row.update(default_source=f"{hit.country_table} / {hit.code}", markup=mu, bm_b=bm)
        row.update(see_direct_used=see_dir, see_indirect_used=see_indir, sefa_used=sefa)
        rows.append(row)
        # A precursor made here carries only the indirect emissions its own SEE counts, so they pass on through every Annex II step.
        annex_ii = psector in ANNEX_II_SECTORS and not digits(cn).startswith(SINTERED_ORE) and not p.get("internal_from")
        inputs.append(calc.PrecursorInput(p.get("name", cn), float(p.get("mass_t") or 0), see_dir, see_indir, annex_ii, sefa, bool(p.get("bubble"))))
    _weighted_averages(rows)
    return inputs, rows, warnings


def _weighted_averages(rows: list[dict]) -> None:
    """Several sources of one precursor: show the mass-weighted average (Article 4). The totals do not change, because each row is already mass x value."""
    groups: dict = {}
    for r in rows:
        groups.setdefault((r.get("process_id"), digits(r.get("cn_code", ""))), []).append(r)
    for g in groups.values():
        mass = sum(float(r.get("mass_t") or 0) for r in g)
        if len(g) < 2 or not mass:
            continue
        w = lambda k: sum(float(r.get("mass_t") or 0) * r[k] for r in g) / mass      # noqa: E731
        for r in g:
            r["weighted_average"] = {"sources": len(g), "mass_t": mass, "see_direct": w("see_direct_used"), "see_indirect": w("see_indirect_used"), "sefa": w("sefa_used")}


def electricity_mwh(proc: dict) -> float:
    """Sub-metered MWh, or a share of the installation's metered total under an allocation key."""
    if (proc.get("el_method") or "submetering") == "allocation":
        share = float(proc.get("el_alloc_share") or 0)
        if not 0 <= share <= 1:
            raise CbamError("Electricity allocation share is a fraction between 0 and 1 (0.4 = 40%)")
        return float(proc.get("el_total_mwh") or 0) * share
    return float(proc.get("el_mwh") or 0)


def _process_order(inst: dict) -> list[dict]:
    """Upstream processes first, so a precursor made in the installation has its result before the process that uses it."""
    procs = {p["id"]: p for p in inst.get("processes", [])}
    deps = {pid: {x["internal_from"] for x in inst.get("precursors", []) if x.get("process_id") == pid and x.get("internal_from") in procs} for pid in procs}
    order, seen = [], set()

    def visit(pid, path):
        if pid in seen or pid in path:
            return
        for d in deps[pid]:
            visit(d, path | {pid})
        seen.add(pid)
        order.append(procs[pid])

    for pid in procs:
        visit(pid, set())
    return order


def _mark_bubbled(by_id: dict) -> None:
    """A process fully passed to the next one is shown with it. A chain of them is shown with the last process, which lists the emissions it takes in."""
    passed_to = {row["internal_from"]: pr["process_id"] for pr in by_id.values() for row in pr.get("precursors") or []
                 if row.get("bubble") and by_id.get(row.get("internal_from")) and not by_id[row["internal_from"]].get("error")}

    def last(pid: str) -> str:
        while pid in passed_to:
            pid = passed_to[pid]
        return pid

    for maker_id in passed_to:
        maker, end = by_id[maker_id], by_id[last(maker_id)]
        maker["bubbled_into"] = {"process_id": end["process_id"], "name": end["name"]}
        end.setdefault("bubbled_from", []).append({"process_id": maker_id, "name": maker["name"], "attr_direct": maker["attr_direct"],
                                                  "attr_indirect_monitored": maker["attr_indirect_monitored"]})


def _utility_result(inst: dict, proc: dict, pr: dict) -> None:
    """A process that only makes electricity, heat or waste gas has no CBAM good, so no SEE. Its own emissions are reported."""
    streams = [s for s in inst.get("source_streams", []) if s.get("process_id") == proc["id"]]
    dir_em = sum(_stream_emissions(s) for s in streams) + float(proc.get("other_direct_em") or 0)
    produced = sum(float(o.get("quantity") or 0) for o in proc.get("outputs") or [] if o.get("type") == "electricity")
    wg_tj = float(proc.get("wg_imp_tj") or 0)
    pr.update(utility=True, stream_emissions=dir_em, el_produced_mwh=produced, waste_gas_tj=wg_tj,
              el_factor=plant.electricity_factor(dir_em, wg_tj, float(proc.get("ef_wg_imp") or 0), produced))
    pr["warnings"] += [*(proc.get("model_warnings") or []), *_factor_warnings(streams)]


def _plant_electricity(inst: dict) -> dict[str, float]:
    """Emission factor of the electricity of each power plant that has one, by process id."""
    out = {}
    for proc in inst.get("processes", []):
        if proc.get("energy_only") and not proc.get("cn_code"):
            pr = {"warnings": []}
            _utility_result(inst, proc, pr)
            if pr["el_factor"] is not None:
                out[proc["id"]] = pr["el_factor"]
    return out


def compute_installation(inst: dict, ref: ReferenceData, f: Factors) -> dict:
    year = int(inst.get("reporting_year", 2026))
    results, done = [], {}
    plant_ef, suppliers = _plant_electricity(inst), plant.supplier_by_consumer(inst)
    for proc in _process_order(inst):
        plant_note = None
        if suppliers.get(proc["id"]) in plant_ef:
            if plant.takes_plant_electricity(proc):
                proc = {**proc, "ef_el": plant_ef[suppliers[proc["id"]]]}
            else:
                typed, linked = float(proc.get("ef_el") or 0), plant_ef[suppliers[proc["id"]]]
                if abs(typed - linked) > 0.01 * max(linked, 1e-9):
                    plant_note = (f"This process is linked to a power plant of the installation. That plant gives {linked:.4f} tCO2e/MWh, but the electricity factor used is {typed:.4f}. "
                                  "Set the electricity input to private supply and leave its factor empty, so the plant factor is used.")
        pr: dict = {"process_id": proc["id"], "name": proc.get("name"), "units": proc.get("units") or "", "cn_code": proc.get("cn_code"),
                    "warnings": [], "error": None}
        try:
            if not proc.get("cn_code") and proc.get("energy_only"):
                _utility_result(inst, proc, pr)
                results.append(pr)
                done[proc["id"]] = pr
                continue
            if not proc.get("cn_code"):
                raise CbamError("Add an output product with a CN code and a quantity to this process.")
            cn = digits(proc["cn_code"])
            sector = proc.get("sector") or sector_of(ref, cn)
            al = float(proc.get("activity_level_t") or 0)
            pr["warnings"] += list(proc.get("model_warnings") or [])
            if plant_note:
                pr["warnings"].append(plant_note)
            streams = [s for s in inst.get("source_streams", []) if s.get("process_id") == proc["id"]]
            dir_em = sum(_stream_emissions(s) for s in streams) + float(proc.get("other_direct_em") or 0)
            pr["warnings"] += _factor_warnings(streams)
            att = calc.attributed_direct(dir_em, *(float(proc.get(k) or 0) for k in
                                         ("heat_imp_tj", "ef_heat_imp", "heat_exp_tj", "ef_heat_exp", "wg_imp_tj", "wg_exp_tj", "el_prod_em")),
                                         **{k: float(proc.get(k) or 0) for k in ("ef_wg_imp", "ef_wg_exp", "corr_wg_exp")})
            el_mwh = electricity_mwh(proc)
            indir = calc.attributed_indirect(el_mwh, float(proc.get("ef_el") or 0))
            if el_mwh and not float(proc.get("ef_el") or 0) and indirect_in_scope(sector, cn):
                pr["warnings"].append("Electricity has no emission factor. Indirect emissions count for this good. Enter the factor on the electricity input or set the grid factor in Reference.")
            precs = [p for p in inst.get("precursors", []) if p.get("process_id") == proc["id"]]
            p_inputs, p_rows, _ = _precursor_inputs(precs, year, ref, f, done)
            see = calc.specific_embedded_emissions(att.value, indir, al, indirect_in_scope(sector, cn), p_inputs)
            goods = _goods_rows(proc, inst, ref, f, year, see.value, al, p_inputs)
            first = goods[0]
            outs = proc.get("outputs") or []      # Table 3-1 is reported for goods that leave the route only
            pr["warnings"] += [f"{g['cn_code']}: {e}" for g in goods for e in (g.get("table_3_1") or {}).get("errors", [])
                               if any(o.get("product_id") == g.get("product_id") and leaving_quantity(o, inst, float(g.get("quantity") or 0)) > 0 for o in outs)]
            pr.update(
                sector=sector, activity_level_t=al, stream_emissions=dir_em, attr_direct=att.value,
                attr_indirect_monitored=indir, indirect_in_scope=indirect_in_scope(sector, cn), el_mwh=el_mwh,
                el_method=proc.get("el_method") or "submetering",
                see_direct=see.see_dir, see_indirect=see.see_indir, see=see.value,
                bm_a=first["bm_a"], bm_indicator=first["bm_indicator"], bm_b=first["bm_b"], sefa=first["sefa"], net_per_t=first["net_per_t"],
                goods=[{k: v for k, v in g.items() if k != "sefa_result"} for g in goods],
                attribution_steps=[s.as_dict() for s in att.steps],
                see_steps=[s.as_dict() for s in see.steps], sefa_steps=[x.as_dict() for x in first["sefa_result"].steps],
                precursors=p_rows,
                streams=[{"id": s["id"], "name": s.get("name"), "emissions": _stream_emissions(s), "ef_source": s.get("ef_source") or ("SustainRepo GHG logs" if s.get("source") == "sustainrepo-ghg" else "Entered by user")} for s in streams],
            )
            pr["warnings"] += att.warnings + see.warnings + bm_scale_warnings(first["bm_a"], first["bm_b"]) + _category_warnings(proc, inst)
            if any(r.get("bubble") for r in p_rows):
                pr["sefa_incomplete"] = True
                pr["warnings"].append("Free allocation (SEFA) is understated: a precursor made here has no quantity, so its SEFA is left out. Enter the quantity produced to include it.")
            if year > BM_LAST_YEAR:
                pr["warnings"].append(BM_AFTER_2030)
        except (CbamError, KeyError, ValueError, ZeroDivisionError) as e:
            pr["error"] = str(e)
            if "needs a production route" in pr["error"]:
                pr["error"] += ". Choose the benchmark route on the Production route tab of the installation, then refresh the structure of this run."
        results.append(pr)
        done[proc["id"]] = pr
    by_id = {r["process_id"]: r for r in results}
    _mark_bubbled(by_id)
    return {"reporting_year": year, "processes": [by_id[p["id"]] for p in inst.get("processes", [])]}
