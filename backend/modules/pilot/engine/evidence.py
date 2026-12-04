"""The evidence pack: one answer as a PDF for an auditor or internal reviewer.

It holds the question, the answer with its charts and tables, then every cited page as a screenshot with the evidence
highlighted, what each citation says and whether it was confirmed, and the fingerprint of each source file.

Text is set in Helvetica, which has no subscripts or rupee sign, so `clean()` writes CO2 and Rs instead of dropping a glyph.
"""
from __future__ import annotations

import io
import re
from datetime import datetime
from xml.sax.saxutils import escape

from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.linecharts import HorizontalLineChart
from reportlab.graphics.charts.piecharts import Pie
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..peers.units import parse_value

BRAND = colors.HexColor("#14532d")
MUTED = colors.HexColor("#64748b")
LINE = colors.HexColor("#e5e7eb")
SERIES = [colors.HexColor(c) for c in ("#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#334155", "#0d9488")]
PAGE_W = A4[0] - 36 * mm

_SUB = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
_SWAP = {"₹": "Rs ", "−": "-", "→": "->", "≥": ">=", "≤": "<=", "×": "x", " ": " ", " ": " ", "​": ""}


def clean(text: str | None) -> str:
    """Text Helvetica can print: subscripts become digits, rupee becomes Rs, anything else unknown becomes ?."""
    t = (text or "").translate(_SUB)
    for a, b in _SWAP.items():
        t = t.replace(a, b)
    return t.encode("cp1252", "replace").decode("cp1252")


def esc(text: str | None) -> str:
    return escape(clean(text))


# ---------- grouping: citations on the same page are shown together ----------

def group_sources(sources: list[dict]) -> list[dict]:
    """One group per document page, and one for all SustainRepo records, in order of first citation.

    Each group: {key, kind: "page" | "records", doc_id, page, doc_title, ns: [1-based source numbers]}.
    """
    groups: dict[str, dict] = {}
    for i, s in enumerate(sources, start=1):
        if s.get("kind") == "record" or not s.get("doc_id"):
            key, base = "records", {"kind": "records", "doc_id": None, "page": None, "doc_title": "SustainRepo data"}
        else:
            key, base = f"{s['doc_id']}:{s.get('page')}", {"kind": "page", "doc_id": s["doc_id"], "page": s.get("page"), "doc_title": s.get("doc_title")}
        groups.setdefault(key, {"key": key, **base, "ns": []})["ns"].append(i)
    return list(groups.values())


def group_boxes(sources: list[dict], ns: list[int]) -> tuple[list[dict], list[dict]]:
    """(cited boxes, row-label and header boxes) of the given sources, for one highlighted page image."""
    main, support = [], []
    for n in ns:
        s = sources[n - 1]
        main += s.get("boxes") or []
        support += s.get("support_boxes") or []
    return main, support


# ---------- styles ----------

def _styles() -> dict[str, ParagraphStyle]:
    base = ParagraphStyle("base", fontName="Helvetica", fontSize=9.5, leading=13.5, textColor=colors.HexColor("#1f2937"))
    return {
        "body": base,
        "small": ParagraphStyle("small", parent=base, fontSize=8, leading=10.5),
        "muted": ParagraphStyle("muted", parent=base, fontSize=8, leading=10.5, textColor=MUTED),
        "label": ParagraphStyle("label", parent=base, fontSize=7, leading=9, textColor=MUTED, fontName="Helvetica-Bold"),
        "h1": ParagraphStyle("h1", parent=base, fontName="Helvetica-Bold", fontSize=15, leading=19, spaceAfter=4),
        "h2": ParagraphStyle("h2", parent=base, fontName="Helvetica-Bold", fontSize=11.5, leading=15, textColor=BRAND, spaceBefore=12, spaceAfter=5),
        "h3": ParagraphStyle("h3", parent=base, fontName="Helvetica-Bold", fontSize=9.5, leading=13, spaceBefore=6, spaceAfter=3),
        "kpi": ParagraphStyle("kpi", parent=base, fontName="Helvetica-Bold", fontSize=15, leading=18),
        "cell": ParagraphStyle("cell", parent=base, fontSize=8, leading=10.5),
        "cellb": ParagraphStyle("cellb", parent=base, fontSize=8, leading=10.5, fontName="Helvetica-Bold"),
    }


def _p(text: str | None, style: ParagraphStyle) -> Paragraph:
    return Paragraph(esc(text), style)


def _cited(text: str | None, style: ParagraphStyle) -> Paragraph:
    """Paragraph with [3] style source marks in bold."""
    return Paragraph(re.sub(r"\[(\d+)\]", r"<b>[\1]</b>", esc(text)), style)


# ---------- answer blocks ----------

