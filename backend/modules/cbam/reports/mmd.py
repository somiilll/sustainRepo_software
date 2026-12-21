"""Monitoring methodology document (MMD) template, pre-filled from installation data.

Section structure follows the monitoring-methodology documentation that operators keep under the CBAM methodology
rules (Impl. Reg. (EU) 2025/2547). It is a working draft for the operator and verifier, not an official form.
"""
import io

from docx import Document
from docx.shared import Pt, RGBColor

GREEN = RGBColor(0x14, 0x53, 0x2D)
TODO = "[To be completed by the operator]"


def _h(doc, text: str, level: int = 1):
    h = doc.add_heading(text, level=level)
    for r in h.runs:
        r.font.color.rgb = GREEN


BASIS_LABEL = {"own": "Own production (actual)", "default": "CBAM default value", "verified": "Supplier data (verified)"}


def _num(v: float) -> str:
    return f"{v:,.0f}" if abs(v) >= 1000 else f"{v:.4g}"


def _table(doc, headers: list[str], rows: list[list]):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Light Grid Accent 1"
    for c, h in zip(t.rows[0].cells, headers):
        c.text = h
    for r in rows:
        cells = t.add_row().cells
        for c, v in zip(cells, r):
            c.text = "" if v is None else _num(v) if isinstance(v, (int, float)) else str(v)
    if not rows:
        t.add_row().cells[0].text = TODO
    doc.add_paragraph()


CONTROLS = [
    "Mass check: the mass of precursors and raw materials is compared with the output of each process.",
    "Allocation check: shares of an input split between processes must add up to 100%.",
    "Completeness check: every input and output used in a calculation needs a quantity; missing items are listed in Results.",
    "Attribution check: attributed emissions below zero are floored at zero and flagged.",
    "Audit trail: activity logs keep who created and last changed each entry and when.",
    "Verifier access: the verifier gets a read-only link to the report, calculation trace and evidence.",
]


def _el_source(p: dict, counts) -> str:
    known = {"grid": "Grid factor (Annex II of 2025/2621)", "own": "Own generation", "ppa": "Power purchase agreement", "private": "Private supplier"}.get(p.get("el_source"))
    if not p.get("el_mwh"):
        return "No electricity used"
    if known and p.get("ef_el"):
        return known
    return known or ("Not required (indirect emissions are out of scope)" if not counts else TODO)


def _goods_label(io: dict, products: dict) -> str:
    p = products.get(io.get("product_id"), {})
    return f"{p.get('name') or io.get('product_id')} ({p.get('cn_code') or '–'})"


def _activity_rows(inst: dict) -> list[list]:
    products = {p["id"]: p for p in inst.get("products", [])}
    logs = {l["key"]: l for l in inst.get("activity_logs") or []}
    rows = []
    for p in inst.get("processes", []):
        for o in p.get("outputs") or []:
            if o.get("type") not in ("intermediate_product", "precursor_product", "final_product") or o.get("quantity") in (None, ""):
                continue
            log = logs.get(f"row:{o['id']}")
            how = f"{log['frequency'].capitalize()} activity log" if log else "Stock-based (purchases, sales and stock change)" if o.get("stock") else "Annual figure entered in Activity Data"
            rows.append([p.get("name"), _goods_label(o, products), f"{o['quantity']} {o.get('unit') or 't'}", how])
    return rows


def _data_flow(inst: dict) -> list[list]:
    streams = inst.get("source_streams") or []
    logs = inst.get("activity_logs") or []
    freq = ", ".join(sorted({l["frequency"] for l in logs})) or "annual totals"
    rows = [["Fuel quantities", "SustainRepo GHG emission records" if any(s.get("source") == "sustainrepo-ghg" for s in streams) else "Activity Data (manual entry)", "Direct emissions"],
            ["Electricity and heat", "Activity Data and GHG emission records", "Indirect and attributed emissions"],
            ["Production, raw material and precursor quantities", f"Activity Data ({freq})", "Activity level, mass balance, SEE and SEFA"],
            ["Emission factors, NCV and default values", "SustainRepo reference data (fuel database, grid factors, CBAM default values) and operator-entered values", "Emission calculations"]]
    if inst.get("precursors"):
        rows.append(["Purchased precursors", "Supplier data (verified) or CBAM default values", "Precursor emissions"])
    return rows


def _data_gaps(inst: dict, res: dict) -> list[str]:
    found = [w for p in res.get("processes", []) for w in (p.get("warnings") or [])]
    found += [f"{p.get('name')}: {w}" for p in inst.get("processes", []) for w in (p.get("model_warnings") or [])]
    found += [f"{p.get('name')}: free allocation (SEFA) is incomplete" for p in res.get("processes", []) if p.get("sefa_incomplete")]
    return list(dict.fromkeys(found))


