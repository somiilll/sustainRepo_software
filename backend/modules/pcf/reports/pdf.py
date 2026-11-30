"""ISO 14067-style PCF report (PDF): goal & scope, results by stage, GHG split, data quality, inventory, sources."""
import io
from datetime import date

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

BRAND = colors.HexColor("#14532d")
MINT = colors.HexColor("#dcfce7")
LINE = colors.HexColor("#e5e7eb")
SOFT = colors.HexColor("#64748b")
SECTION_LABEL = {"components": "Materials & components", "manufacturing": "Manufacturing", "distribution": "Distribution",
                 "use": "Use phase", "eol": "End of life"}


def _n(v, d=3):
    return "–" if v is None else f"{v:,.{d}f}"


def _table(rows, widths, head=True, zebra=True):
    t = Table(rows, colWidths=widths, repeatRows=1 if head else 0)
    style = [("FONT", (0, 0), (-1, -1), "Helvetica", 8), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
             ("LINEBELOW", (0, 0), (-1, -1), 0.3, LINE), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if head:
        style += [("BACKGROUND", (0, 0), (-1, 0), BRAND), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8)]
    if zebra:
        for i in range(1 if head else 0, len(rows)):
            if i % 2 == 0:
                style.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#f8faf9")))
    t.setStyle(TableStyle(style))
    return t