def _table(columns: list[str], rows: list[list[str]], st: dict) -> Table:
    data = ([[_p(c, st["cellb"]) for c in columns]] if columns else []) + [[_p(c, st["cellb"] if j == 0 else st["cell"]) for j, c in enumerate(r)] for r in rows]
    n = max((len(r) for r in data), default=1)
    first = PAGE_W * (0.34 if n > 2 else 0.5)
    widths = [first] + [(PAGE_W - first) / max(n - 1, 1)] * (n - 1)
    t = Table(data, colWidths=widths, repeatRows=1 if columns else 0)
    style = [("GRID", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
             ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if columns:
        style.append(("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")))
    t.setStyle(TableStyle(style))
    return t


def _kpis(rows: list[list[str]], st: dict) -> Table:
    cells = []
    for r in rows[:4]:
        label, value, unit = (r + ["", "", ""])[:3]
        cells.append([_p(label.upper(), st["label"]), Paragraph(esc(value) + (f' <font size="8" color="#64748b">{esc(unit)}</font>' if unit else ""), st["kpi"])])
    w = PAGE_W / max(len(cells), 1)
    t = Table([[c for c in cells]], colWidths=[w] * len(cells))
    t.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.4, LINE), ("INNERGRID", (0, 0), (-1, -1), 0.4, LINE),
                           ("LINEABOVE", (0, 0), (-1, 0), 2, BRAND), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    return t


def _numeric(block: dict) -> tuple[list[str], list[list[float]], list[str]] | None:
    """(categories, one list of values per series, series names) when every value is a plain number, else None."""
    series = (block.get("columns") or [])[1:]
    rows = block.get("rows") or []
    if not series or not rows:
        return None
    values = [[parse_value(r[i + 1]) if i + 1 < len(r) else None for r in rows] for i in range(len(series))]
    if any(v is None for s in values for v in s):
        return None
    return [r[0] for r in rows], values, series


def _legend(d: Drawing, names: list[str], x: float, y: float) -> None:
    for i, name in enumerate(names):
        d.add(Rect(x, y, 6, 6, fillColor=SERIES[i % len(SERIES)], strokeColor=None))
        d.add(String(x + 9, y, clean(name)[:28], fontName="Helvetica", fontSize=7, fillColor=colors.HexColor("#334155")))
        x += 14 + 4.2 * min(len(name), 28)


def _chart(block: dict) -> Drawing | None:
    parsed = _numeric(block)
    if parsed is None:
        return None
    cats, data, series = parsed
    w, h = PAGE_W, 150
    d = Drawing(w, h)
    fmt = lambda v: f"{v:,.0f}" if abs(v) >= 100 else f"{v:,.2f}".rstrip("0").rstrip(".")
    kind = block["type"]
    if kind == "donut" and len(series) == 1 and all(v > 0 for v in data[0]):
        total = sum(data[0])
        pie = Pie()
        pie.x, pie.y, pie.width, pie.height = 20, 15, 110, 110
        pie.data = data[0]
        pie.labels = None
        pie.slices.strokeWidth = 0.6
        pie.slices.strokeColor = colors.white
        for i in range(len(cats)):
            pie.slices[i].fillColor = SERIES[i % len(SERIES)]
        d.add(pie)
        for i, c in enumerate(cats):
            y = 120 - i * 15
            d.add(Rect(170, y, 7, 7, fillColor=SERIES[i % len(SERIES)], strokeColor=None))
            d.add(String(183, y, f"{clean(c)[:34]}  {fmt(data[0][i])}  ({data[0][i] / total * 100:.1f}%)", fontName="Helvetica", fontSize=8, fillColor=colors.HexColor("#334155")))
        return d
    chart = HorizontalLineChart() if kind == "line" else VerticalBarChart()
    chart.x, chart.y, chart.width, chart.height = 52, 32, w - 70, h - 52
    chart.data = data
    chart.categoryAxis.categoryNames = [clean(c)[:22] for c in cats]
    for axis in (chart.categoryAxis, chart.valueAxis):
        axis.labels.fontName = "Helvetica"
        axis.labels.fontSize = 7
    if min(min(s) for s in data) >= 0:
        chart.valueAxis.valueMin = 0          # bars start at zero, so their lengths are honest
    chart.valueAxis.labelTextFormat = fmt
    chart.valueAxis.visibleGrid = True
    chart.valueAxis.gridStrokeColor = LINE
    chart.valueAxis.strokeColor = LINE
    chart.categoryAxis.strokeColor = LINE
    if len(cats) > 5:
        chart.categoryAxis.labels.angle = 25
        chart.categoryAxis.labels.boxAnchor = "ne"
    for i in range(len(series)):
        if kind == "line":
            chart.lines[i].strokeColor = SERIES[i % len(SERIES)]
            chart.lines[i].strokeWidth = 1.8
        else:
            chart.bars[i].fillColor = SERIES[i % len(SERIES)]
            chart.bars[i].strokeColor = None
    d.add(chart)
    if len(series) > 1:
        _legend(d, series, 52, h - 12)
    return d


