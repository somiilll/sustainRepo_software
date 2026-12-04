"""Materiality assessment report (PDF): cover, executive summary, matrix, results ledger, scoring detail, stakeholders, scope."""
from __future__ import annotations

import io
import re
from datetime import datetime

from reportlab.graphics.shapes import Circle, Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from . import narrative as nar
from ..reference import scales as scale_ref
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Frame, KeepTogether, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle)

ASSET_LOGO = str(__import__("pathlib").Path(__file__).resolve().parents[1] / "assets" / "sustainrepo-logo.png")
GREEN, DARK, MINT, INK, SOFT, LINE = (colors.HexColor(c) for c in ("#14532d", "#0f2e22", "#dcfce7", "#1f2937", "#64748b", "#e5e7eb"))
RED, AMBER, BLUE, PURPLE, GREY = (colors.HexColor(c) for c in ("#dc2626", "#f59e0b", "#2563eb", "#7c3aed", "#94a3b8"))
W, H = A4
CONTENT_W = W - 36 * mm

ST = {
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=30, leading=34, textColor=colors.white),
    "sub": ParagraphStyle("sub", fontName="Helvetica", fontSize=13, leading=17, textColor=colors.HexColor("#d1fae5")),
    "h1": ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=DARK, spaceBefore=4, spaceAfter=6),
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=11.5, leading=15, textColor=GREEN, spaceBefore=10, spaceAfter=4, keepWithNext=1),
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=9.5, leading=14, textColor=INK, alignment=TA_LEFT),
    "small": ParagraphStyle("small", fontName="Helvetica", fontSize=8, leading=11, textColor=SOFT),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=8.5, leading=11, textColor=INK),
    "cellb": ParagraphStyle("cellb", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=INK),
    "hdr": ParagraphStyle("hdr", fontName="Helvetica-Bold", fontSize=7.8, leading=9.5, textColor=colors.white),
    "kpi_n": ParagraphStyle("kpi_n", fontName="Helvetica-Bold", fontSize=22, leading=24, textColor=DARK),
    "kpi_l": ParagraphStyle("kpi_l", fontName="Helvetica-Bold", fontSize=7, leading=9, textColor=SOFT),
}


def P(t, s="body"):
    return Paragraph(t, ST[s])


def PX(t, s="body"):
    """Paragraph for generated narrative: bare ampersands (e.g. in topic names) are escaped, <b>/<i> tags are kept."""
    return Paragraph(re.sub(r"&(?!(amp|lt|gt|nbsp|#\d+);)", "&amp;", t), ST[s])


def _esc(t) -> str:
    return str(t).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _chip(text: str, bg, fg=colors.white) -> Table:
    t = Table([[Paragraph(f"<font color='{fg.hexval()}' size='7'><b>{_esc(text)}</b></font>", ST["cell"])]])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), bg), ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                           ("TOPPADDING", (0, 0), (-1, -1), 1.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5), ("ROUNDEDCORNERS", [6, 6, 6, 6])]))
    return t


def _kpi(label: str, value, accent) -> Table:
    t = Table([[P(str(value), "kpi_n")], [P(label.upper(), "kpi_l")]], colWidths=[(CONTENT_W - 15 * mm) / 4])
    t.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, LINE), ("LINEABOVE", (0, 0), (-1, 0), 3, accent), ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (0, 0), 8), ("BOTTOMPADDING", (0, -1), (-1, -1), 8)]))
    return t


# ---------------------------------------------------------------- matrix drawing
import math as _math

THEME_HEX = {"Environment": "#10b981", "Social": "#3b82f6", "Governance": "#8b5cf6", "Economic": "#f59e0b", "Custom": "#64748b"}
THEME_LETTER = {"Environment": "E", "Social": "S", "Governance": "G", "Economic": "Ec", "Custom": "X"}
THEME_ORDER = ["Environment", "Social", "Governance", "Economic", "Custom"]


def _theme(r: dict) -> str:
    return r.get("theme") if r.get("theme") in THEME_ORDER else "Custom"


def topic_codes(rows: list[dict]) -> dict[str, str]:
    """Same short codes as the app (E1, S2, G1 ...): numbered inside the theme by GRI number. An ESRS topic keeps its own code."""
    def key(r):
        fam = str(r.get("family") or "zz")
        return ([int(p) if p.isdigit() else 0 for p in re.split(r"[.-]", fam)], r["name"])

    out: dict[str, str] = {}
    for th in THEME_ORDER:
        for i, r in enumerate(sorted((r for r in rows if _theme(r) == th), key=key), 1):
            out[r["topic_id"]] = f"{THEME_LETTER[th]}{i}"
    for r in rows:
        if r.get("esrs_code"):
            out[r["topic_id"]] = r["esrs_code"]
    return out


