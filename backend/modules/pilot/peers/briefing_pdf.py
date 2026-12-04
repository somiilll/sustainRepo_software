"""The executive briefing as a PDF: the written briefing, charts of the comparison it was written from, and where each peer figure came from.

Every chart is drawn by code from the saved comparison. The AI wrote only the sentences.
"""
from __future__ import annotations

import io

from reportlab.graphics.shapes import Circle, Drawing, Line, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..engine.evidence import BRAND, LINE, MUTED, PAGE_W, _footer, _p, _styles, _when, clean, esc
from .briefing import indian

GREEN, RED, AMBER = colors.HexColor("#16a34a"), colors.HexColor("#dc2626"), colors.HexColor("#d97706")
GREEN_BG, RED_BG, AMBER_BG = colors.HexColor("#f0fdf4"), colors.HexColor("#fef2f2"), colors.HexColor("#fffbeb")
PEER, GREY, INK = colors.HexColor("#93c5fd"), colors.HexColor("#cbd5e1"), colors.HexColor("#1f2937")
SOFT = colors.HexColor("#f8fafc")


def snapshot_rows(cmp: dict, val) -> list[dict]:
    """The ranked KPIs as plain rows for the PDF table. `val(company, kpi)` gives a company's value for a KPI."""
    rows = []
    for k in cmp["kpis"]:
        st = k.get("stats")
        if not k["ranked"] or not st:
            continue
        rows.append({"label": k["label"], "unit": k.get("unit") or "", "better": k["better"],
                     "values": {c["name"]: val(c, k) for c in cmp["companies"]},
                     "median": st["median"], "rank": st["own_rank"], "n": st["n"]})
    return rows


def snapshot_sources(cmp: dict) -> list[dict]:
    """Where each peer figure behind the ranked KPIs came from: document, page, and who reviewed it if anyone."""
    from .catalog import DERIVED, EXTRACTED
    needed: set[str] = set()
    for k in cmp["kpis"]:
        if not k["ranked"]:
            continue
        needed |= set(next((d["needs"] for d in DERIVED if d["id"] == k["id"]), [k["id"]]))
    label = {e["id"]: e["label"] for e in EXTRACTED}
    out = []
    for c in cmp["companies"]:
        if c.get("own"):
            continue
        for kid in label:
            v = (c.get("values") or {}).get(kid)
            if kid not in needed or not v or v.get("status") not in ("verified", "confirmed"):
                continue
            src = v.get("source") or {}
            how = (f"Entered by {v.get('reviewed_by')}: {v.get('reason')}" if v.get("manual")
                   else f"Confirmed by {v.get('reviewed_by')}" if v.get("status") == "confirmed" else "Read from the report, matched to the page")
            out.append({"company": c["name"], "kpi": label[kid], "printed": f"{v.get('text', '')} {v.get('unit_text', '')}".strip(),
                        "doc": src.get("doc_title") or c.get("doc_title") or "", "page": src.get("page"), "how": how})
    return out


# ---------- figures the charts need (same rules as the comparison page) ----------

def gap(row: dict, own: str) -> tuple[float, str] | None:
    """How far the first company is from the peer median, positive = better. Percentages in points, the rest in percent."""
    mine, med = row["values"].get(own), row.get("median")
    if mine is None or med is None:
        return None
    sign = 1 if row["better"] == "low" else -1
    if row["unit"] == "%":
        return round((med - mine) * sign, 1), "pts"
    if med == 0:
        return None
    return round((med - mine) / abs(med) * 100 * sign, 1), "%"


def standing(row: dict) -> str:
    """lead = ranked first, trail = ranked last, mid = in between, none = not ranked."""
    if not row.get("rank"):
        return "none"
    return "lead" if row["rank"] == 1 else "trail" if row["rank"] == row["n"] else "mid"


TONE = {"lead": GREEN, "mid": AMBER, "trail": RED, "none": GREY}


# ---------- drawings ----------

def _text(d: Drawing, x: float, y: float, s: str, size: float = 7.5, color=INK, bold: bool = False, anchor: str = "start") -> None:
    d.add(String(x, y, " ".join(clean(s).split()), fontName="Helvetica-Bold" if bold else "Helvetica", fontSize=size, fillColor=color, textAnchor=anchor))


