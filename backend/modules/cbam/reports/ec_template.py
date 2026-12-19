"""Fills the European Commission's CBAM operator emissions report workbook from a run, sheet by sheet."""
import io
import warnings
from datetime import date
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter

TEMPLATE = Path(__file__).resolve().parent.parent / "reference" / "ec_operator_template.xlsx"


def _put(ws, cells: dict) -> None:
    for ref, value in cells.items():
        if value in (None, ""):
            continue
        cell = ws[ref]
        if type(cell).__name__ == "MergedCell":
            span = next(m for m in ws.merged_cells.ranges if ref in m)
            cell = ws.cell(span.min_row, span.min_col)
        cell.value = value


def fill_inst_data(ws, inst: dict, org: dict, facility: dict, verification: dict) -> None:
    """Sheet A_InstData: reporting period, operator, installation and verifier."""
    rep = facility.get("responsible_person_contact") or org.get("person_responsible_contact")
    _put(ws, {
        "I9": int(inst["reporting_year"]), "K21": date.today(),
        "I28": org.get("name"), "I31": org.get("country"), "I32": org.get("state"), "I33": org.get("city"),
        "I34": org.get("corporate_address"), "I37": org.get("pincode"),
        "I44": facility.get("name") or inst.get("name"), "I45": facility.get("country") or inst.get("country"), "I46": facility.get("state"),
        "I47": facility.get("city"), "I48": facility.get("address"), "I51": facility.get("pincode"),
        "I59": facility.get("responsible_person"), "I61": rep,
        "I67": verification.get("verifier_body"), "I75": verification.get("lead_auditor"), "I76": verification.get("verifier_email"),
        "I83": verification.get("accreditation_no"),
    })


KIND = {"combustion": "Combustion", "process": "Process emissions", "mass_balance": "Mass Balance"}
TO_T = {"t": 1.0, "kg": 1e-3, "g": 1e-6, "1000Nm3": None, "Nm3": None}


def _merged_streams(streams: list[dict]) -> list[dict]:
    """The template lists each source stream once for the installation, so the same stream used by several processes is added up."""
    merged: dict[tuple, dict] = {}
    for s in streams:
        qty = sum(float(m.get("qty") or 0) for m in s.get("months") or [])
        factor = TO_T.get(s.get("unit"), 1.0) if s.get("unit") in ("t", "kg", "g") else None
        if factor is None and s.get("unit") in ("Nm3", "1000Nm3"):
            unit, factor = "1000Nm3", (1e-3 if s["unit"] == "Nm3" else 1.0)
        else:
            unit = "t"
        if factor is None or not qty:
            continue
        key = (s.get("name"), s.get("kind"), s.get("carbon_content"), s.get("ncv"), s.get("ef"), unit)
        row = merged.setdefault(key, {**s, "qty_total": 0.0, "unit_out": unit})
        row["qty_total"] += qty * factor
    return list(merged.values())


def fill_source_streams(ws, streams: list[dict]) -> None:
    """Sheet B_EmInst, section 1(a): calculation-based source streams, first row 17."""
    for n, s in enumerate(_merged_streams(streams)[:75]):
        r = 17 + n
        _put(ws, {f"D{r}": KIND.get(s.get("kind")), f"E{r}": s.get("name"), f"F{r}": round(s["qty_total"], 6), f"G{r}": s["unit_out"],
                  f"H{r}": s.get("ncv"), f"J{r}": s.get("ef"), f"K{r}": "tCO2/TJ" if s.get("ef") else None,
                  f"L{r}": s.get("carbon_content"), f"R{r}": round((s.get("biomass_fraction") or 0) * 100, 6)})


def _digits(code) -> str:
    return "".join(ch for ch in str(code or "") if ch.isdigit())


def _spaced(code: str) -> str:
    d = _digits(code)
    return " ".join(x for x in (d[:4], d[4:6], d[6:8], d[8:]) if x)