def _block(b: dict, st: dict) -> list:
    out = []
    title = b.get("title") or ("Figures" if b["type"] != "text" else "")
    if title:
        out.append(_p(title, st["h3"]))
    kind = b["type"]
    if kind == "text":
        out.append(_cited(b.get("text"), st["body"]))
    elif kind == "kpi":
        out.append(_kpis(b.get("rows") or [], st))
    elif kind in ("bar", "line", "donut"):
        out.append(_chart(b) or _table(b.get("columns") or [], b.get("rows") or [], st))
    else:
        out.append(_table(b.get("columns") or [], b.get("rows") or [], st))
    if b.get("sources"):
        out.append(_p("Sources: " + ", ".join(str(n) for n in b["sources"]), st["muted"]))
    return [KeepTogether(out), Spacer(1, 6)]


# ---------- sources ----------

def check_text(s: dict) -> str:
    if s["status"] == "verified":
        return "Matched to the record total" if s.get("kind") == "record" else "Matched on the page"
    if s["status"] == "not_checked":
        return "Not cross-checked (scanned page, read by the document reader only)"
    return "Not confirmed: " + (s.get("reason") or "could not be matched")


def _what(s: dict) -> str:
    if s.get("cell"):
        c = s["cell"]
        return " / ".join(x for x in (c.get("label"), c.get("header")) if x) or "Table cell"
    if s.get("kind") == "record":
        return s.get("evidence") or ""
    return "Quoted text"


def _value(s: dict) -> str:
    if s.get("cell"):
        return s["cell"].get("value") or ""
    return (s.get("quote") or s.get("evidence") or "")[:300]


def _sources_section(answer: dict, groups: list[dict], images: dict, st: dict) -> list:
    sources = answer["sources"]
    flow: list = [_p("Sources and proof", st["h2"]),
                  _p("Each cited page is shown as it appears in the document. Yellow marks the cited value or sentence; green marks its row label and column header.", st["muted"]),
                  Spacer(1, 4)]
    for g in groups:
        ns = g["ns"]
        title = (f"{g['doc_title']}, page {g['page']}" if g["kind"] == "page" else "SustainRepo data")
        head = [_p(f"{title}  (source{'s' if len(ns) > 1 else ''} {', '.join(map(str, ns))})", st["h3"])]
        img = images.get(g["key"])
        if img:
            data, w, h = img
            scale = min(PAGE_W / w, 120 * mm / h)
            head.append(Image(io.BytesIO(data), width=w * scale, height=h * scale, hAlign="LEFT"))
        elif g["kind"] == "page":
            head.append(_p("The page image is not available (the document was deleted after this answer).", st["muted"]))
        flow.append(KeepTogether(head))
        rows = [[_p("#", st["cellb"]), _p("What was cited", st["cellb"]), _p("Value or words", st["cellb"]), _p("Check", st["cellb"])]]
        for n in ns:
            s = sources[n - 1]
            extra = ""
            if s.get("kind") == "record":
                f = ", ".join(f"{k}: {v}" for k, v in (s.get("filters") or {}).items() if v)
                extra = f" ({f}; added up from {s.get('record_count')} log records)"
            rows.append([_p(str(n), st["cellb"]), _p(_what(s) + extra, st["cell"]), _p(_value(s), st["cell"]), _p(check_text(s), st["cell"])])
        t = Table(rows, colWidths=[8 * mm, PAGE_W * 0.34, PAGE_W * 0.26, PAGE_W - 8 * mm - PAGE_W * 0.6], repeatRows=1)
        t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.4, LINE), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")),
                               ("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
        flow += [t, Spacer(1, 12)]
    return flow


METHOD = [
    "Each cited table cell was read from the document by the document reader. Its text must equal the value quoted in the answer.",
    "Each figure must also appear in the page's own text, which is read separately from the PDF file and not by the reader. A figure that does not appear there is not confirmed.",
    "The position of the cell or quotation on the page must be found. The highlight in the screenshot shows it.",
    "Every figure written in the answer must come from a confirmed source. The assistant does not add up, convert or round figures.",
    "Figures from SustainRepo data are totals added up by the system from the listed log records, not by the assistant.",
    "A scanned page has no separate text to compare with, so it is marked as not cross-checked rather than confirmed.",
]


def _footer(ref: str, org_name: str, kind: str = "Evidence pack", ref_label: str = "Answer"):
    def draw(canvas, doc):
        canvas.saveState()
        canvas.setStrokeColor(LINE)
        canvas.line(18 * mm, 14 * mm, A4[0] - 18 * mm, 14 * mm)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 9.5 * mm, clean(f"SustainRepo  |  {kind}  |  {org_name}  |  {ref_label} {ref}"))
        canvas.drawRightString(A4[0] - 18 * mm, 9.5 * mm, f"Page {doc.page}")
        canvas.restoreState()
    return draw