def rank_chart(rows: list[dict], width: float) -> Drawing:
    """One line per KPI: a dot for each place, yours filled. Best rank first."""
    rows = sorted([r for r in rows if r.get("rank")], key=lambda r: (r["rank"] / r["n"], r["label"]))
    step, label_w = 12.2, width * 0.44
    d = Drawing(width, step * len(rows) + 6)
    for i, r in enumerate(rows):
        y = d.height - step * (i + 1) + 2
        if i % 2 == 0:
            d.add(Rect(0, y - 3.5, width, step, fillColor=SOFT, strokeColor=None))
        _text(d, 4, y, r["label"])
        for place in range(1, r["n"] + 1):
            cx = label_w + (place - 1) * 15 + 6
            mine = place == r["rank"]
            d.add(Circle(cx, y + 2.6, 4.1 if mine else 3, fillColor=TONE[standing(r)] if mine else colors.white,
                         strokeColor=TONE[standing(r)] if mine else GREY, strokeWidth=0.8))
        _text(d, width - 4, y, f"{r['rank']} of {r['n']}", color=TONE[standing(r)], bold=True, anchor="end")
    return d


def gap_chart(rows: list[dict], own: str, width: float) -> Drawing:
    """Bars either side of the peer median: right and green = better than the median, left and red = worse. Long bars are cut at 100."""
    items = [(r, g) for r in rows if (g := gap(r, own)) is not None]
    items.sort(key=lambda x: -x[1][0])
    step, label_w, cap = 12.6, width * 0.36, 100.0
    half = (width - label_w - 60) / 2
    mid = label_w + 30 + half
    d = Drawing(width, step * len(items) + 20)
    top = d.height - 12
    _text(d, mid - 4, top + 3, "worse than the peer median", 6.5, MUTED, anchor="end")
    _text(d, mid + 4, top + 3, "better than the peer median", 6.5, MUTED)
    d.add(Line(mid, 2, mid, top, strokeColor=colors.HexColor("#94a3b8"), strokeWidth=0.7))
    for i, (r, (value, unit)) in enumerate(items):
        y = top - step * (i + 1) + 3
        _text(d, 4, y + 1, r["label"])
        length = min(abs(value), cap) / cap * half
        good = value >= 0
        x = mid if good else mid - length
        d.add(Rect(x, y - 0.5, max(length, 0.8), 7.5, fillColor=GREEN if good else RED, strokeColor=None))
        if abs(value) > cap:      # the bar is cut: mark it so it is not read as exactly 100
            edge = mid + half if good else mid - half
            for k in (0, 3):
                d.add(Line(edge - 5 + k if good else edge + 2 + k, y - 2, edge - 3 + k if good else edge + 4 + k, y + 8, strokeColor=colors.white, strokeWidth=1.2))
        label = f"{'+' if value > 0 else ''}{indian(value)}{' pts' if unit == 'pts' else '%'}"
        _text(d, (mid + length + 3) if good else (mid - length - 3), y + 1, label, 7, GREEN if good else RED, bold=True, anchor="start" if good else "end")
    return d


def mini_chart(row: dict, names: list[str], own: str, width: float, height: float = 84) -> Drawing:
    """A small bar chart of one KPI: your bar dark, peers light, the peer median as a dashed line."""
    d = Drawing(width, height)
    data = [(n, row["values"].get(n)) for n in names if row["values"].get(n) is not None]
    _text(d, 0, height - 9, row["label"], 8, bold=True)
    _text(d, 0, height - 18, f"{row['unit'] or 'rate'}; {'lower' if row['better'] == 'low' else 'higher'} is better", 6.2, MUTED)
    if not data:
        return d
    base, top = 16, height - 34
    hi = max(max(v for _, v in data), row.get("median") or 0) or 1
    slot = width / len(data)
    bar = min(slot * 0.5, 30)
    d.add(Line(0, base, width, base, strokeColor=LINE, strokeWidth=0.6))
    if row.get("median") is not None:
        y = base + max(row["median"], 0) / hi * (top - base)
        d.add(Line(0, y, width, y, strokeColor=colors.HexColor("#334155"), strokeWidth=0.6, strokeDashArray=[2.5, 2]))
    for i, (n, v) in enumerate(data):
        x = slot * i + (slot - bar) / 2
        h = max(v, 0) / hi * (top - base)
        d.add(Rect(x, base, bar, max(h, 0.6), fillColor=BRAND if n == own else PEER, strokeColor=None))
        shown = indian(v)
        d.add(Rect(x + bar / 2 - len(shown) * 1.9 - 1, base + h + 1.2, len(shown) * 3.8 + 2, 7.4, fillColor=colors.white, strokeColor=None))
        _text(d, x + bar / 2, base + h + 2.5, shown, 6.2, INK, bold=n == own, anchor="middle")
        _text(d, x + bar / 2, base - 8, n if len(n) <= 12 else n[:11] + ".", 6.2, INK if n == own else MUTED, bold=n == own, anchor="middle")
    return d


