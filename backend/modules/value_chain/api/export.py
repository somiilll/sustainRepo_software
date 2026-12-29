"""Excel export of the value chain roll-up. Same numbers as the dashboard: approved footprints only, gaps listed apart."""
from datetime import date
from io import BytesIO

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from ..core.auth import Principal, customer_user
from ..core.store import store
from .review import _rollup, approved_pcfs

router = APIRouter(prefix="/api/value-chain/customer")

HEAD_FILL = PatternFill("solid", fgColor="14532D")
HEAD_FONT = Font(bold=True, color="FFFFFF")
TITLE_FONT = Font(bold=True, size=14, color="14532D")
STAGE = {"materials": "Materials", "energy": "Energy", "transport": "Transport", "packaging": "Packaging", "waste": "Waste"}


def _sheet(wb: Workbook, title: str, head: list[str], rows: list[list], widths: list[int] | None = None, num: dict[int, str] | None = None):
    ws = wb.create_sheet(title)
    ws.append(head)
    for c in ws[1]:
        c.fill, c.font = HEAD_FILL, HEAD_FONT
        c.alignment = Alignment(vertical="center", wrap_text=True)
    for r in rows:
        ws.append(r)
    for i, w in enumerate(widths or [], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for col, fmt in (num or {}).items():
        for row in ws.iter_rows(min_row=2, min_col=col, max_col=col):
            row[0].number_format = fmt
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    return ws


@router.get("/export.xlsx")
async def export_xlsx(year: int | None = None, p: Principal = Depends(customer_user)):
    cid = p.customer_id
    r = await _rollup(p, year)
    cust = await store.customers.get(cid) or {}
    pcfs = await approved_pcfs(cid)
    T, KG, PCT = "#,##0.0", "#,##0.000", "0.0"

    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    ws["A1"] = "PCF Footprint: purchased goods"
    ws["A1"].font = TITLE_FONT
    info = [
        ("Company", cust.get("name", "")),
        ("Reporting year", year or "All years"),
        ("Exported on", date.today().isoformat()),
        ("Exported by", p.name or p.email),
        ("", ""),
        ("Total footprint (tCO2e)", r["scope3_t"]),
        ("If gaps followed the same pattern (tCO2e)", r["extrapolated_t"]),
        ("Data coverage (%)", r["coverage_pct"]),
        ("Products", len(r["products"])),
        ("Open gaps", len(r["gaps"])),
        ("Overdue supplier tasks", r["overdue"]),
        ("", ""),
        ("Method", "Item kg per unit = sum of (supplier share x approved supplier footprint). Product total = sum of (qty x item kg) x yearly volume. "
                   "Total footprint = sum of product totals. Shares without an approved footprint are gaps and are not in the total."),
    ]
    for i, (k, v) in enumerate(info, start=3):
        ws.cell(i, 1, k).font = Font(bold=True)
        c = ws.cell(i, 2, v)
        if isinstance(v, float):
            c.number_format = T
    ws.cell(15, 2).alignment = Alignment(wrap_text=True, vertical="top")
    ws.row_dimensions[15].height = 60
    ws.column_dimensions["A"].width = 42
    ws.column_dimensions["B"].width = 80

    _sheet(wb, "Products", ["Product", "Year", "Yearly volume", "kg CO2e per unit", "Total tCO2e", "Coverage %", "If gaps followed pattern (t)"],
           [[x["name"], x.get("reporting_year"), x["volume"], x["per_unit_kg"], x["total_t"], x["coverage_pct"], x["extrapolated_t"]] for x in r["products"]],
           [34, 8, 14, 16, 14, 12, 22], {3: "#,##0", 4: KG, 5: T, 6: PCT, 7: T})

    lines = []
    for x in r["products"]:
        for l in x["lines"]:
            lines.append([x["name"], l["item"], l["part_number"], l["qty"], l["declared_unit"], l["item_kg_per_unit"], l["line_kg_per_unit"],
                          l["line_kg_per_unit"] * x["volume"] / 1000, l["coverage_pct"]])
    _sheet(wb, "Items", ["Product", "Item", "Part no.", "Qty per product", "Unit", "kg CO2e per item", "kg CO2e per product", "Total tCO2e", "Coverage %"],
           lines, [30, 28, 14, 14, 10, 16, 18, 14, 12], {4: "#,##0.##", 6: KG, 7: KG, 8: T, 9: PCT})

    _sheet(wb, "Suppliers", ["Supplier", "Country", "tCO2e", "Share of total %"],
           [[s["name"], s["country"], s["t"], s["share"] * 100] for s in r["by_supplier"]], [34, 16, 14, 18], {3: T, 4: PCT})

    # one row per approved supplier footprint, with the life-cycle stage split
    items = {i["id"]: i for i in await store.items.find({"customer_id": cid})}
    sups = {s["id"]: s for s in await store.suppliers.find({"customer_id": cid})}
    stages = sorted({k for v in pcfs.values() for k in v["stages"]})
    fp = []
    for a in await store.assignments.find({"customer_id": cid, "status": "Approved"}):
        v = pcfs.get(a["id"])
        if not v:
            continue
        it, s = items.get(a["item_id"], {}), sups.get(a["supplier_id"], {})
        fp.append([it.get("name", "?"), it.get("part_number", ""), s.get("name", "?"), s.get("country", ""), v["total"], v["measured_share"] * 100,
                   v["version"], (v.get("approved_at") or "")[:10]] + [v["stages"].get(k, 0.0) for k in stages])
    fp.sort(key=lambda x: (x[0], x[2]))
    _sheet(wb, "Footprints", ["Item", "Part no.", "Supplier", "Country", "kg CO2e per unit", "Measured data %", "Version", "Approved on"]
           + [f"{STAGE.get(k, k)} (kg)" for k in stages], fp, [28, 14, 28, 14, 16, 14, 9, 12] + [14] * len(stages),
           {5: KG, 6: PCT, **{9 + i: KG for i in range(len(stages))}})

    _sheet(wb, "Stages", ["Life-cycle stage", "tCO2e", "Share %"], [[STAGE.get(s["stage"], s["stage"]), s["t"], s["share"] * 100] for s in r["by_stage"]], [28, 14, 12], {2: T, 3: PCT})

    _sheet(wb, "Gaps", ["Product", "Item", "Supplier", "Share %", "Status", "Why it is a gap"],
           [[g["product"], g["item"], g["supplier"], g["share_pct"], g["status"], g["reason"]] for g in r["gaps"]], [30, 28, 28, 10, 14, 32], {4: PCT})

    buf = BytesIO()
    for sheet in wb.worksheets:
        for row in sheet.iter_rows():
            for cell in row:
                if cell.data_type == "f" or (isinstance(cell.value, str) and cell.value[:1] in ("=", "+", "-", "@")):
                    cell.data_type = "s"
    wb.save(buf)
    name = f"value-chain-footprint-{year or 'all-years'}-{date.today().isoformat()}.xlsx"
    return Response(buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