def build(p: dict, r: dict, st: dict, fac: dict | None) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=f"PCF report – {p['name']}", author="SustainRepo")
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Heading1"], fontSize=17, textColor=BRAND, spaceAfter=2)
    h2 = ParagraphStyle("h2", parent=ss["Heading2"], fontSize=11.5, textColor=BRAND, spaceBefore=10, spaceAfter=4)
    body = ParagraphStyle("b", parent=ss["BodyText"], fontSize=8.5, leading=11.5)
    small = ParagraphStyle("s", parent=body, fontSize=7.5, textColor=SOFT, leading=10)
    unit = "piece" if r["declared_unit"] == "piece" else "kg"
    W = doc.width
    el = [Paragraph("Product Carbon Footprint report", small), Paragraph(p["name"], h1),
          Paragraph(f"{p.get('sku') or ''} · ISO 14067:2018 · {st.get('gwp_set')} · generated {date.today():%d %b %Y} · status {p.get('status', 'Draft')}"
                    + (f" · verified by {p['verifier']}" if p.get("verifier") else ""), small), Spacer(1, 6)]

    g = r["ghg"]
    kpis = [["PCF (excl. biogenic)", "Carbon intensity", "Primary data share", "Data quality (DQR)"],
            [f"{_n(g['pcf_excl_biogenic'])} kgCO₂e / {unit}", f"{_n(r['intensity_per_kg'])} kgCO₂e/kg",
             f"{r['primary_data_share'] * 100:.0f} %", f"{_n((r['dqr'] or {}).get('overall'), 2)} – {(r['dqr'] or {}).get('rating', 'n/a')}"]]
    t = Table(kpis, colWidths=[W / 4] * 4)
    t.setStyle(TableStyle([("FONT", (0, 0), (-1, 0), "Helvetica", 7.5), ("TEXTCOLOR", (0, 0), (-1, 0), SOFT),
                           ("FONT", (0, 1), (-1, 1), "Helvetica-Bold", 11), ("BACKGROUND", (0, 0), (-1, -1), MINT),
                           ("BOX", (0, 0), (-1, -1), 0.5, BRAND), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    el.append(t)

    el.append(Paragraph("1. Goal and scope", h2))
    scope = [["Declared unit", f"1 {unit}" + (f" ({_n(r['unit_weight_kg'])} kg)" if unit == "piece" else "")],
             ["System boundary", r["boundary"].replace("-", " ").capitalize()],
             ["Reference period", f"1 Jan – 31 Dec {r['reference_year']}"],
             ["Manufacturing site", f"{(fac or {}).get('name', '')} {p.get('manufacturing_location', '')}".strip()],
             ["Allocation", p.get("allocation_method") or "Not required (single product) / per-line allocation share"],
             ["Cut-off criterion", f"Lines below {r['cut_off']['threshold_pct']:g} % are flagged; none excluded "
                                   f"({r['cut_off']['lines_below']} lines, {r['cut_off']['share_below'] * 100:.2f} % of total)"],
             ["Recycling approach", "Cut-off (recycled content): no credits for end-of-life recycling"],
             ["PCR", p.get("pcr") or "None applied"]]
    el.append(_table([[Paragraph(f"<b>{a}</b>", body), Paragraph(str(b), body)] for a, b in scope], [W * 0.28, W * 0.72], head=False))

    el.append(Paragraph("2. Results by life-cycle stage", h2))
    rows = [["Stage", f"kgCO₂e / {unit}", "Share", "In boundary"]]
    for s in r["stages"]:
        rows.append([s["label"], _n(s["co2e"], 4), f"{s['share'] * 100:.1f} %", "yes" if s["in_boundary"] else "no"])
    rows.append(["Total", _n(r["total"], 4), "100 %", ""])
    tt = _table(rows, [W * 0.45, W * 0.2, W * 0.15, W * 0.2])
    tt.setStyle(TableStyle([("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 8)]))
    el.append(tt)

    el.append(Paragraph("3. GHG emissions and removals reported separately (ISO 14067 §7.2)", h2))
    rows = [["Item", "Value"], ["Fossil GHG emissions", f"{_n(g['fossil'], 4)} kgCO₂e"], ["Direct land-use change (dLUC)", f"{_n(g['dluc'], 4)} kgCO₂e"],
            ["Biogenic CO₂ removals (carbon stored in product/packaging)", f"{_n(g['biogenic_removals'], 4)} kgCO₂"],
            ["Biogenic CO₂ emissions", f"{_n(g['biogenic_emissions'], 4)} kgCO₂"], ["Aircraft emissions", f"{_n(g['aircraft'], 4)} kgCO₂e"],
            ["PCF including biogenic", f"{_n(g['pcf_incl_biogenic'], 4)} kgCO₂e"]]
    el.append(_table(rows, [W * 0.65, W * 0.35]))

    el.append(Paragraph("4. Data quality", h2))
    d = r["dqr"] or {}
    el.append(Paragraph(f"Emission-weighted data quality ratings on the PACT scale (1 = best, 3 = worst): technological {_n(d.get('te'), 2)}, "
                        f"geographical {_n(d.get('ge'), 2)}, temporal {_n(d.get('ti'), 2)}; overall {_n(d.get('overall'), 2)} ({d.get('rating', 'n/a')}). "
                        f"Primary data share (cradle-to-gate): {r['primary_data_share'] * 100:.1f} %.", body))
    if r["warnings"]:
        el.append(Spacer(1, 4))
        el.append(Paragraph("<b>Open points</b><br/>" + "<br/>".join(f"• {w}" for w in r["warnings"]), body))

    el.append(Paragraph("5. Inventory", h2))
    rows = [["Section", "Item", "Factor", "kgCO₂e", "Share", "DQR"]]
    for l in sorted(r["lines"], key=lambda x: (list(SECTION_LABEL).index(x["section"]), -x["co2e"])):
        rows.append([SECTION_LABEL[l["section"]], Paragraph(l["name"] + (" <font color='#94a3b8'>(outside boundary)</font>" if l["excluded"] else ""), body),
                     Paragraph(((l["ef"] or {}).get("name") or "–")[:70], small), _n(l["co2e"], 4), f"{l['share'] * 100:.1f} %",
                     _n((l["dq"] or {}).get("score"), 2)])
    el.append(_table(rows, [W * 0.16, W * 0.3, W * 0.28, W * 0.1, W * 0.08, W * 0.08]))

    el.append(Paragraph("6. Emission factor sources", h2))
    seen, rows = set(), [["Factor", "Value", "Source", "Quality"]]
    for l in r["lines"]:
        ef = l["ef"] or {}
        k = (ef.get("name"), ef.get("co2e"))
        if ef and k not in seen:
            seen.add(k)
            rows.append([Paragraph(ef.get("name") or "", small), f"{ef.get('co2e', 0):.4g} /{ef.get('unit', '')}", Paragraph(ef.get("source") or "", small), ef.get("quality") or ""])
    el.append(_table(rows, [W * 0.32, W * 0.13, W * 0.43, W * 0.12]))
    el.append(Spacer(1, 8))
    el.append(Paragraph("Factors marked 'indicative' are rounded public averages and should be replaced with supplier-specific or licensed data "
                        "before external communication. This report is a calculation record, not a verification statement.", small))
    doc.build(el)
    return buf.getvalue()