# ---------- blocks ----------

def _banner(b: dict, org_name: str, names: list[str]) -> Table:
    white = ParagraphStyle("w", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=colors.white)
    tag = ParagraphStyle("wt", fontName="Helvetica-Bold", fontSize=7.5, leading=10, textColor=colors.HexColor("#bbf7d0"))
    sub = ParagraphStyle("ws", fontName="Helvetica", fontSize=9, leading=12, textColor=colors.HexColor("#dcfce7"))
    t = Table([[[Paragraph("EXECUTIVE BRIEFING", tag), Spacer(1, 2), Paragraph(esc(f"Peer benchmarking, {b['fy']}"), white), Spacer(1, 2),
                 Paragraph(esc(f"{org_name} compared with {', '.join(names[1:]) or 'its peers'}"), sub)]]], colWidths=[PAGE_W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), BRAND), ("LEFTPADDING", (0, 0), (-1, -1), 14), ("RIGHTPADDING", (0, 0), (-1, -1), 14),
                           ("TOPPADDING", (0, 0), (-1, -1), 12), ("BOTTOMPADDING", (0, 0), (-1, -1), 13), ("ROUNDEDCORNERS", [6, 6, 6, 6])]))
    return t


def _tiles(rows: list[dict]) -> Table:
    ranked = [r for r in rows if r.get("rank")]
    counts = [(str(len(ranked)), "KPIs compared", INK, SOFT), (str(sum(standing(r) == "lead" for r in ranked)), "where you rank first", GREEN, GREEN_BG),
              (str(sum(standing(r) == "mid" for r in ranked)), "in the middle", AMBER, AMBER_BG), (str(sum(standing(r) == "trail" for r in ranked)), "where you rank last", RED, RED_BG)]
    cells = [[Paragraph(n, ParagraphStyle("n", fontName="Helvetica-Bold", fontSize=20, leading=23, textColor=c)),
              Paragraph(t, ParagraphStyle("t", fontName="Helvetica", fontSize=8, leading=10, textColor=MUTED))] for n, t, c, _ in counts]
    gap_w = 6
    w = (PAGE_W - gap_w * 3) / 4
    t = Table([[cells[0], "", cells[1], "", cells[2], "", cells[3]]], colWidths=[w, gap_w, w, gap_w, w, gap_w, w])
    style = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (0, 0), (-1, -1), 10)]
    for i, (_, _, c, bg) in enumerate(counts):
        style += [("BACKGROUND", (i * 2, 0), (i * 2, 0), bg), ("LINEABOVE", (i * 2, 0), (i * 2, 0), 2, c)]
    t.setStyle(TableStyle(style))
    return t


def _card(title: str, items: list[str], colour, bg, st: dict) -> Table:
    head = ParagraphStyle("ch", fontName="Helvetica-Bold", fontSize=10, leading=13, textColor=colour, spaceAfter=3)
    body = ParagraphStyle("cb", parent=st["body"], fontSize=9, leading=12.5, leftIndent=9, bulletIndent=0, spaceAfter=2.5)
    content = [Paragraph(esc(title), head)] + [Paragraph(esc(t), body, bulletText="•") for t in items]
    t = Table([["", content]], colWidths=[3, PAGE_W - 3])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colour), ("BACKGROUND", (1, 0), (1, 0), bg), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LEFTPADDING", (1, 0), (1, 0), 11), ("RIGHTPADDING", (1, 0), (1, 0), 10), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                           ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (0, 0), (0, 0), 0)]))
    return t


