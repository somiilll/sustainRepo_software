"""Pure helpers for the reader trial: number handling, digit check, cell-vs-page check.

Nothing here calls a network service, so it is covered by offline tests.
"""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from statistics import median

NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")
VALUE = re.compile(r"^[(\[]?[-–+]?[₹$]?\s?\d[\d,]*(?:\.\d+)?\s?%?[)\]]?$")
TAG = re.compile(r"<[^>]+>")
MD = re.compile(r"[*_`#|\\]")


def clean_cell(text: str | None) -> str:
    """Reader cell text without HTML tags and markdown marks, spaces collapsed."""
    t = TAG.sub(" ", text or "")
    t = MD.sub("", t)
    return " ".join(t.split())


def norm_number(token: str) -> str:
    """'1,23,456.70' -> '123456.70'. Digits are kept exactly as printed."""
    return token.replace(",", "").rstrip(".")


def numbers(text: str | None) -> list[str]:
    return [norm_number(m) for m in NUM.findall(clean_cell(text))]


def is_value_cell(text: str | None) -> bool:
    """True when the cell holds one printed figure and nothing else, e.g. '1,23,456', '12.5%', '(40)'.

    These are the KPI values. Header cells such as 'FY 2024-25 Total (A)' are not value
    cells: readers legitimately repeat a merged header over each column it spans.
    """
    return bool(VALUE.match(clean_cell(text)))


def squash(text: str | None) -> str:
    """Letters and digits only, lower case, ligatures expanded. For text equality."""
    t = unicodedata.normalize("NFKC", clean_cell(text)).lower()
    return "".join(ch for ch in t if ch.isalnum())


def digit_check(reader_numbers: list[str], page_numbers: list[str]) -> dict:
    """Compare the numbers a reader returned with the numbers in the page's own text.

    not_on_page: reader numbers the page text does not contain (altered or invented).
    missing:     page numbers the reader did not return.
    Counting is per occurrence, so a value printed twice must be returned twice.
    """
    reader, page = Counter(reader_numbers), Counter(page_numbers)
    not_on_page = reader - page
    missing = page - reader
    return {
        "reader_total": sum(reader.values()),
        "page_total": sum(page.values()),
        "not_on_page": sorted(not_on_page.elements()),
        "missing": sorted(missing.elements()),
    }


def words_in_boxes(words: list[dict], boxes: list[dict], pad: float = 1.5) -> list[dict]:
    """Page words whose centre lies inside any of the boxes ({x, y, w, h}, top-left origin)."""
    hit = []
    for w in words:
        cx, cy = (w["x0"] + w["x1"]) / 2, (w["top"] + w["bottom"]) / 2
        for b in boxes:
            if b["x"] - pad <= cx <= b["x"] + b["w"] + pad and b["y"] - pad <= cy <= b["y"] + b["h"] + pad:
                hit.append(w)
                break
    return hit


def cell_matches_page(cell_text: str, words: list[dict], boxes: list[dict]) -> tuple[bool, str]:
    """Does the page text under the cell's own box say what the reader says the cell holds?"""
    under = words_in_boxes(words, boxes)
    under.sort(key=lambda w: (round(w["top"] / 3), w["x0"]))
    page_text = " ".join(w["text"] for w in under)
    return squash(cell_text) == squash(page_text), page_text


def column_shifts(cells: list[dict]) -> list[dict]:
    """Cells whose box does not sit in the horizontal band of their column.

    cells: [{row, col, x0, x1, ...}] for one table. A column's band is the median
    left and right edge of its cells; a cell whose centre is outside it is suspect.
    Columns with under 3 boxed cells are skipped (not enough to judge).
    """
    by_col: dict[int, list[dict]] = {}
    for c in cells:
        by_col.setdefault(c["col"], []).append(c)
    out = []
    for col_cells in by_col.values():
        if len(col_cells) < 3:
            continue
        lo = median(c["x0"] for c in col_cells)
        hi = median(c["x1"] for c in col_cells)
        slack = max(4.0, (hi - lo) * 0.5)
        for c in col_cells:
            centre = (c["x0"] + c["x1"]) / 2
            if centre < lo - slack or centre > hi + slack:
                out.append(c)
    return out
