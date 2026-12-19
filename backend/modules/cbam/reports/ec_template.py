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


def build(inst: dict, org: dict, facility: dict, verification: dict) -> bytes:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(TEMPLATE)
    fill_inst_data(wb["A_InstData"], inst, org, facility, verification)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