def _panel(title: str, note: str, drawing: Drawing, st: dict) -> KeepTogether:
    box = Table([[drawing]], colWidths=[PAGE_W])
    box.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, LINE), ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                             ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return KeepTogether([_p(title, st["h2"]), _p(note, st["muted"]), Spacer(1, 4), box])


def _legend(st: dict, own: str) -> Table:
    d = Drawing(PAGE_W, 10)
    x = 0
    for colour, label in ((BRAND, f"{own} (you)"), (PEER, "Peers")):
        d.add(Rect(x, 1, 8, 7, fillColor=colour, strokeColor=None))
        _text(d, x + 11, 2, label, 7, MUTED)
        x += 22 + len(label) * 3.6
    d.add(Line(x, 4.5, x + 14, 4.5, strokeColor=colors.HexColor("#334155"), strokeWidth=0.7, strokeDashArray=[2.5, 2]))
    _text(d, x + 17, 2, "Peer median (without you)", 7, MUTED)
    return Table([[d]], colWidths=[PAGE_W], style=TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))


def build(b: dict, org_name: str, generated_by: str, generated_at: str) -> bytes:
    st = _styles()
    snap = b.get("snapshot") or {"rows": [], "sources": [], "companies": []}
    names, rows = snap["companies"], snap["rows"]
    own = names[0] if names else org_name
    story: list = [_banner(b, org_name, names), Spacer(1, 8)]
    if rows:
        story += [_tiles(rows), Spacer(1, 9)]
    lead = ParagraphStyle("lead", parent=st["body"], fontSize=10.5, leading=15, textColor=INK)
    story += [Paragraph(esc(b["headline"]), lead), Spacer(1, 8)]
    for title, items, colour, bg in (("Where you lead", b.get("strengths"), GREEN, GREEN_BG), ("Where you trail", b.get("gaps"), RED, RED_BG),
                                     ("Worth looking into", b.get("actions"), AMBER, AMBER_BG)):
        if items:
            story += [_card(title, items, colour, bg, st), Spacer(1, 7)]
    if b.get("unmatched"):
        story += [_p("These figures in the text are not in the comparison and should be checked before use: " + ", ".join(b["unmatched"]) + ".", st["small"])]

    if rows:
        inner = PAGE_W - 16
        story += [PageBreak(), _p("THE COMPARISON IN CHARTS", st["label"]),
                  _panel("Your rank on each KPI", "One dot for each place; the filled dot is yours. Green = first, red = last, amber = in between.", rank_chart(rows, inner), st),
                  _panel("Distance from the peer median", "How far your figure is from the median of the peers, for KPIs where both exist. Percentages are compared in points. Bars longer than 100 are cut and marked.",
                         gap_chart(rows, own, inner), st)]
        # the KPIs worth a closer look: where you stand best and worst
        ranked = sorted([r for r in rows if r.get("rank")], key=lambda r: (r["rank"] / r["n"], r["label"]))
        picked = ranked[:3] + [r for r in ranked[-3:] if r not in ranked[:3]]
        if picked:
            w = (PAGE_W - 20) / 3
            cells = [mini_chart(r, names, own, w - 6) for r in picked]
            grid = [cells[i:i + 3] + [""] * (3 - len(cells[i:i + 3])) for i in range(0, len(cells), 3)]
            t = Table(grid, colWidths=[w + 6.6] * 3)
            t.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, LINE), ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                                   ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 4), ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
            story.append(KeepTogether([_p("Your strongest and weakest KPIs, company by company", st["h2"]),
                                       _p("The KPIs where you rank best and worst. Each chart has its own scale.", st["muted"]), Spacer(1, 4), t, _legend(st, own)]))

        white = ParagraphStyle("hw", parent=st["cellb"], textColor=colors.white)
        head = [_p("KPI", white)] + [_p(n + (" (you)" if i == 0 else ""), white) for i, n in enumerate(names)] + [_p("Peer median", white), _p("Your rank", white)]
        data, style = [head], [("BACKGROUND", (0, 0), (-1, 0), BRAND), ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                               ("BACKGROUND", (1, 1), (1, -1), GREEN_BG), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
        for i, r in enumerate(rows, start=1):
            unit = f"{r['unit']}; " if r["unit"] else ""
            row = [Paragraph(f"<b>{esc(r['label'])}</b><br/><font size=\"6.5\" color=\"#64748b\">{esc(unit)}{'lower' if r['better'] == 'low' else 'higher'} is better</font>", st["cell"])]
            have = {n: r["values"].get(n) for n in names if r["values"].get(n) is not None}
            best = (min if r["better"] == "low" else max)(have, key=have.get) if len(have) >= 2 else None
            for n in names:
                v = r["values"].get(n)
                cell = "-" if v is None else indian(v)
                row.append(Paragraph(f'<font color="#15803d"><b>{esc(cell)}</b></font>' if n == best else esc(cell), st["cell"]))
            tone = {"lead": "#15803d", "mid": "#b45309", "trail": "#b91c1c", "none": "#64748b"}[standing(r)]
            row += [_p(indian(r["median"]) if r["median"] is not None else "-", st["cell"]),
                    Paragraph(f'<font color="{tone}"><b>{r["rank"]} of {r["n"]}</b></font>' if r["rank"] else "-", st["cell"])]
            data.append(row)
            if i % 2 == 0:
                style.append(("BACKGROUND", (0, i), (0, i), SOFT))
                style.append(("BACKGROUND", (2, i), (-1, i), SOFT))
        first = PAGE_W * 0.26
        rest = (PAGE_W - first) / (len(head) - 1)
        t = Table(data, colWidths=[first] + [rest] * (len(head) - 1), repeatRows=1)
        t.setStyle(TableStyle(style))
        story += [Spacer(1, 10), _p("THE FIGURES", st["label"]), _p("The comparison behind the briefing", st["h2"]),
                  _p("The best figure on each KPI is in green.", st["muted"]), Spacer(1, 4), t]

    if snap["sources"]:
        white = ParagraphStyle("hw2", parent=st["cellb"], textColor=colors.white)
        srows = [[_p(c, white) for c in ("Company", "KPI", "As printed", "Document, page", "How it was confirmed")]]
        for s in snap["sources"]:
            srows.append([_p(s["company"], st["cell"]), _p(s["kpi"], st["cell"]), _p(s["printed"], st["cell"]),
                          _p(f"{s['doc']}, page {s['page']}" if s.get("page") else s["doc"], st["cell"]), _p(s["how"], st["cell"])])
        t = Table(srows, colWidths=[PAGE_W * 0.14, PAGE_W * 0.2, PAGE_W * 0.18, PAGE_W * 0.26, PAGE_W * 0.22], repeatRows=1)
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), BRAND), ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SOFT]), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
        story += [_p("Where the peer figures come from", st["h2"]), t]

    method = [
        "Ratios are worked out from each company's own published totals and its own turnover, so every company is measured the same way. Totals are not ranked, because they depend on company size.",
        "The peer median is taken over the peers only and does not include your company. Rank counts all companies.",
        "Peers report standalone figures; a difference can partly reflect what each company includes in its reporting boundary.",
        "The sentences were written by an AI assistant using only the figures in the comparison, and every figure in them was checked against it. The charts and tables are drawn by code from the same comparison.",
    ]
    story += [_p("About this briefing", st["h2"])] + [Paragraph(esc(m), ParagraphStyle("m", parent=st["small"], leftIndent=9, bulletIndent=0, spaceAfter=2), bulletText="•") for m in method]
    story += [Spacer(1, 6), _p(f"Written {_when(b.get('generated_at'))} by {b.get('generated_by', '')}. PDF created {_when(generated_at)} by {generated_by}.", st["muted"])]

    buf = io.BytesIO()
    foot = _footer(b["fy"], clean(org_name), "Executive briefing", "Year")
    SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm,
                      title=clean(f"Executive briefing {b['fy']}"), author="SustainRepo Peer Benchmarking").build(story, onFirstPage=foot, onLaterPages=foot)
    return buf.getvalue()
