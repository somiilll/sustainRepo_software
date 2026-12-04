"""The comparison as an Excel workbook. Plain formatting of figures already in the comparison: nothing is calculated here."""
from __future__ import annotations

import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

USABLE = ("verified", "confirmed")
HEAD = PatternFill("solid", fgColor="14532D")
OWN = PatternFill("solid", fgColor="ECFDF5")
SECTION = PatternFill("solid", fgColor="F3F4F6")
BEST = Font(bold=True, color="15803D")
THIN = Border(bottom=Side(style="thin", color="E5E7EB"))
STATUS = {"verified": "Matched on the page", "confirmed": "Confirmed by a person", "check": "Needs a check", "missing": "Not found"}
BETTER = {"low": "Lower is better", "high": "Higher is better", None: "Not ranked"}


def _value(company: dict, kpi: dict) -> float | None:
    if kpi["type"] == "derived":
        return (company["derived"].get(kpi["id"]) or {}).get("value")
    v = company["values"].get(kpi["id"]) or {}
    return v.get("canonical") if v.get("status") in USABLE else None


def _header(ws, row: int, titles: list[str]) -> None:
    for c, t in enumerate(titles, start=1):
        cell = ws.cell(row=row, column=c, value=t)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD
        cell.alignment = Alignment(vertical="center", wrap_text=True, horizontal="left" if c <= 3 else "right")
    ws.row_dimensions[row].height = 32


def _widths(ws, widths: list[float]) -> None:
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w


def _number(cell, value: float | None) -> None:
    if value is None:
        cell.value = "–"
        cell.font = Font(color="9CA3AF")
    else:
        cell.value = value
        cell.number_format = "#,##0" if abs(value) >= 1000 else "#,##0.0" if abs(value) >= 10 else "#,##0.00#"
    cell.alignment = Alignment(horizontal="right")


