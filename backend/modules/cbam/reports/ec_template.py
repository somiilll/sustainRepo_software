"""Fills the European Commission's CBAM operator emissions report workbook from a run, sheet by sheet."""
import io
import warnings
from datetime import date
from pathlib import Path

import openpyxl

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
        "I9": int(inst["reporting_year"]), "I21": date.today(),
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


def build(inst: dict, org: dict, facility: dict, verification: dict) -> bytes:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(TEMPLATE)
    fill_inst_data(wb["A_InstData"], inst, org, facility, verification)
    fill_source_streams(wb["B_EmInst"], inst.get("source_streams") or [])
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
