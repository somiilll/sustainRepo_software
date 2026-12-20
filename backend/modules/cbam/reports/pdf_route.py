"""PDF parts of the operator report: the production-route diagram and the inputs, outputs and activity data of each process."""
import textwrap

from reportlab.graphics.shapes import Drawing, Line, Polygon, PolyLine, Rect, String
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import KeepTogether, Paragraph, Spacer, Table, TableStyle

GREEN = colors.HexColor("#14532D")
GREY = colors.HexColor("#64748B")
BOX_W, BOX_H, GAP_X, GAP_Y, PAD = 124, 46, 56, 34, 14
AVAILABLE_W = 760

TYPE_LABEL = {"raw_material": "Raw material", "fuel": "Fuel", "electricity": "Electricity", "intermediate_product": "Intermediate product",
              "precursor_product": "Precursor", "waste_gas": "Waste gas", "final_product": "Final product", "heat": "Heat"}
UNIT = {"electricity": "MWh", "waste_gas": "TJ", "heat": "TJ"}


def _route(inst: dict) -> dict | None:
    routes = inst.get("routes") or []
    route = next((r for r in routes if r["id"] == inst.get("route_id")), routes[0] if routes else None)
    if not route:
        return None
    known = {p["id"] for p in inst["processes"]}
    nodes = [n for n in route.get("nodes", []) if n.get("process_id") in known]
    ids = {n["id"] for n in nodes}
    return {**route, "nodes": nodes, "links": [l for l in route.get("links", []) if l["from"] in ids and l["to"] in ids]}


def _levels(route: dict, utility: set[str] = frozenset()) -> dict[str, int]:
    """Step of each node. Links to or from an energy process (no CN code) are left out, so loops such as waste gas to power plant to sinter do not bend the layout."""
    parents: dict[str, list[str]] = {n["id"]: [] for n in route["nodes"]}
    for l in route.get("links", []):
        if l["from"] in parents and l["to"] in parents and l["from"] not in utility and l["to"] not in utility:
            parents[l["to"]].append(l["from"])
    level: dict[str, int] = {}

    def depth(nid: str, seen=()) -> int:
        if nid in level:
            return level[nid]
        level[nid] = 0 if nid in seen or not parents[nid] else 1 + max(depth(p, seen + (nid,)) for p in parents[nid])
        return level[nid]

    for nid in parents:
        depth(nid)
    for l in route.get("links", []):
        if l["from"] in utility and l["to"] in level:
            level[l["from"]] = level[l["to"]]
    return level


def _arrow(d: Drawing, pts: list[tuple[float, float]]) -> None:
    d.add(PolyLine([c for p in pts for c in p], strokeColor=GREY, strokeWidth=1))
    (x0, y0), (x, y) = pts[-2], pts[-1]
    dx, dy = (x - x0) / max(abs(x - x0), abs(y - y0), 1), (y - y0) / max(abs(x - x0), abs(y - y0), 1)
    d.add(Polygon([x, y, x - 5 * dx - 3 * dy, y - 5 * dy + 3 * dx, x - 5 * dx + 3 * dy, y - 5 * dy - 3 * dx], fillColor=GREY, strokeColor=GREY))


def _label(proc_id: str, inst: dict, kinds: tuple[str, ...]) -> str:
    prods = {p["id"]: p.get("name") for p in inst.get("products", [])}
    proc = next((p for p in inst["processes"] if p["id"] == proc_id), {})
    return ", ".join(prods.get(o.get("product_id"), "") for o in proc.get("outputs", []) if o.get("type") in kinds and o.get("product_id"))


def _link_label(inst: dict, src: str, dst: str) -> str:
    procs = {p["id"]: p for p in inst["processes"]}
    prods = {p["id"]: p.get("name") for p in inst.get("products", [])}
    made = {o.get("product_id") for o in procs.get(src, {}).get("outputs", [])}
    used = {i.get("product_id") for i in procs.get(dst, {}).get("inputs", [])}
    return ", ".join(prods.get(pid, "") for pid in made & used if pid)