def build(cmp: dict, org_name: str, generated_by: str, generated_at: str) -> bytes:
    companies, kpis, fy = cmp["companies"], cmp["kpis"], cmp["fy"]
    wb = Workbook()

    # ---- sheet 1: the comparison ----
    ws = wb.active
    ws.title = "Comparison"
    ws["A1"] = f"Peer benchmarking, {fy}"
    ws["A1"].font = Font(bold=True, size=14)
    ws["A2"] = f"{org_name}. Downloaded by {generated_by} on {generated_at[:10]}. Figures marked 'needs a check' or 'not found' are left blank and are not ranked."
    ws["A2"].font = Font(color="6B7280")
    names = [c["name"] + (" (you)" if c["own"] else "") for c in companies]
    _header(ws, 4, ["KPI", "Unit", "Direction", *names, "Peer median (without you)", "Your rank"])
    r = 5
    for kind, title in (("derived", "Comparable ratios, calculated from the published figures"), ("extracted", "Published figures, read from the reports")):
        ws.cell(row=r, column=1, value=title).font = Font(bold=True, color="374151")
        for c in range(1, len(companies) + 6):
            ws.cell(row=r, column=c).fill = SECTION
        r += 1
        for k in (k for k in kpis if k["type"] == kind):
            st = k.get("stats") or {}
            ws.cell(row=r, column=1, value=k["label"])
            ws.cell(row=r, column=2, value=k["unit"] or "number")
            ws.cell(row=r, column=3, value=BETTER[k.get("better")])
            for i, c in enumerate(companies):
                cell = ws.cell(row=r, column=4 + i)
                _number(cell, _value(c, k))
                if c["own"]:
                    cell.fill = OWN
                if (st.get("best") or {}).get("company_id") == c["id"] and (st.get("n") or 0) >= 2:
                    cell.font = BEST
            _number(ws.cell(row=r, column=4 + len(companies)), st.get("median"))
            rank = ws.cell(row=r, column=5 + len(companies), value=f"{st['own_rank']} of {st['n']}" if st.get("own_rank") else "–")
            rank.alignment = Alignment(horizontal="right")
            for c in range(1, len(companies) + 6):
                ws.cell(row=r, column=c).border = THIN
            r += 1
    ws.freeze_panes = "D5"
    _widths(ws, [38, 20, 18, *[18] * len(companies), 18, 12])

    # ---- sheet 2: change from the previous year ----
    wc = wb.create_sheet("Change from last year")
    wc["A1"] = "Change from the previous year"
    wc["A1"].font = Font(bold=True, size=14)
    wc["A2"] = ("Shown only where both years exist: the report's own previous-year column, or the same company's report for the year before. "
                "Percentages change in points; everything else in percent. Nothing is estimated.")
    wc["A2"].font = Font(color="6B7280")
    titles = ["KPI", "Unit", "Direction"]
    for n in names:
        titles += [f"{n}: previous year", f"{n}: change"]
    _header(wc, 4, titles)
    r = 5
    for k in kpis:
        if not any(k["id"] in (c.get("changes") or {}) for c in companies):
            continue
        wc.cell(row=r, column=1, value=k["label"])
        wc.cell(row=r, column=2, value=k["unit"] or "number")
        wc.cell(row=r, column=3, value=BETTER[k.get("better")])
        for i, c in enumerate(companies):
            ch = (c.get("changes") or {}).get(k["id"])
            _number(wc.cell(row=r, column=4 + 2 * i), ch["previous"] if ch else None)
            cell = wc.cell(row=r, column=5 + 2 * i)
            cell.alignment = Alignment(horizontal="right")
            if not ch or (ch["pct"] is None and ch["points"] is None):
                cell.value = "–"
                cell.font = Font(color="9CA3AF")
            else:
                move = ch["points"] if ch["pct"] is None else ch["pct"]
                cell.value = f"{move:+.1f}{' pts' if ch['pct'] is None else '%'}"
                good = k.get("better") and move != 0 and ((move < 0) == (k["better"] == "low"))
                cell.font = Font(color="15803D" if good else "B91C1C" if k.get("better") and move != 0 else "374151")
        r += 1
    wc.freeze_panes = "D5"
    _widths(wc, [38, 20, 18, *[19] * (2 * len(companies))])

    # ---- sheet 3: where every peer figure came from ----
    wsrc = wb.create_sheet("Sources")
    _header(wsrc, 1, ["Company", "KPI", "As printed", "Unit printed", "Used in comparison", "Unit", "Status", "Document", "Page",
                      "Row", "Column", "Previous year (as printed)", "Reviewed by", "Reason or note"])
    r = 2
    labels = {k["id"]: k for k in kpis if k["type"] == "extracted"}
    for c in companies:
        for kid, k in labels.items():
            v = c["values"].get(kid)
            if not v:
                continue
            src = v.get("source") or {}
            row = [c["name"] + (" (you)" if c["own"] else ""), k["label"], v.get("text") or "", v.get("unit_text") or "",
                   v.get("canonical") if v.get("status") in USABLE else None, k["unit"], STATUS.get(v.get("status"), v.get("status") or ""),
                   "SustainRepo data" if c["own"] else (c.get("doc_title") or ""), src.get("page") or "", v.get("label") or "", v.get("header") or "",
                   (v.get("previous") or {}).get("text") or "", v.get("reviewed_by") or "", v.get("reason") or v.get("note") or ""]
            for i, val in enumerate(row, start=1):
                wsrc.cell(row=r, column=i, value=val)
            r += 1
    wsrc.freeze_panes = "A2"
    wsrc.auto_filter.ref = f"A1:N{max(r - 1, 1)}"
    _widths(wsrc, [24, 34, 18, 16, 18, 18, 22, 34, 8, 34, 22, 22, 24, 44])

    # ---- sheet 4: method ----
    wm = wb.create_sheet("Method")
    lines = [
        ("How to read this workbook", True),
        ("Published figures are read from each company's own report and matched to the page they are printed on.", False),
        ("Ratios are calculated by SustainRepo from those published figures, the same way for every company.", False),
        ("Totals are not ranked because they depend on company size. Ratios and rates are ranked.", False),
        ("The peer median is taken over the peers only; your own figure never moves it.", False),
        ("A figure that needs a check or was not found is left blank and takes no part in rankings.", False),
        ("", False), ("Formulas", True),
        *[(f"{k['label']} ({k['unit']}): {k.get('formula', '')}", False) for k in kpis if k["type"] == "derived"],
        ("", False), ("Where each published figure is taken from", True),
        *[(f"{k['label']}: {k.get('where', '')}", False) for k in kpis if k["type"] == "extracted"],
    ]
    for i, (text, bold) in enumerate(lines, start=1):
        cell = wm.cell(row=i, column=1, value=text)
        cell.font = Font(bold=bold, size=12 if bold else 11)
        cell.alignment = Alignment(wrap_text=True, vertical="top")
    wm.column_dimensions["A"].width = 130

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