def _when(iso: str | None) -> str:
    try:
        return datetime.fromisoformat((iso or "").replace("Z", "+00:00")).strftime("%d %b %Y %H:%M UTC")
    except ValueError:
        return iso or ""


def build_pdf(answer: dict, org_name: str, docs: dict[str, dict], images: dict[str, tuple[bytes, int, int]],
              generated_by: str, generated_at: str) -> bytes:
    """The PDF as bytes. `docs` = cited documents by id; `images` = group key -> (JPEG bytes, width px, height px)."""
    st = _styles()
    sources = answer.get("sources") or []
    groups = group_sources(sources)
    counts = {k: sum(1 for s in sources if s["status"] == k) for k in ("verified", "not_checked", "unverified")}
    if not sources:
        checks = "No sources were cited."
    else:
        bits = [f"{counts['verified']} of {len(sources)} sources matched on the page or record"]
        if counts["not_checked"]:
            bits.append(f"{counts['not_checked']} scanned-page source{'s' if counts['not_checked'] != 1 else ''} not cross-checked")
        if counts["unverified"]:
            bits.append(f"{counts['unverified']} not confirmed")
        checks = "; ".join(bits) + "."
    parts = []
    if answer.get("doc_ids"):
        parts.append("; ".join(docs[i]["title"] for i in answer["doc_ids"] if i in docs) or "the selected documents")
    elif answer.get("include_peers"):
        parts.append("All of the organisation's documents, including peer reports")
    else:
        parts.append("All of the organisation's own documents")
    if answer.get("include_app_data"):
        parts.append("SustainRepo data")
    searched = " and ".join(parts)
    meta = [("Organisation", org_name), ("Asked by", answer.get("created_by", "")), ("Asked on", _when(answer.get("created_at"))),
            ("Answer reference", answer.get("id", "")), ("Searched", searched), ("Source checks", checks),
            ("Generated", f"{_when(generated_at)} by {generated_by}")]

    story: list = [_p("EVIDENCE PACK", st["label"]), Spacer(1, 3), _p(answer.get("question"), st["h1"])]
    if answer.get("title") and answer["title"] != answer.get("question"):
        story.append(_p(f"Chat name: {answer['title']}", st["muted"]))
    mt = Table([[_p(k.upper(), st["label"]), _p(v, st["cell"])] for k, v in meta], colWidths=[34 * mm, PAGE_W - 34 * mm])
    mt.setStyle(TableStyle([("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4), ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    story += [Spacer(1, 6), mt, _p("Answer", st["h2"]), _cited(answer.get("summary"), st["body"]), Spacer(1, 8)]
    for b in answer.get("blocks") or []:
        story += _block(b, st)
    notes = ([answer["note"]] if answer.get("note") else []) + list(answer.get("notes") or [])
    if notes:
        story += [_p("Notes", st["h3"]), _p(" ".join(notes), st["small"])]
    if sources:
        story += _sources_section(answer, groups, images, st)

    cited = []
    for s in sources:
        if s.get("doc_id") and s["doc_id"] not in cited:
            cited.append(s["doc_id"])
    if cited:
        heading = _p("Source documents", st["h2"])
        rows = [[_p(c, st["cellb"]) for c in ("Document", "Pages", "Uploaded", "SHA-256 fingerprint of the file")]]
        for i in cited:
            d = docs.get(i)
            rows.append([_p(d["title"] if d else "(deleted)", st["cell"]), _p(str(d.get("pages", "")) if d else "", st["cell"]),
                         _p(_when(d.get("created_at")) if d else "", st["cell"]), _p(d.get("sha256", "") if d else "", ParagraphStyle("hash", parent=st["cell"], fontName="Courier", fontSize=6.5, leading=8.5))])
        t = Table(rows, colWidths=[PAGE_W * 0.3, 12 * mm, PAGE_W * 0.22, PAGE_W - PAGE_W * 0.52 - 12 * mm], repeatRows=1)
        t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.4, LINE), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        story.append(KeepTogether([heading, t]))
    story += [_p("How the checks work", st["h2"])] + [Paragraph("&bull; " + esc(m), st["small"]) for m in METHOD]

    buf = io.BytesIO()
    SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=20 * mm,
                      title=clean(f"Evidence pack: {answer.get('question', '')}")[:120], author="SustainRepo Repo-Pilot",
                      subject="Answer with sources and proof").build(story, onFirstPage=_footer(answer.get("id", ""), clean(org_name)),
                                                                     onLaterPages=_footer(answer.get("id", ""), clean(org_name)))
    return buf.getvalue()
