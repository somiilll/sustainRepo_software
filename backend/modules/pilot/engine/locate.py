"""Find where a quoted piece of evidence sits on the page, so it can be highlighted.

Two ways: a quote is matched against the page's own words (text), or a table cell is
taken by its row and column (tables). Both return boxes in PDF points: {x, y, w, h}.
"""
from __future__ import annotations

from .checks import is_value_cell, numbers, squash

PAD = 1.5


def _inside(word: dict, boxes: list[dict]) -> bool:
    cx, cy = (word["x0"] + word["x1"]) / 2, (word["top"] + word["bottom"]) / 2
    return any(b["x"] - PAD <= cx <= b["x"] + b["w"] + PAD and b["y"] - PAD <= cy <= b["y"] + b["h"] + PAD for b in boxes)


def _line_boxes(words: list[dict]) -> list[dict]:
    """One box per text line covered by the words."""
    rows: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (w["top"], w["x0"])):
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 3:
            rows[-1].append(w)
        else:
            rows.append([w])
    return [{"x": min(w["x0"] for w in r), "y": min(w["top"] for w in r),
             "w": max(w["x1"] for w in r) - min(w["x0"] for w in r),
             "h": max(w["bottom"] for w in r) - min(w["top"] for w in r)} for r in rows]


def find_quote(words: list[dict], quote: str, within: list[dict] | None = None) -> list[dict] | None:
    """Boxes of the first place the quote appears in the page words, or None.

    Matching ignores spacing, case, punctuation and ligatures, but every letter and digit
    must be present in order. A match inside `within` (the passage's own area) is preferred.
    """
    target = squash(quote)
    if not target or not words:
        return None
    ordered = sorted(words, key=lambda w: (round(w["top"] / 3), w["x0"]))
    parts = [squash(w["text"]) for w in ordered]
    joined, owner = "", []
    for i, part in enumerate(parts):
        joined += part
        owner += [i] * len(part)
    hits, start = [], joined.find(target)
    while start != -1:
        matched = [ordered[i] for i in sorted(set(owner[start:start + len(target)]))]
        hits.append(matched)
        start = joined.find(target, start + 1)
    if not hits:
        return None
    if within:
        for matched in hits:
            if all(_inside(w, within) for w in matched):
                return _line_boxes(matched)
    return _line_boxes(hits[0])


def cell_evidence(passage: dict, row: int, col: int) -> dict | None:
    """The cell at (row, col) of a table passage with its row label and column header.

    Returns {"value", "label", "header", "boxes", "label_boxes", "header_boxes"} or None when out of range.
    """
    rows, cells = passage.get("rows") or [], passage.get("cells") or []
    if not (0 <= row < len(rows)) or not (0 <= col < len(rows[row])):
        return None

    def boxes(r: int, c: int) -> list[dict]:
        return (cells[r][c] or []) if r < len(cells) and c < len(cells[r]) else []

    # the row's label: the leftmost cell that is words, not a figure or a serial number (so a unit column is never the label)
    label_col = next((c for c in range(col) if rows[row][c] and not is_value_cell(rows[row][c].rstrip("."))), None)
    return {
        "value": rows[row][col],
        "label": rows[row][label_col] if label_col is not None else "",
        "header": rows[0][col] if row != 0 and col < len(rows[0]) else "",
        "boxes": boxes(row, col),
        "label_boxes": boxes(row, label_col) if label_col is not None else [],
        "header_boxes": boxes(0, col) if row != 0 else [],
    }


def quote_fits(quote: str, text: str) -> bool:
    """The quote is literally part of the text, and brings no figure the text does not have."""
    return bool(squash(quote)) and squash(quote) in squash(text) and not (set(numbers(quote)) - set(numbers(text)))
