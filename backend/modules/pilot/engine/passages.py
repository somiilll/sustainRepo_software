"""Turn pages into passages: the units that are searched, shown to the AI and cited.

A passage is either a block of running text or (part of) one table. Every passage keeps
where it sits on the page so an answer can be traced back to it. All boxes are stored in
PDF points, top-left origin: {x, y, w, h}.
"""
from __future__ import annotations

from .checks import clean_cell, digit_check, is_value_cell, numbers
from .textlayer import lines_of

TEXT_CHARS = 1400        # target size of a text passage
TABLE_ROWS = 40          # body rows per table passage; the header row is repeated on each part
CONTEXT_CHARS = 300


def _scale(boxes: list[dict] | None, sx: float, sy: float) -> list[dict]:
    return [{"x": round(b["x"] * sx, 2), "y": round(b["y"] * sy, 2),
             "w": round(b["w"] * sx, 2), "h": round(b["h"] * sy, 2)} for b in (boxes or [])]


def from_text_layer(page: dict) -> list[dict]:
    """Passages for a plain text page, straight from the PDF's own text."""
    out, buf = [], []

    def flush():
        if buf:
            out.append({"kind": "text", "page": page["page"], "source": "text_layer",
                        "text": "\n".join(l["text"] for l in buf),
                        "boxes": [{"x": min(l["x0"] for l in buf), "y": min(l["top"] for l in buf),
                                   "w": max(l["x1"] for l in buf) - min(l["x0"] for l in buf),
                                   "h": max(l["bottom"] for l in buf) - min(l["top"] for l in buf)}]})
            buf.clear()

    prev = None
    for line in lines_of(page["words"]):
        gap = line["top"] - prev["bottom"] if prev else 0
        if buf and (sum(len(l["text"]) for l in buf) > TEXT_CHARS or gap > 14):
            flush()
        buf.append(line)
        prev = line
    flush()
    return out


def from_reader(page: dict, structure: dict) -> list[dict]:
    """Passages for a page the structure reader handled. `page` is the text-layer row for the same page."""
    sx = page["width"] / (structure.get("width") or page["width"])
    sy = page["height"] / (structure.get("height") or page["height"])
    page_numbers = numbers(" ".join(w["text"] for w in page["words"]))
    out: list[dict] = []
    buf: list[dict] = []
    last_heading, last_text = "", ""

    def flush():
        if buf:
            out.append({"kind": "text", "page": page["page"], "source": "reader",
                        "text": "\n".join(clean_cell(i["md"]) for i in buf),
                        "boxes": [b for i in buf for b in _scale(i["bbox"], sx, sy)]})
            buf.clear()

    for it in structure["items"]:
        kind = it["type"]
        if kind in ("header", "footer"):
            continue
        if kind != "table":
            text = clean_cell(it["md"])
            if not text:
                continue
            if kind == "heading":
                flush()
                last_heading = text
            else:
                last_text = text
            buf.append(it)
            if sum(len(i["md"]) for i in buf) > TEXT_CHARS:
                flush()
            continue
        flush()
        rows = [[clean_cell(c) for c in row] for row in it.get("rows") or []]
        cells = [[_scale(c, sx, sy) or None for c in row] for row in it.get("cells") or []]
        if not rows:
            continue
        context = " ".join(t for t in (last_heading, last_text if last_text != last_heading else "") if t)[-CONTEXT_CHARS:]
        table_box = _scale(it["bbox"], sx, sy)
        body = list(range(1, len(rows)))
        parts = [body[i:i + TABLE_ROWS] for i in range(0, len(body), TABLE_ROWS)] or [[]]
        for part in parts:
            idx = [0] + part
            part_rows = [rows[i] for i in idx]
            part_cells = [cells[i] if i < len(cells) else [None] * len(rows[i]) for i in idx]
            values = [n for row in part_rows for c in row if is_value_cell(c) for n in numbers(c)]
            unverified = [] if page["image_only"] else digit_check(values, page_numbers)["not_on_page"]
            out.append({
                "kind": "table", "page": page["page"], "source": "reader", "context": context,
                "rows": part_rows, "cells": part_cells, "row_index": idx, "boxes": table_box,
                "text": context + "\n" + "\n".join(" | ".join(r) for r in part_rows),
                # figures the reader returned that the page's own text does not contain: never shown as fact
                "unverified_numbers": unverified,
            })
    flush()
    return out


def build(pages: list[dict], structures: dict[int, dict]) -> list[dict]:
    """All passages of a document, in page order, each with a stable index."""
    out = []
    for page in pages:
        structure = structures.get(page["page"])
        made = from_reader(page, structure) if structure else from_text_layer(page)
        for p in made:
            p["checked"] = not page["image_only"]   # False: scanned page, nothing to cross-check against
            p["n"] = len(out)
            out.append(p)
    return out