def build(inst: dict, res: dict, verification: dict, facility: dict) -> bytes:
    doc = Document()
    doc.styles["Normal"].font.name = "Arial"
    doc.styles["Normal"].font.size = Pt(10)
    title = doc.add_heading(f"Monitoring methodology document – {inst['name']}", 0)
    for r in title.runs:
        r.font.color.rgb = GREEN
    doc.add_paragraph(f"Reporting period: {res['reporting_year']} · Country: {inst.get('country') or TODO} · "
                      f"Generated by SustainRepo CBAM add-on (draft for operator and verifier review).")

    names = {p["id"]: p.get("name") for p in inst.get("processes", [])}

    _h(doc, "1. Installation and operator")
    _table(doc, ["Item", "Value"], [["Installation name", inst["name"]], *([["Production route", inst["route_name"]]] if inst.get("route_name") else []),
                                    ["Country", inst.get("country") or TODO], ["Address", facility.get("full_address") or TODO],
                                    ["Operator contact", facility.get("contact") or TODO], ["Reporting period", str(res["reporting_year"])]])

    _h(doc, "2. Installation boundaries and production processes")
    doc.add_paragraph("Describe the system boundaries of each production process, including excluded downstream steps "
                      "(e.g. for steel: plating, cutting, welding, finishing outside the boundary; rolling, reheating, coating "
                      "and galvanising stay inside).")
    _table(doc, ["Process", "CN code", "Sector", "Route", "Activity level (t)", "Indirect in scope"],
           [[p.get("name"), p.get("cn_code"), p.get("sector"), next((x.get("route") for x in inst.get("processes", [])
                                                                       if x["id"] == p["process_id"]), ""),
             p.get("activity_level_t"), "Not applicable" if p.get("utility") else "Yes" if p.get("indirect_in_scope") else "No (Annex II)"] for p in res["processes"]])

    _h(doc, "3. Source streams and emission sources")
    doc.add_paragraph("Monitoring approach per source stream (calculation-based: activity data x NCV x EF x OF), the data "
                      "source for each parameter and the tier / default value used.")
    _table(doc, ["Source stream", "Process", "Type", "Unit", "NCV (TJ/unit)", "EF (tCO2/TJ)", "OF", "Data source"],
           [[s.get("name"), names.get(s.get("process_id"), s.get("process_id")), s.get("kind"), s.get("unit"), s.get("ncv"), s.get("ef"), s.get("of"),
             "SustainRepo GHG logs" if s.get("source") == "sustainrepo-ghg" else (s.get("ef_source") or s.get("source") or TODO)]
            for s in inst.get("source_streams", [])])

    _h(doc, "4. Measurable heat and waste gases")
    _table(doc, ["Process", "Heat imported (TJ)", "EF heat import", "Heat exported (TJ)", "Waste gas imported (TJ)", "Waste gas exported (TJ)"],
           [[p.get("name"), p.get("heat_imp_tj"), p.get("ef_heat_imp"), p.get("heat_exp_tj"), p.get("wg_imp_tj"), p.get("wg_exp_tj")]
            for p in inst.get("processes", [])])

    _h(doc, "5. Electricity")
    doc.add_paragraph("Indirect emissions from electricity count in the embedded emissions of cement and fertilisers. For iron and steel, aluminium and hydrogen "
                      "(Annex II goods) they do not count. The electricity is still monitored and reported for information.")
    in_scope = {p["process_id"]: p.get("indirect_in_scope") for p in res["processes"]}
    utility = {p["process_id"] for p in res["processes"] if p.get("utility")}
    _table(doc, ["Process", "Method", "Electricity (MWh)", "EF (tCO2e/MWh)", "EF source", "Counts in embedded emissions"],
           [[p.get("name"), "Process Level Monitoring" if p.get("el_method", "submetering") == "submetering"
             else f"Installation Level Monitoring ({p.get('el_alloc_basis') or 'production share'}: {p.get('el_alloc_share')})",
             p.get("el_mwh"), p.get("ef_el") if p.get("el_mwh") else "–", _el_source(p, in_scope.get(p["id"])),
             "Not applicable (no CBAM good)" if p["id"] in utility else "Yes" if in_scope.get(p["id"]) else "No (Annex II good)"]
            for p in inst.get("processes", [])])

    _h(doc, "6. Precursors")
    _table(doc, ["Precursor", "CN code", "Supplier", "Country", "Mass consumed (t)", "Basis", "Evidence"],
           [[p.get("name"), p.get("cn_code"), p.get("supplier"), p.get("country"), p.get("mass_t"), BASIS_LABEL.get(p.get("basis"), p.get("basis")), p.get("evidence")]
            for p in inst.get("precursors", [])])

    _h(doc, "7. Activity level and attribution")
    doc.add_paragraph("Activity level counts goods leaving the process boundary that are sold or used as a precursor in another "
                      "process; scrap and rejects are excluded. Quantities below are the figures entered in SustainRepo Activity Data.")
    _table(doc, ["Process", "Goods (CN code)", "Quantity", "How the quantity is recorded"], _activity_rows(inst))

    _h(doc, "8. Data flow, control activities and data gaps")
    doc.add_paragraph("Data flow from the data sources to this report:")
    _table(doc, ["Data", "Recorded in", "Used for"], _data_flow(inst))
    doc.add_paragraph("Control activities built into SustainRepo:")
    for line in CONTROLS:
        doc.add_paragraph(line, style="List Bullet")
    doc.add_paragraph("Data gaps found in this installation (a conservative estimate is used and documented; an unknown biomass fraction is taken as zero):")
    gaps = _data_gaps(inst, res)
    for line in gaps or ["No gaps found by the automatic checks."]:
        doc.add_paragraph(line, style="List Bullet")

    _h(doc, "9. Verification arrangements")
    sv = verification.get("site_visit") or {}
    _table(doc, ["Item", "Value"], [["Verifier", verification.get("verifier_body") or TODO],
                                    ["Accreditation no. / expiry", f"{verification.get('accreditation_no') or TODO} / {verification.get('accreditation_expiry') or TODO}"],
                                    ["Lead auditor", verification.get("lead_auditor") or TODO],
                                    ["Independent reviewer", verification.get("independent_reviewer") or TODO],
                                    ["Site visit", f"{sv.get('type') or TODO}{' - ' + sv['condition'] if sv.get('condition') else ''}"],
                                    ["Report language", verification.get("report_language") or "English"]])
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