def matrix(a: dict, rows: list[dict], size: float | None = None, codes: dict | None = None) -> Drawing:
    dbl = a["type"] == "double"
    fin = a["type"] == "financial"
    codes = codes or topic_codes(rows)
    size = size or (112 * mm if len(rows) <= 10 else 98 * mm)  # a long legend needs the room, so the radar still fits under it
    xk, yk = ("financial", "impact") if dbl else ("x", "y")
    if fin:
        xt, yt = a["settings"]["financial_threshold"], a["settings"]["financial_threshold"]
        xl, yl = "Likelihood  →", "Magnitude of financial effect  →"
    else:
        xt, yt = (a["settings"]["financial_threshold"], a["settings"]["impact_threshold"]) if dbl else (a["settings"]["x_threshold"], a["settings"]["y_threshold"])
        xl, yl = ("Financial materiality  →", "Impact materiality  →") if dbl else ("Importance to the business  →", "Importance to stakeholders  →")
    left, bottom, top, right = 40, 36, 22, 14
    pw, ph = size, size * 0.84
    d = Drawing(pw + left + right, ph + bottom + top)
    d.hAlign = "CENTER"
    ZONE, ZONE_LINE = colors.HexColor("#e3f5ea"), colors.HexColor("#bfe6cd")

    def px(v): return left + (min(5.0, max(1.0, v)) - 1) / 4 * pw  # scores can be below 1 (magnitude x likelihood / 5): keep the dot on the chart
    def py(v): return bottom + (min(5.0, max(1.0, v)) - 1) / 4 * ph

    d.add(Rect(0.5, 0.5, pw + left + right - 1, ph + bottom + top - 1, rx=7, ry=7, fillColor=colors.white, strokeColor=LINE, strokeWidth=0.8))
    d.add(Rect(left, bottom, pw, ph, fillColor=colors.HexColor("#f8faf9"), strokeColor=None))
    if fin:  # material = magnitude x likelihood / 5 above the cut-off: the area above a curve
        thr = a["settings"]["financial_threshold"]
        poly = []
        for v in range(0, 81):
            xv = min(v / 20 + max(thr, 1.0), 5.0)
            poly += [px(xv), py(min(5.0, 5 * thr / xv))]
        poly += [left + pw, bottom + ph, px(max(thr, 1.0)), bottom + ph]
        d.add(Polygon(poly, fillColor=ZONE, strokeColor=GREEN, strokeWidth=0.9, strokeDashArray=[4, 3]))
    elif dbl:  # material = above the impact cut-off OR right of the financial cut-off (an L-shape)
        d.add(Rect(px(xt), bottom, left + pw - px(xt), ph, fillColor=ZONE, strokeColor=None))
        d.add(Rect(left, py(yt), pw, bottom + ph - py(yt), fillColor=ZONE, strokeColor=None))
    else:
        d.add(Rect(px(xt), py(yt), left + pw - px(xt), bottom + ph - py(yt), fillColor=ZONE, strokeColor=None))
    for v in range(1, 6):
        d.add(Line(px(v), bottom, px(v), bottom + ph, strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.4))
        d.add(Line(left, py(v), left + pw, py(v), strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.4))
        d.add(String(px(v), bottom - 11, str(v), fontName="Helvetica", fontSize=7, fillColor=SOFT, textAnchor="middle"))
        d.add(String(left - 7, py(v) - 2.5, str(v), fontName="Helvetica", fontSize=7, fillColor=SOFT, textAnchor="end"))
    d.add(Rect(left, bottom, pw, ph, fillColor=None, strokeColor=colors.HexColor("#cbd5e1"), strokeWidth=0.8))
    if not fin:
        d.add(Line(px(xt), bottom, px(xt), bottom + ph, strokeColor=GREEN, strokeDashArray=[4, 3], strokeWidth=0.9))
        d.add(Line(left, py(yt), left + pw, py(yt), strokeColor=GREEN, strokeDashArray=[4, 3], strokeWidth=0.9))
        d.add(String(px(xt) + 3, bottom + ph + 5, f"cut-off {xt:g}", fontName="Helvetica-Oblique", fontSize=6.5, fillColor=GREEN))
        d.add(String(left + pw + 1, py(yt) + 3, f"{yt:g}", fontName="Helvetica-Oblique", fontSize=6.5, fillColor=GREEN, textAnchor="end"))
    d.add(String(left + pw - 4, bottom + ph - 11, "MATERIAL", fontName="Helvetica-Bold", fontSize=7.5, fillColor=GREEN, textAnchor="end"))
    d.add(String(left + pw / 2, 7, xl, fontName="Helvetica-Bold", fontSize=8, fillColor=INK, textAnchor="middle"))
    d.add(String(left - 30, bottom + ph + 8, yl, fontName="Helvetica-Bold", fontSize=8, fillColor=INK, textAnchor="start"))

    # bubbles: theme colour, filled when material and hollow when not, amber ring = judgement override; overlapping ones are nudged apart
    placed: list[tuple[float, float]] = []
    for r in sorted((r for r in rows if r["complete"]), key=lambda r: r["rank"]):
        xv, yv = r.get(xk), r.get(yk)
        x, y = px(xv if xv is not None else 1), py(yv if yv is not None else 1)
        for k in range(24):
            ang, rad = k * 2.4, 0 if k == 0 else 7 + 2.2 * (k // 6)
            cx, cy = x + rad * _math.cos(ang), y + rad * _math.sin(ang)
            if all((cx - qx) ** 2 + (cy - qy) ** 2 > 15.5 ** 2 for qx, qy in placed):
                break
        cx, cy = min(max(cx, left + 8), left + pw - 8), min(max(cy, bottom + 8), bottom + ph - 8)
        placed.append((cx, cy))
        col = colors.HexColor(THEME_HEX[_theme(r)])
        if r["overridden"]:
            d.add(Circle(cx, cy, 9.6, fillColor=None, strokeColor=AMBER, strokeWidth=1.8))
        d.add(Circle(cx, cy, 7.6, fillColor=col if r["material"] else colors.white, strokeColor=col if not r["material"] else colors.white, strokeWidth=1.4 if not r["material"] else 1))
        code = codes.get(r["topic_id"], "?")
        d.add(String(cx, cy - 2.4, code, fontName="Helvetica-Bold", fontSize=6.2 if len(code) > 2 else 7, fillColor=colors.white if r["material"] else colors.HexColor("#334155"), textAnchor="middle"))
    return d


def matrix_legend(rows: list[dict], codes: dict | None = None) -> Table:
    """Key under the matrix: what every code stands for, grouped by theme, with material topics in bold."""
    codes = codes or topic_codes(rows)
    cells = []
    for th in THEME_ORDER:
        for r in sorted((r for r in rows if _theme(r) == th and r["complete"]), key=lambda r: (not r["material"], codes.get(r["topic_id"], ""))):
            col = THEME_HEX[th]
            nm = _esc(r["name"] if len(r["name"]) <= 34 else r["name"][:33] + "…")
            cells.append(P(f"<font color='{col}'><b>●</b></font> <b>{codes.get(r['topic_id'], '')}</b>&nbsp; " + (f"<b>{nm}</b>" if r["material"] else f"<font color='#64748b'>{nm}</font>"), "small"))
    if not cells:
        return Table([[""]])
    half = (len(cells) + 1) // 2
    data = [[cells[i], cells[i + half] if i + half < len(cells) else ""] for i in range(half)]
    t = Table(data, colWidths=[CONTENT_W / 2] * 2)
    t.setStyle(TableStyle([("TOPPADDING", (0, 0), (-1, -1), 1.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.2), ("LEFTPADDING", (0, 0), (-1, -1), 4), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    return t


def radar(a: dict, rows: list[dict], codes: dict | None = None, limit: int = 10) -> Drawing | None:
    """Score profile of the top topics: one spoke per topic, two series (impact / financial, or stakeholders / business, or magnitude / likelihood)."""
    dbl, fin = a["type"] == "double", a["type"] == "financial"
    codes = codes or topic_codes(rows)
    st = a["settings"]
    if dbl:
        series = [("Impact materiality", "impact", colors.HexColor("#0d9488"), st.get("impact_threshold")), ("Financial materiality", "financial", AMBER, st.get("financial_threshold"))]
    elif fin:
        series = [("Magnitude", "y", BLUE, None), ("Likelihood", "x", AMBER, None)]
    else:
        series = [("Stakeholder importance", "y", BLUE, st.get("y_threshold")), ("Business importance", "x", GREEN, st.get("x_threshold"))]
    pick = sorted((r for r in rows if r["complete"]), key=lambda r: -r["rank"])[:limit]
    pick = sorted(pick, key=lambda r: (THEME_ORDER.index(_theme(r)), codes.get(r["topic_id"], "")))  # same-theme spokes sit together
    n = len(pick)
    if n < 3:
        return None
    W_, H_ = CONTENT_W, 78 * mm
    cx, cy, R = W_ / 2, H_ / 2 + 4, 25 * mm
    d = Drawing(W_, H_)
    d.hAlign = "CENTER"
    d.add(Rect(0.5, 0.5, W_ - 1, H_ - 1, rx=7, ry=7, fillColor=colors.white, strokeColor=LINE, strokeWidth=0.8))

    def pt(i, v):
        ang = _math.pi / 2 - 2 * _math.pi * i / n
        rr = R * min(max(v, 0), 5) / 5
        return cx + rr * _math.cos(ang), cy + rr * _math.sin(ang)

    for ring in range(1, 6):  # rings 1..5
        pts = [c for i in range(n) for c in pt(i, ring)]
        d.add(Polygon(pts, fillColor=colors.HexColor("#f8faf9") if ring == 5 else None, strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.5))
        x_, y_ = pt(0, ring)
        d.add(String(x_ + 2, y_ + 1, str(ring), fontName="Helvetica", fontSize=6, fillColor=GREY))
    for i in range(n):
        x1, y1 = pt(i, 5)
        d.add(Line(cx, cy, x1, y1, strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.5))
    for name, key, col, thr in series:
        if thr:  # the cut-off as a dashed ring in the series colour
            pts = [c for i in range(n) for c in pt(i, thr)]
            d.add(Polygon(pts, fillColor=None, strokeColor=col, strokeWidth=0.8, strokeDashArray=[3, 3]))
    for name, key, col, thr in series:
        vals = [max(float(r.get(key) or 0), 0) for r in pick]
        poly = Polygon([c for i, v in enumerate(vals) for c in pt(i, v)], fillColor=col, strokeColor=col, strokeWidth=1.6)
        poly.fillOpacity = 0.16
        d.add(poly)
        for i, v in enumerate(vals):
            x_, y_ = pt(i, v)
            d.add(Circle(x_, y_, 2.4, fillColor=col, strokeColor=colors.white, strokeWidth=0.7))
    for i, r in enumerate(pick):  # spoke labels: code in the theme colour, then the (shortened) name
        x1, y1 = pt(i, 5.0)
        ang = _math.pi / 2 - 2 * _math.pi * i / n
        lx, ly = cx + (R + 9) * _math.cos(ang), cy + (R + 9) * _math.sin(ang)
        anchor = "middle" if abs(_math.cos(ang)) < 0.2 else ("start" if _math.cos(ang) > 0 else "end")
        nm = r["name"] if len(r["name"]) <= 24 else r["name"][:23] + "…"
        d.add(String(lx, ly + (3 if _math.sin(ang) > 0.5 else -8 if _math.sin(ang) < -0.5 else -2.5), f"{codes.get(r['topic_id'], '')}  {nm}", fontName="Helvetica-Bold" if r["material"] else "Helvetica",
                     fontSize=6.8, fillColor=colors.HexColor(THEME_HEX[_theme(r)]) if r["material"] else SOFT, textAnchor=anchor))
    lx = cx - 120
    for name, key, col, thr in series:
        d.add(Rect(lx, 9, 9, 9, fillColor=col, strokeColor=None, rx=2, ry=2))
        d.add(String(lx + 13, 11, name, fontName="Helvetica", fontSize=7.5, fillColor=INK))
        lx += 52 + len(name) * 3
    if any(s[3] for s in series):
        d.add(String(lx, 11, "- - dashed ring = cut-off", fontName="Helvetica-Oblique", fontSize=7, fillColor=SOFT))
    return d


# ---------------------------------------------------------------- page furniture
class Doc(BaseDocTemplate):
    def __init__(self, buf, org: str, a: dict, org_logo: bytes | None = None):
        super().__init__(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=20 * mm, bottomMargin=18 * mm,
                         title=f"Materiality assessment - {a['name']}", author=org)
        self.org, self.a, self.org_logo = org, a, org_logo
        frame = Frame(self.leftMargin, self.bottomMargin, CONTENT_W, H - self.topMargin - self.bottomMargin, id="f", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
        self.addPageTemplates([PageTemplate(id="cover", frames=[Frame(0, 0, W, H, leftPadding=18 * mm, rightPadding=18 * mm, topPadding=0, bottomPadding=0)], onPage=self._cover),
                               PageTemplate(id="page", frames=[frame], onPage=self._page)])

    def _cover(self, c, doc):
        c.saveState()
        c.setFillColor(DARK)
        c.rect(0, H - 118 * mm, W, 118 * mm, fill=1, stroke=0)
        c.setFillColor(GREEN)
        c.rect(0, H - 121 * mm, W, 3 * mm, fill=1, stroke=0)
        from reportlab.lib.utils import ImageReader

        c.setFillColor(colors.white)
        c.circle(27 * mm, H - 24 * mm, 9.5 * mm, fill=1, stroke=0)
        try:
            c.drawImage(ASSET_LOGO, 18.5 * mm, H - 32.5 * mm, 17 * mm, 17 * mm, mask="auto")
        except Exception:  # noqa: BLE001 - never fail a report over a logo
            pass
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 14)
        c.drawString(40 * mm, H - 26 * mm, "SustainRepo")
        c.setFont("Helvetica", 8.5)
        c.setFillColor(colors.HexColor("#d1fae5"))
        c.drawRightString(W - 18 * mm, H - 40 * mm, f"{self.org}  ·  {self.a['fy']}")
        if self.org_logo:
            try:
                img = ImageReader(io.BytesIO(self.org_logo))
                iw, ih = img.getSize()
                bw, bh = 34 * mm, 20 * mm
                k = min(bw / iw, bh / ih)
                c.setFillColor(colors.white)
                c.roundRect(W - 18 * mm - bw - 4 * mm, H - 33 * mm, bw + 4 * mm, bh + 6 * mm, 3 * mm, fill=1, stroke=0)
                c.drawImage(img, W - 18 * mm - bw - 2 * mm + (bw - iw * k) / 2, H - 30 * mm + (bh - ih * k) / 2, iw * k, ih * k, mask="auto")
            except Exception:  # noqa: BLE001
                pass
        c.restoreState()

    def _page(self, c, doc):
        c.saveState()
        c.setStrokeColor(LINE)
        c.line(18 * mm, H - 14 * mm, W - 18 * mm, H - 14 * mm)
        c.setFont("Helvetica-Bold", 8)
        c.setFillColor(GREEN)
        c.drawString(18 * mm, H - 11 * mm, "SustainRepo · Materiality assessment")
        c.setFont("Helvetica", 8)
        c.setFillColor(SOFT)
        c.drawRightString(W - 18 * mm, H - 11 * mm, f"{self.a['name']}  ·  {self.a['fy']}")
        c.line(18 * mm, 13 * mm, W - 18 * mm, 13 * mm)
        c.drawString(18 * mm, 8.5 * mm, f"Generated {datetime.now().strftime('%d %b %Y')} · {self.org}")
        c.drawRightString(W - 18 * mm, 8.5 * mm, f"Page {doc.page}")
        c.restoreState()


def _table(data, widths, header=True, zebra=True, extra=None) -> Table:
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    style = [("FONTSIZE", (0, 0), (-1, -1), 8.5), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEBELOW", (0, 0), (-1, -1), 0.25, LINE),
             ("TOPPADDING", (0, 0), (-1, -1), 4.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5), ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6)]
    if header:
        style += [("BACKGROUND", (0, 0), (-1, 0), GREEN), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    if zebra:
        style += [("ROWBACKGROUNDS", (0, 1 if header else 0), (-1, -1), [colors.white, colors.HexColor("#f6f8f7")])]
    t.setStyle(TableStyle(style + (extra or [])))
    return t


def _fmt(v, d=2):
    return "–" if v is None else f"{v:.{d}f}"


# ---------------------------------------------------------------- build
def build(a: dict, d: dict, r: dict, text: dict, org_name: str, scope: dict | None = None, org_logo: bytes | None = None, prev: dict | None = None, suggested: dict | None = None) -> bytes:
    buf = io.BytesIO()
    doc = Doc(buf, org_name, a, org_logo)
    dbl = a["type"] == "double"
    fin = a["type"] == "financial"
    st = a["settings"]
    rows = r["rows"]
    mats = [x for x in rows if x["material"]]
    groups = {g["id"]: g for g in d["groups"]}
    responded = sum(1 for p in d["participants"] if p.get("responded_at"))
    S: list = []

    # ---- cover
    from reportlab.platypus import NextPageTemplate
    topic_list = "ESRS" if st.get("topic_list") == "esrs" else "GRI"
    kind_line = ("Financial materiality · magnitude and likelihood" if fin else f"Double materiality · {topic_list} topics, ESRS-style scoring" if dbl
                 else "Traditional materiality · stakeholder and business matrix")
    S += [Spacer(1, 52 * mm), P("Materiality<br/>Assessment", "title"), Spacer(1, 6 * mm), P(_esc(a["name"]), "sub"),
          Spacer(1, 2 * mm), P(f"{kind_line} · {a['fy']}", "sub"),
          Spacer(1, 60 * mm)]
    kp = Table([[_kpi("Topics assessed", f"{r['summary']['complete']}/{r['summary']['topics']}", GREEN), _kpi("Material topics", len(mats), colors.HexColor("#0d9488")),
                 _kpi("Judgement overrides", r["summary"]["overridden"], AMBER),
                 _kpi("Survey responses" if st["modes"][0] == "external" else "Stakeholder groups", f"{responded}/{len(d['participants'])}" if st["modes"][0] == "external" else len(d["groups"]), BLUE)]],
               colWidths=[(CONTENT_W) / 4] * 4)
    kp.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 5)]))
    S += [kp, Spacer(1, 8 * mm)]
    status = {"approved": f"Approved by {a.get('approved_by', '')}", "in_review": "In review", "draft": "Draft"}[a["status"]]
    S += [P(f"<b>Status:</b> {_esc(status)} &nbsp;&nbsp; <b>Organisation:</b> {_esc(org_name)}", "small"), NextPageTemplate("page"), PageBreak()]

    # ---- executive summary
    S += [P("Executive summary", "h1"),
          P(f"{len(mats)} of {len(rows)} topics are material for {a['fy']}: " + (", ".join(f"<b>{_esc(x['name'])}</b>" for x in mats) if mats else "none identified yet") + ".")]
    from ..api.panel import sector_check
    chk = sector_check(a, d, r)
    kf = nar.key_findings(a, d, r, chk)
    if kf:
        box = Table([[[P("KEY FINDINGS", "kpi_l"), Spacer(1, 2)] + [PX("• " + x) for x in kf]]], colWidths=[CONTENT_W])
        box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f0fdf4")), ("LINEBEFORE", (0, 0), (0, -1), 3, GREEN), ("LEFTPADDING", (0, 0), (-1, -1), 10),
                                 ("RIGHTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
        S += [Spacer(1, 4), box, Spacer(1, 4)]
    for para in nar.context_paragraphs(a, org_name, d, r):
        S += [Spacer(1, 2), PX(para)]
    S += [P("Standards and frameworks followed", "h2")] + [PX("• " + f) for f in nar.frameworks(a)]
    S += [P("How the assessment was done", "h2")]
    for n, (title, body) in enumerate(nar.process_steps(a, d, r), 1):
        S.append(PX(f"<b>{n}. {title}.</b> {body}"))
    S += [P("Cut-offs and the reasoning behind them", "h2")] + [PX(x) for x in nar.cutoffs(a)]
    S.append(PageBreak())
    codes = topic_codes(rows)
    S += [P("Materiality matrix", "h1"), matrix(a, rows, codes=codes), Spacer(1, 3), matrix_legend(rows, codes), Spacer(1, 3),
          P("Filled bubble = material, hollow = not material; the colour is the theme (green environment, blue social, purple governance). Amber ring = judgement override. Dashed lines show the cut-offs"
            + (". The shaded area is where magnitude × likelihood ÷ 5 reaches the cut-off, so a topic is material when it falls inside it." if fin else " (a topic is material when it clears either one)." if dbl else " (a topic is material when " + ("both axes clear them)." if st.get("material_rule") == "both" else "either axis clears them).")), "small")]
    rd = radar(a, rows, codes)
    if rd is not None:
        S += [Spacer(1, 4), KeepTogether([P("Score profile of the leading topics", "h2"), rd,
              P("Each spoke is one topic (up to the ten highest ranked), scored 1 to 5 on the two axes. The further a corner reaches, the higher the score; where the two shapes differ, the topic matters more on one lens than the other.", "small")])]
    S += [Spacer(1, 5 * mm), CondPageBreak(95 * mm)]

    # ---- results ledger
    S += [P("Results ledger", "h1")]
    if fin:
        head = ["Topic", "Magnitude", "Likelihood", "Score", "Outcome"]
        widths = [62 * mm, 26 * mm, 26 * mm, 24 * mm, 36 * mm]
    elif dbl:
        head = ["Topic", "Impact", "Financial", "Perspective", "Stakeholder view", "Outcome"]
        widths = [58 * mm, 17 * mm, 19 * mm, 24 * mm, 28 * mm, 28 * mm]
    else:
        head = ["Topic", "Stakeholders (Y)", "Business (X)", "Priority", "Outcome"]
        widths = [60 * mm, 28 * mm, 26 * mm, 24 * mm, 36 * mm]
    data, extra = [[P(h, "hdr") for h in head]], []
    for i, x in enumerate(rows, 1):
        outcome = "Not scored" if not x["complete"] else ("Material" if x["material"] else "Not material") + (" · override" if x["overridden"] else "")
        name = P(f"<b>{_esc(x['name'])}</b>" + (f"<br/><font size=7 color='#64748b'>GRI {x['family']}</font>" if x.get("family") and "." not in str(x["family"]) else "")
                 + (f"<br/><font size=7 color='#64748b'>SDG {', '.join(str(n) for n in x['sdgs'])}</font>" if x.get("sdgs") else ""), "cell")
        if fin:
            data.append([name, _fmt(x["y"]), _fmt(x["x"]), _fmt(x["financial"]), outcome])
        elif dbl:
            sv = " / ".join(_fmt(v, 1) for v in (x.get("stakeholder_impact"), x.get("stakeholder_financial")))
            data.append([name, _fmt(x["impact"]), _fmt(x["financial"]), (x.get("perspective") or "–").title(), sv if x.get("n_stakeholder_impact") or x.get("n_stakeholder_financial") else "–", outcome])
        else:
            data.append([name, _fmt(x["y"]), _fmt(x["x"]), x.get("priority") or "–", outcome])
        col = len(head) - 1
        extra.append(("BACKGROUND", (col, i), (col, i), colors.HexColor("#dcfce7") if x["material"] else colors.HexColor("#f1f5f9")))
        extra.append(("TEXTCOLOR", (col, i), (col, i), GREEN if x["material"] else SOFT))
        if x["overridden"]:
            extra.append(("BACKGROUND", (col, i), (col, i), colors.HexColor("#fef3c7")))
            extra.append(("TEXTCOLOR", (col, i), (col, i), colors.HexColor("#92400e")))
    S.append(_table(data, widths, extra=extra))
    ov = [x for x in rows if x["overridden"]]
    if ov:
        S += [P("Judgement overrides", "h2")]
        for x in ov:
            S.append(KeepTogether([P(f"<b>{_esc(x['name'])}</b>: calculated <b>{'material' if x['calc_material'] else 'not material'}</b>, treated as "
                                     f"<b>{'material' if x['material'] else 'not material'}</b> - {_esc(x['override']['justification'])} <font color='#64748b'>({_esc(x['override'].get('by', ''))})</font>"), Spacer(1, 3)]))
    S.append(PageBreak())

    # ---- scoring detail
    if fin:
        S += [P("Financial effect by topic", "h1"),
              P(f"Magnitude of the financial effect and its likelihood were scored 1-5 by the team. Score = magnitude × likelihood ÷ 5; cut-off {st['financial_threshold']}.", "small"), Spacer(1, 3)]
        data = [[P(h, "hdr") for h in ("Topic", "Direction", "Magnitude", "Likelihood", "Score")]]
        for x in rows:
            data.append([P(_esc(x["name"]), "cell"), (x.get("direction") or "–").title(), _fmt(x["y"]), _fmt(x["x"]), _fmt(x["financial"])])
        S.append(_table(data, [70 * mm, 30 * mm, 26 * mm, 26 * mm, 22 * mm]))
    elif dbl:
        S += [P("Impacts, risks and opportunities", "h1"),
              P(f"Severity = {'highest' if st.get('severity_method') == 'max' else 'mean'} of scale, scope and (negative impacts only) irremediability. Potential impacts are scaled by likelihood; "
                f"potential human-rights impacts keep their severity. Risks and opportunities: magnitude × likelihood ÷ 5. Topic score = {'highest' if st.get('aggregation', 'max') == 'max' else 'mean'} of its IROs. "
                f"Cut-offs: impact {st['impact_threshold']}, financial {st['financial_threshold']}.", "small"), Spacer(1, 3)]
        names = {t["id"]: t["name"] for t in d["topics"]}
        det = {i["id"]: i for x in rows for i in x["detail"]["iros"] if "score" in i}
        kinds = {"impact_neg": "Negative impact", "impact_pos": "Positive impact", "risk": "Risk", "opportunity": "Opportunity"}
        data = [[P(h, "hdr") for h in ("Topic", "Type", "IRO", "Where · when", "Inputs", "Score")]]
        for i in sorted(d["iros"], key=lambda i: (names.get(i["topic_id"], ""), i["kind"])):
            if i["kind"] in ("risk", "opportunity"):
                inp = f"magnitude {i.get('magnitude'):g} · likelihood {i.get('likelihood'):g}"
            else:
                inp = f"scale {i.get('scale'):g} · scope {i.get('scope'):g}" + (f" · irrem. {i['irremediability']:g}" if i.get("irremediability") else "") + (f" · likelihood {i['likelihood']:g}" if i.get("likelihood") else "")
            tag = kinds[i["kind"]] + (" (potential)" if i["kind"].startswith("impact") and i.get("nature") == "potential" else "") + (" · human rights" if i.get("human_rights") else "")
            where = ", ".join(i.get("locations") or [i.get("location", "own operations")]) + (f" · {i['horizon']} term" if i.get("horizon") else "")
            evd = " · ".join(x for x in ((f"Evidence: {i['evidence']}" if i.get("evidence") else ""), (f"{len(i['attachments'])} file(s) attached" if i.get("attachments") else "")) if x)
            if i.get("panel"):
                inp += f"<br/><font size=7 color='#64748b'>panel of {i['panel']['n']}" + (", wide spread" if i["panel"].get("divergent") else "") + (", team value" if i.get("manual_lock") else ", median") + "</font>"
            data.append([P(_esc(names.get(i["topic_id"], "")), "cell"), P(tag, "cell"), P(_esc(i.get("title", "")) + (f"<br/><font size=7 color='#64748b'>{_esc(evd[:160])}</font>" if evd else ""), "cell"),
                         P(_esc(where), "cell"), P(inp, "cell"), f"{det.get(i['id'], {}).get('score', 0):.2f}"])
        S.append(_table(data, [32 * mm, 28 * mm, 40 * mm, 30 * mm, 28 * mm, 14 * mm]))
        ps = nar.panel_summary(d)
        if ps:
            S += [Spacer(1, 3), PX("<b>Scoring panel.</b> " + _esc(ps), "small")]
        sc_ = scale_ref.merged(st.get("scale_defs"))
        S += [Spacer(1, 5 * mm), P("Scoring scales: what each level means", "h2")]
        head = [P(h, "hdr") for h in ("Level",) + tuple(scale_ref.DIMENSIONS[k].split(" - ")[0] for k in sc_)]
        rows_ = [[str(lv + 1)] + [P(_esc(sc_[k][lv]), "cell") for k in sc_] for lv in range(5)]
        S.append(_table([head] + rows_, [11 * mm] + [(CONTENT_W - 11 * mm) / len(sc_)] * len(sc_)))
    else:
        S += [P("Scores by stakeholder group and business criterion", "h1"),
              P(f"Stakeholder importance (Y) is the weighted mean of the groups' scores (weights in %). Business importance (X) is the weighted mean of the criteria. Cut-offs: Y {st['y_threshold']}, X {st['x_threshold']}.", "small"), Spacer(1, 3)]
        gl = list(groups.values())
        head = ["Topic"] + [g["name"].split(" & ")[0][:11] for g in gl] + ["Fin.", "Reg.", "Rep.", "Strat."]
        data = [[P(_esc(h), "hdr") for h in head]]
        for x in rows:
            dd = x["detail"]
            data.append([P(_esc(x["name"]), "cell")] + [_fmt(dd["stakeholder_groups"].get(g["id"]), 1) for g in gl] + [_fmt(dd["criteria"].get(c), 1) for c in ("financial", "regulatory", "reputational", "strategic")])
        n = len(head) - 1
        S.append(_table(data, [50 * mm] + [(CONTENT_W - 50 * mm) / n] * n))

    # ---- stakeholders
    S += [Spacer(1, 6 * mm), P("Stakeholder engagement", "h2")]
    mode = {"manual": "entered by the sustainability team on behalf of each stakeholder group", "external": "collected through a survey sent to stakeholders"}.get(st["modes"][0], "collected from stakeholders")
    S.append(P(f"Stakeholder views were {mode}."))
    for line in nar.stakeholder_summary(a, d):
        S.append(PX(line))
    if d["groups"]:
        data = [[P(h, "hdr") for h in ("Group", "Weight", "Invited", "Responded")]]
        for g in d["groups"]:
            ps = [p for p in d["participants"] if p["group_id"] == g["id"]]
            data.append([g["name"], f"{g['weight']:g}%", len(ps) or "–", sum(1 for p in ps if p.get("responded_at")) or ("–" if not ps else 0)])
        S += [Spacer(1, 3), _table(data, [70 * mm, 28 * mm, 30 * mm, 30 * mm])]

    if a.get("sector"):
        S += [PageBreak(), P("Sector cross-check", "h1")]
        if chk["items"]:
            S.append(PX(f"Topics that are typical for {_esc(chk['sector'])} but are not material in this assessment, with the organisation's explanation. The basis for calling each one typical is shown under it.", "small"))
            data = [[P(h, "hdr") for h in ("Typical topic", "In this assessment", "Why it is typical for the sector", "Organisation's explanation")]]
            for i in chk["items"]:
                data.append([P(f"<b>{_esc(i['title'])}</b><br/><font size=7 color='#64748b'>GRI {i['family']}</font>", "cell"), P({"not_material": "Assessed, not material", "unscored": "Not scored yet"}.get(i["status"], "Not assessed"), "cell"),
                             P(_esc(i["why"]) + f"<br/><font size=7 color='#64748b'>Basis: {_esc('; '.join(i['sources']))}</font>", "cell"), P(_esc(i["note"]) if i["note"] else "<font color='#b45309'>No explanation recorded</font>", "cell")])
            S += [Spacer(1, 2), _table(data, [34 * mm, 26 * mm, 62 * mm, CONTENT_W - 122 * mm])]
        else:
            S.append(PX(f"Every topic that is typical for {_esc(chk['sector'])} is material in this assessment. Basis for 'typical': {_esc(chk['basis'])}."))

    # ---- topics in depth
    profiles = nar.topic_profiles(a, d, r, scope, suggested)
    if profiles:
        S += [Spacer(1, 6 * mm) if a.get("sector") else PageBreak(), CondPageBreak(70 * mm), P("Topics in depth", "h1"),
              P("For every topic: what it covers, why it did or did not reach the cut-off, why it was considered for this organisation and sector, where in the value chain it arises, and which GRI disclosures it switches on.", "small"), Spacer(1, 3)]
        mat_done = other_done = False
        for pr in profiles:
            if pr["material"] and not mat_done:
                S.append(P("Material topics", "h2")); mat_done = True
            if not pr["material"] and not other_done:
                S.append(P("Other topics assessed (not material this year)", "h2")); other_done = True
            block = [PX(f"<b>{_esc(pr['name'])}</b> &nbsp; <font color='#64748b' size='8'>{_esc(pr['gri'])}</font>", "cellb"), PX(_esc(pr["description"]), "cell")]
            block += [PX("<b>Why " + ("it is material" if pr["material"] else "it is not material") + ":</b> " + _esc(" ".join(pr["why"])), "cell")]
            sec_ev = pr.get("sector")
            signals = [x for x in pr["basis"] if not x.startswith(("Core topic", "Common topic", "Typical for", "GRI ", "Applies to most", "Added by"))]
            if sec_ev and sec_ev["why"]:
                lead = {"core": "A core topic for this sector. ", "subsector": "Typical for this sub-sector. ", "common": "A common topic for this sector. "}.get(sec_ev["typicality"] or "", "")
                block += [PX("<b>Why it was considered:</b> " + lead + _esc(sec_ev["why"]) + (" <b>Organisation data:</b> " + _esc("; ".join(signals)) + "." if signals else ""), "cell")]
                if sec_ev["sources"]:
                    block += [PX("Basis: " + _esc("; ".join(sec_ev["sources"])), "small")]
            else:
                block += [PX("<b>Why it was considered:</b> " + _esc("; ".join(pr["basis"])), "cell")]
            if pr["boundary"]:
                block.append(PX("<b>Where it arises:</b> " + _esc(pr["boundary"]), "cell"))
            if pr["iros"]:
                kinds = {"impact_neg": "Negative impact", "impact_pos": "Positive impact", "risk": "Risk", "opportunity": "Opportunity"}
                block.append(PX("<b>Impacts, risks and opportunities:</b> " + _esc("; ".join(f"{kinds.get(k, k)}: {t}" for k, _, t in pr["iros"])), "cell"))
            if pr["material"] and pr["kpis"]:
                block.append(PX("<b>Disclosures switched on:</b> " + _esc(", ".join(pr["kpis"][:14]) + (" …" if len(pr["kpis"]) > 14 else "")), "cell"))
            for c in pr["comments"]:
                block.append(PX("<i>" + _esc(c) + "</i>", "small"))
            S += [KeepTogether(block + [Spacer(1, 7)])]

    # ---- scope
    if scope:
        S += [Spacer(1, 6 * mm), CondPageBreak(80 * mm), P("Reporting scope", "h1"),
              P(f"On approval, SustainRepo asks for {len(scope['items'])} disclosures for {a['fy']}: {scope['counts']['material']} from material topics, {scope['counts']['mandatory']} always required"
                + (f", {scope['counts']['override']} added by an administrator" if scope["counts"]["override"] else "") + ". Anything not listed is hidden from KPI entry and reporting.")]
        by_topic: dict[str, list[str]] = {}
        for i in scope["items"]:
            if i["reason"] != "mandatory" and not i["id"].startswith("3-3"):
                by_topic.setdefault(i["topic"] or "Other", []).append(i["id"].split(":")[0])
        data = [[P("Material topic", "hdr"), P("Disclosures switched on", "hdr")]]
        for tname, ids in by_topic.items():
            data.append([P(f"<b>{_esc(tname)}</b>", "cell"), P(_esc(", ".join(dict.fromkeys(ids))), "cell")])
        S += [Spacer(1, 3), _table(data, [55 * mm, CONTENT_W - 55 * mm])]
        S += [Spacer(1, 4 * mm), P("Always required: GRI 2 General disclosures (2-1 to 2-30), GRI 3-1 and 3-2, plus GRI 3-3 for each material topic.", "small")]
    S += [Spacer(1, 6 * mm), P("Process to determine material topics (GRI 3-1)", "h2"), P(_esc(text["gri_3_1"]))]
    S += [Spacer(1, 2 * mm), P("List of material topics (GRI 3-2)", "h2"), P(_esc(text["gri_3_2"]))]
    chg = nar.changes(prev, rows, a["fy"])
    if chg:
        S += [PX(_esc(chg))]
    S += [Spacer(1, 4 * mm), P("Governance, review and limitations", "h2")] + [PX(x) for x in nar.governance_and_limits(a)]
    doc.build(S)
    return buf.getvalue()
