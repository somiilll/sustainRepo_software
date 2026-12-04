"""Layer 1: the PDF's own embedded text. Exact characters and word positions, no AI.

Coordinates are PDF points with a top-left origin (pdfplumber's convention).
"""
from __future__ import annotations

import re
from pathlib import Path

import pdfplumber
import pypdfium2 as pdfium

MIN_TEXT_CHARS = 200     # under this a page is treated as image-only (scan, picture of text)
RENDER_SCALE = 2.0       # 144 dpi page images


def read_pages(pdf_path: Path) -> list[dict]:
    """One row per page: size, words with boxes, and what kind of page it is."""
    pages = []
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages, start=1):
            try:
                raw = page.extract_words(keep_blank_chars=False)
                tables = len(page.find_tables())
            except Exception:  # a page pdfplumber cannot read is handled like a scan
                raw, tables = [], 0
            words = [{"text": w["text"], "x0": round(w["x0"], 2), "x1": round(w["x1"], 2),
                      "top": round(w["top"], 2), "bottom": round(w["bottom"], 2)} for w in raw]
            chars = sum(len(w["text"]) for w in words)
            pages.append({
                "page": i, "width": float(page.width), "height": float(page.height),
                "words": words, "chars": chars, "tables": tables,
                "image_only": chars < MIN_TEXT_CHARS,
            })
            page.flush_cache()
    return pages


_NUMBER_WORD = re.compile(r"^\(?[-–]?\d[\d,]*(?:\.\d+)?%?\)?$")
_YEAR_WORD = re.compile(r"^(19|20)\d\d$")
TABLE_LIKE_LINES = 10      # lines with two or more figures: a page of columns of numbers, ruled or not


def table_like(page: dict) -> bool:
    """True when the page is laid out as columns of figures even though no ruled table was found (designed reports, annexures)."""
    rows: list[list[dict]] = []
    for w in sorted(page.get("words") or [], key=lambda w: (w["top"], w["x0"])):
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 3:
            rows[-1].append(w)
        else:
            rows.append([w])
    hits = 0
    for r in rows:
        figures = [w["text"] for w in r if _NUMBER_WORD.match(w["text"]) and not _YEAR_WORD.match(w["text"])]
        if len(figures) >= 2 and sum(len(f) for f in figures) >= 4:
            hits += 1
    return hits >= TABLE_LIKE_LINES


def needs_reader(page: dict) -> bool:
    """Pages with tables, columns of figures or no usable text go to the structure reader; plain text pages do not."""
    return page["image_only"] or page["tables"] > 0 or table_like(page)


def lines_of(words: list[dict]) -> list[dict]:
    """Group words into text lines (same baseline), left to right."""
    rows: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (w["top"], w["x0"])):
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 3:
            rows[-1].append(w)
        else:
            rows.append([w])
    out = []
    for r in rows:
        r.sort(key=lambda w: w["x0"])
        out.append({"text": " ".join(w["text"] for w in r),
                    "x0": min(w["x0"] for w in r), "x1": max(w["x1"] for w in r),
                    "top": min(w["top"] for w in r), "bottom": max(w["bottom"] for w in r)})
    return out


def subset_pdf(src: Path, page_numbers: list[int], dst: Path) -> None:
    """Write a PDF holding only the given 1-based pages, in that order."""
    pdf = pdfium.PdfDocument(str(src))
    new = pdfium.PdfDocument.new()
    new.import_pages(pdf, [p - 1 for p in page_numbers])
    new.save(str(dst))


def render_page(pdf_path: Path, page_number: int):
    """PIL image of a 1-based page at RENDER_SCALE."""
    pdf = pdfium.PdfDocument(str(pdf_path))
    return pdf[page_number - 1].render(scale=RENDER_SCALE).to_pil().convert("RGB")