def fill_cn_selector(ws, inst: dict, res: dict) -> list[str]:
    """Sheet D_CN_selector: marks each CN code of the installation as produced, produced and used here, or purchased."""
    products = {p["id"]: _digits(p.get("cn_code")) for p in inst.get("products", [])}
    used = {i.get("product_id") for p in inst.get("processes", []) for i in p.get("inputs") or []}
    produced, internal, bought = set(), set(), set()
    for p in inst.get("processes", []):
        for o in p.get("outputs") or []:
            cn = products.get(o.get("product_id"))
            if cn:
                (internal if o.get("product_id") in used else produced).add(cn)
        for i in p.get("inputs") or []:
            cn = products.get(i.get("product_id"))
            if cn and i.get("type") == "precursor_product" and "purchased" in (i.get("sources") or []):
                bought.add(cn)
    order = []
    for r in range(19, ws.max_row + 1):
        code = _digits(ws[f"D{r}"].value)
        if len(code) < 8:
            continue
        hit = False
        for col, group in (("L", produced), ("M", internal), ("N", bought)):
            if any(code == c or code.startswith(c) and len(c) >= 8 for c in group):
                _put(ws, {f"{col}{r}": True})
                hit = True
        if hit:
            order.append(code)
    return order


def fill_precursors(ws, res: dict, year: int) -> None:
    """Sheet J_Precursors, section 4: precursors bought from outside the installation."""
    merged: dict[tuple, dict] = {}
    for p in res.get("processes", []):
        for x in p.get("precursors") or []:
            if x.get("internal_from") or _digits(x.get("cn_code"))[:4] == "7204" or not x.get("cn_code"):
                continue
            verified = x.get("basis") == "verified"
            key = (_digits(x["cn_code"]), x.get("name"), x.get("country"), verified, x.get("see_direct_used") if verified else None, x.get("see_indirect_used") if verified else None, x.get("sefa_used") if verified else None)
            row = merged.setdefault(key, {**x, "mass": 0.0})
            row["mass"] += x.get("mass_t") or 0.0
    for n, ((cn, name, country, verified, sd, si, sefa), x) in enumerate(list(merged.items())[:300]):
        r = 232 + n
        _put(ws, {f"H{r}": _spaced(cn), f"K{r}": name, f"O{r}": x.get("supplier"), f"S{r}": year, f"V{r}": round(x["mass"], 6), f"Z{r}": "Actual" if verified else "Default",
                  f"AA{r}": sd if verified else None, f"AB{r}": si if verified else None, f"AC{r}": sefa if verified else None})


AGC = (("2601", "Sintered Ore"), ("7201", "Pig iron"), ("7206", "Crude steel"), ("7207", "Crude steel"), ("7224", "Crude steel"))
STEEL_ROUTE = "(C) C Steel BF/BOF"


def _agc(cn: str) -> str:
    return next((name for prefix, name in AGC if cn.startswith(prefix)), "Iron or steel products")


def _match(cn: str, order: list[str]) -> int | None:
    return next((i for i, c in enumerate(order) if c == cn or cn.startswith(c) or c.startswith(cn)), None)


def _kept_in_route(inst: dict) -> set:
    """Products that stay inside the installation: made here and fully used by another process of the route."""
    used = {i.get("product_id") for p in inst.get("processes", []) for i in p.get("inputs") or []}
    return {o.get("product_id") for p in inst.get("processes", []) for o in p.get("outputs") or [] if o.get("product_id") in used and o.get("use_scope") != "partial"}


def _exported_waste_gas(inst: dict, pid: str) -> tuple[float, float] | None:
    """Energy (TJ) and emission factor x correction factor (t CO2/TJ) of the waste gas a process sends elsewhere."""
    proc = next((p for p in inst.get("processes", []) if p["id"] == pid), {})
    wg = next((o for o in proc.get("outputs") or [] if o.get("type") == "waste_gas" and o.get("energy_value")), None)
    if not wg:
        return None
    return float(wg["energy_value"]), float(wg.get("ef") or 0) * float(wg.get("corr") or 1)