def route_diagram(inst: dict) -> Drawing | None:
    """Boxes in columns by step, arrows between them. An arrow that skips a column runs along the top, never behind a box."""
    route = _route(inst)
    if not route or not route.get("nodes"):
        return None
    procs = {p["id"]: p for p in inst["processes"]}
    proc_of = {n["id"]: n["process_id"] for n in route["nodes"]}
    utility = {nid for nid, pid in proc_of.items() if not procs.get(pid, {}).get("cn_code")}
    level = _levels(route, utility)
    cols = max(level.values()) + 1
    rows: dict[int, list[dict]] = {}
    for n in sorted(route["nodes"], key=lambda n: (n.get("y", 0), n.get("x", 0))):
        rows.setdefault(level[n["id"]], []).append(n)
    n_rows = max(len(v) for v in rows.values())
    lane = 26
    back = [l for l in route.get("links", []) if l["from"] in proc_of and l["to"] in proc_of and level[l["to"]] < level[l["from"]]]
    width = PAD * 2 + cols * BOX_W + (cols - 1) * GAP_X
    height = PAD * 2 + lane + n_rows * (BOX_H + 14) + (n_rows - 1) * GAP_Y + 8 * len(back)
    d = Drawing(width, height)
    pos: dict[str, tuple[float, float]] = {}
    for lv, nodes in rows.items():
        for r, n in enumerate(nodes):
            x = PAD + lv * (BOX_W + GAP_X)
            y = height - PAD - lane - BOX_H - r * (BOX_H + 14 + GAP_Y)
            pos[n["id"]] = (x, y)
    lane_y = height - PAD - 8
    for l in route.get("links", []):
        if l["from"] not in pos or l["to"] not in pos:
            continue
        (x1, y1), (x2, y2) = pos[l["from"]], pos[l["to"]]
        a, b = (x1 + BOX_W, y1 + BOX_H / 2), (x2, y2 + BOX_H / 2)
        gap1, gap2 = a[0] + GAP_X / 2, b[0] - GAP_X / 2
        if level[l["to"]] == level[l["from"]]:
            cx = x1 + BOX_W / 2
            _arrow(d, [(cx, y1 + BOX_H), (cx, y2)] if y1 < y2 else [(cx, y1), (cx, y2 + BOX_H)])
            continue
        if l in back:
            k = back.index(l)
            low = PAD + 8 * (len(back) - k) - 4
            _arrow(d, [(x1 + BOX_W / 2 - 6 + 12 * (k % 2), y1), (x1 + BOX_W / 2 - 6 + 12 * (k % 2), low), (x2 + BOX_W / 2 - 6 + 12 * ((k + 1) % 2), low), (x2 + BOX_W / 2 - 6 + 12 * ((k + 1) % 2), y2)])
            continue
        if level[l["to"]] - level[l["from"]] == 1:
            _arrow(d, [a, (gap1, a[1]), (gap1, b[1]), b])
        else:
            _arrow(d, [a, (gap1, a[1]), (gap1, lane_y), (gap2, lane_y), (gap2, b[1]), b])
        text = _link_label(inst, proc_of[l["from"]], proc_of[l["to"]])
        if text:
            d.add(String(gap2 + 3 if level[l["to"]] - level[l["from"]] > 1 else gap1 + 3, b[1] + 3, textwrap.shorten(text, 18, placeholder="…"), fontSize=5.5, fillColor=GREY))
    for n in route["nodes"]:
        x, y = pos[n["id"]]
        proc = procs.get(n["process_id"], {})
        d.add(Rect(x, y, BOX_W, BOX_H, rx=5, ry=5, fillColor=colors.HexColor("#ECFDF5"), strokeColor=GREEN, strokeWidth=1))
        for i, line in enumerate(textwrap.wrap(proc.get("name", "?"), 24)[:2]):
            d.add(String(x + BOX_W / 2, y + BOX_H / 2 + 4 - i * 10, line, fontSize=8, fontName="Helvetica-Bold", textAnchor="middle", fillColor=GREEN))
        final = _label(n["process_id"], inst, ("final_product",))
        if final:
            d.add(String(x + BOX_W / 2, y - 9, textwrap.shorten(f"Final: {final}", 34, placeholder="…"), fontSize=6.5, textAnchor="middle", fillColor=colors.HexColor("#0F766E")))
            d.add(Line(x + BOX_W / 2, y, x + BOX_W / 2, y - 3, strokeColor=colors.HexColor("#0F766E")))
    if width > AVAILABLE_W:
        k = AVAILABLE_W / width
        d.scale(k, k)
    return d


