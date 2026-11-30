"""Inventory workbook: summary, every line with its factor and trace, and the factor sources used."""
import io

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

from ..engine.calc import STAGES

HEAD = PatternFill("solid", fgColor="14532D")
WHITE = Font(color="FFFFFF", bold=True)
SECTION_LABEL = {"components": "Materials & components", "manufacturing": "Manufacturing", "distribution": "Distribution",
                 "use": "Use phase", "eol": "End of life"}


def _header(ws, cols):
    ws.append(cols)
    for c in ws[ws.max_row]:
        c.fill, c.font = HEAD, WHITE
        c.alignment = Alignment(vertical="center")


def build(p: dict, r: dict, st: dict) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Summary"
    unit = "piece" if r["declared_unit"] == "piece" else "kg"
    rows = [
        ("Product", p["name"]), ("SKU", p.get("sku", "")), ("Declared unit", f"1 {unit}"),
        ("Product weight (kg)", r["unit_weight_kg"]), ("System boundary", r["boundary"]), ("Reference year", r["reference_year"]),
        ("Manufacturing location", p.get("manufacturing_location", "")), ("Standard", "ISO 14067:2018"), ("GWP", st.get("gwp_set")),
        ("Status", p.get("status", "")), ("Verifier", p.get("verifier", "")), ("", ""),
        (f"PCF excl. biogenic (kgCO2e / {unit})", r["ghg"]["pcf_excl_biogenic"]),
        (f"PCF incl. biogenic (kgCO2e / {unit})", r["ghg"]["pcf_incl_biogenic"]),
        ("Biogenic removals (kgCO2)", r["ghg"]["biogenic_removals"]), ("Biogenic emissions (kgCO2)", r["ghg"]["biogenic_emissions"]),
        ("Aircraft emissions (kgCO2e)", r["ghg"]["aircraft"]), ("Carbon intensity (kgCO2e/kg)", r["intensity_per_kg"]),
        ("Primary data share (cradle-to-gate)", r["primary_data_share"]),
        ("Data quality rating (1 best – 3 worst)", (r["dqr"] or {}).get("overall")), ("", ""),
    ]
    for row in rows:
        ws.append(row)
    for i in range(1, ws.max_row + 1):
        ws.cell(i, 1).font = Font(bold=True)
    _header(ws, ["Life-cycle stage", "kgCO2e", "Share", "In boundary"])
    for s in r["stages"]:
        ws.append([s["label"], s["co2e"], s["share"], "yes" if s["in_boundary"] else "no"])
        ws.cell(ws.max_row, 3).number_format = "0.0%"
    ws.column_dimensions["A"].width = 42
    ws.column_dimensions["B"].width = 48

    li = wb.create_sheet("Inventory")
    _header(li, ["Section", "Item", "Amount / mass", "Emission factor", "Factor value", "Factor unit", "Source", "Quality",
                 "kgCO2e", "Share", "Priority", "Primary data", "DQR TeR", "DQR GeR", "DQR TiR", "Excluded (boundary)", "Calculation", "Warnings"])
    for l in r["lines"]:
        ef = l["ef"] or {}
        qty = l.get("net_mass_kg")
        li.append([SECTION_LABEL[l["section"]], l["name"], f"{qty:.4g} kg" if qty is not None else "", ef.get("name"), ef.get("co2e"),
                   ef.get("unit"), ef.get("source"), ef.get("quality"), l["co2e"], l["share"], l["priority"], "yes" if l["primary"] else "no",
                   (l["dq"] or {}).get("te"), (l["dq"] or {}).get("ge"), (l["dq"] or {}).get("ti"), "yes" if l["excluded"] else "",
                   " | ".join(f"{t['label']}: {t['formula']} = {t['value']:.6g} {t['unit']}" for t in l["trace"]), "; ".join(l["warnings"])])
        li.cell(li.max_row, 10).number_format = "0.0%"
    for col, w in zip("ABCDEFGHIJKLMNOPQR", (22, 38, 14, 40, 12, 10, 50, 11, 12, 9, 9, 9, 8, 8, 8, 10, 90, 50)):
        li.column_dimensions[col].width = w
    li.freeze_panes = "C2"

    so = wb.create_sheet("Factor sources")
    _header(so, ["Factor", "Category", "Region", "Year", "Value", "Unit", "Source", "Quality"])
    seen = set()
    for l in r["lines"]:
        ef = l["ef"] or {}
        key = (ef.get("name"), ef.get("co2e"))
        if ef and key not in seen:
            seen.add(key)
            so.append([ef.get("name"), ef.get("category"), ef.get("region"), ef.get("year"), ef.get("co2e"), ef.get("unit"), ef.get("source"), ef.get("quality")])
    for col, w in zip("ABCDEFGH", (46, 12, 16, 8, 12, 8, 80, 12)):
        so.column_dimensions[col].width = w
    _ = STAGES
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