def fill_processes(wb, inst: dict, res: dict, order: list[str]) -> None:
    """Sheets E_ProcessConstruction and I_Processes&Products: one user-defined production process per process of the run that makes goods."""
    ws_e, ws_i = wb["E_ProcessConstruction"], wb["I_Processes&Products"]
    procs = [p for p in res.get("processes", []) if p.get("goods") and not p.get("utility") and not p.get("error")][:20]
    kept = _kept_in_route(inst)
    for k, p in enumerate(procs):
        agc = _agc(_digits(p.get("cn_code")))
        _put(ws_e, {f"D{53 + k}": "User-defined production process", f"F{53 + k}": p["name"], f"L{53 + k}": agc,
                    f"M{53 + k}": STEEL_ROUTE if agc in ("Crude steel", "Iron or steel products") else None})
        r0 = 23 + 172 * k
        el = p.get("el_mwh") or 0.0
        wg = _exported_waste_gas(inst, p["process_id"])
        _put(ws_i, {f"N{r0 + 6}": bool(wg), f"M{r0 + 11}": round(p.get("stream_emissions") or 0.0, 6),
                    f"N{r0 + 18}": round(wg[0], 6) if wg else None, f"N{r0 + 19}": round(wg[1], 6) if wg else None,})
        goods = sorted(p["goods"], key=lambda g: (_match(_digits(g.get("cn_code") or g.get("cn")), order) is None, _match(_digits(g.get("cn_code") or g.get("cn")), order) or 0))
        for i, g in enumerate(goods[:50]):
            cn = _digits(g.get("cn_code") or g.get("cn"))
            product = next((x for x in inst.get("products", []) if x.get("id") == g.get("product_id")), {})
            steel = _agc(cn) in ("Crude steel", "Iron or steel products")
            _put(ws_i, {f"F{r0 + 67 + i}": cn, f"J{r0 + 67 + i}": g.get("name") or product.get("name"), f"L{r0 + 67 + i}": STEEL_ROUTE if steel else None,
                        f"N{r0 + 67 + i}": 1, f"O{r0 + 67 + i}": product.get("id") in kept, f"P{r0 + 67 + i}": round(g["quantity"], 6),
                        f"Q{r0 + 67 + i}": round(g["quantity"], 6)})
            n = _match(_digits(g.get("cn_code") or g.get("cn")), order)
            if n is not None:
                _put(ws_e, {f"K{88 + n}": p["name"]})


def fill_connected(ws, res: dict) -> None:
    """Sheet F_ConnectInst: the installations of the suppliers whose verified data is used. They deliver precursors."""
    seen: dict[str, str] = {}
    for p in res.get("processes", []):
        for x in p.get("precursors") or []:
            if x.get("basis") == "verified" and x.get("supplier"):
                seen.setdefault(x["supplier"], x.get("country") or "")
    for n, (name, country) in enumerate(list(seen.items())[:25]):
        _put(ws, {f"D{18 + n}": name, f"J{18 + n}": country or "unknown", f"L{18 + n}": True})


def fill_electricity(ws, inst: dict, res: dict) -> None:
    """Sheet H_ElectrEF: whether grid electricity is used, and the electricity made by a power plant of the installation."""
    uses = [i for p in inst.get("processes", []) for i in p.get("inputs") or [] if i.get("type") == "electricity"]
    grid = any(i.get("source", "grid") != "private" for i in uses)
    plant = next((p for p in res.get("processes", []) if p.get("utility") and p.get("el_produced_mwh")), None)
    procs = [p for p in res.get("processes", []) if p.get("goods") and not p.get("utility") and not p.get("error")][:14]
    row77 = {f"{get_column_letter(7 + i)}77": round(p["el_mwh"], 6) for i, p in enumerate(procs) if p.get("el_mwh")}
    _put(ws, {"I16": grid, "P69": True, **row77})      # one weighted-average emission factor for every process; the consumption per process is read from row 77
    if not plant:
        return
    taken = sum(p.get("el_mwh") or 0.0 for p in res.get("processes", []) if not p.get("utility") and p.get("el_mwh")
                and any(i.get("type") == "electricity" and i.get("source") == "private" for q in inst.get("processes", []) if q["id"] == p["process_id"] for i in q.get("inputs") or []))
    produced = float(plant["el_produced_mwh"])
    _put(ws, {"I19": False, "I20": True, "I21": True, "I22": False, "I23": False, "I24": False, "I25": False,
              "D36": "Own Installation", "G36": "Separate production", "P36": "Actual", "Q36": round(plant["el_factor"], 6), "S36": round(produced, 6),
              "T36": round(max(produced - taken, 0.0), 6), "V36": True, "X36": False})


def build(inst: dict, org: dict, facility: dict, verification: dict, res: dict) -> bytes:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(TEMPLATE)
    fill_inst_data(wb["A_InstData"], inst, org, facility, verification)
    fill_source_streams(wb["B_EmInst"], inst.get("source_streams") or [])
    order = fill_cn_selector(wb["D_CN_selector"], inst, res)
    _put(wb["E_ProcessConstruction"], {"O45": False})
    fill_processes(wb, inst, res, order)
    fill_electricity(wb["H_ElectrEF"], inst, res)
    fill_connected(wb["F_ConnectInst"], res)
    fill_precursors(wb["J_Precursors"], res, int(inst["reporting_year"]))
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