def _num(v) -> str:
    if v is None or v == "":
        return "-"
    try:
        return f"{float(v):,.2f}".rstrip("0").rstrip(".")
    except (TypeError, ValueError):
        return str(v)


def _io_rows(inst: dict, items: list[dict]) -> list[list[str]]:
    prods = {p["id"]: p for p in inst.get("products", [])}
    rows = []
    for it in items:
        t = it.get("type", "")
        label = TYPE_LABEL.get(t, t.replace("_", " ").capitalize())
        if t == "precursor_product" and "purchased" in (it.get("sources") or []):
            label = "Precursor (purchased)"
        basis = it.get("data_basis") or it.get("ef_source") or ""
        if t == "fuel":
            for fuel in it.get("fuels") or []:
                fd = (it.get("data") or {}).get(fuel, {})
                rows.append([label, fuel, _num(fd.get("quantity")), "t", fd.get("quantity_source") or it.get("ef_source") or ""])
            continue
        name = (prods.get(it.get("product_id")) or {}).get("name") or ("Grid / own electricity" if t == "electricity" else label)
        cn = (prods.get(it.get("product_id")) or {}).get("cn_code")
        rows.append([label, f"{name} ({cn})" if cn else name, _num(it.get("quantity")), it.get("unit") or UNIT.get(t, "t"),
                     it.get("quantity_source") or basis])
    return rows


def _grid(data: list[list[str]], widths: list[float]) -> Table:
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), GREEN), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F6F8F7")]), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (2, 1), (2, -1), "RIGHT")]))
    return t


def process_sections(inst: dict, res: dict) -> list:
    """For each process: its activity data, inputs and outputs, in the order of the production route."""
    ss = getSampleStyleSheet()
    route = _route(inst)
    order = [n["process_id"] for n in sorted(route["nodes"], key=lambda n: (_levels(route)[n["id"]], n.get("y", 0)))] if route else []
    procs = sorted(inst["processes"], key=lambda p: order.index(p["id"]) if p["id"] in order else len(order))
    results = {p["process_id"]: p for p in res["processes"]}
    out: list = []
    for i, p in enumerate(procs, 1):
        r = results.get(p["id"], {})
        head = f"{i}. {p['name']}" + (f" · CN {p['cn_code']}" if p.get("cn_code") else "")
        activity = [f"Activity level: {_num(r.get('activity_level_t'))} t", f"Electricity: {_num(r.get('el_mwh'))} MWh"]
        if r.get("see") is not None and not r.get("utility"):
            activity.append(f"SEE {_num(r['see'])} · SEFA {_num(r.get('sefa'))} tCO2e/t")
        header = ["Type", "Item", "Quantity", "Unit", "Data source"]
        widths = [90, 230, 80, 40, 250]
        parts = [Paragraph(f"<b>{head}</b>", ss["Heading4"]), Paragraph(" · ".join(activity), ss["Normal"]), Spacer(1, 3)]
        for title, key in (("Inputs", "inputs"), ("Outputs", "outputs")):
            rows = _io_rows(inst, p.get(key) or [])
            parts += [Paragraph(f"<font size=8 color='#64748b'>{title}</font>", ss["Normal"]), _grid([header] + (rows or [["-", "None", "", "", ""]]), widths), Spacer(1, 3)]
        out += [KeepTogether(parts), Spacer(1, 4)]
    return out
