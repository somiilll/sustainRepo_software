"""Proof images: the source page with the evidence highlighted."""
from __future__ import annotations

import io
from pathlib import Path

from PIL import ImageDraw

from .textlayer import RENDER_SCALE, render_page

MAIN = ((250, 204, 21, 110), (202, 138, 4, 255))       # the cited value or sentence: yellow
SUPPORT = ((16, 185, 129, 55), (21, 128, 61, 255))     # its row label and column header: green
MARGIN = 70                                            # px of page kept around the evidence when cropping
MIN_SHARE = 0.55                                       # a crop is at least this share of the page width


def render(pdf_path: Path, page: int, main: list[dict], support: list[dict] | None = None, crop: bool = False, fmt: str = "PNG") -> bytes:
    """PNG (or JPEG, for the evidence pack) of the page with `main` boxes in yellow and `support` boxes in green. Boxes are PDF points."""
    img = render_page(pdf_path, page)
    draw = ImageDraw.Draw(img, "RGBA")
    s = RENDER_SCALE
    drawn = []
    for boxes, (fill, outline) in ((support or [], SUPPORT), (main, MAIN)):
        for b in boxes:
            rect = [b["x"] * s - 3, b["y"] * s - 3, (b["x"] + b["w"]) * s + 3, (b["y"] + b["h"]) * s + 3]
            draw.rectangle(rect, fill=fill, outline=outline, width=2)
            drawn.append(rect)
    if crop and drawn:
        top = max(0, min(r[1] for r in drawn) - MARGIN)
        bottom = min(img.height, max(r[3] for r in drawn) + MARGIN)
        # Horizontally: the evidence with its row label and header, but never a sliver narrower than MIN_SHARE of the page.
        left, right = min(r[0] for r in drawn) - MARGIN, max(r[2] for r in drawn) + MARGIN
        want = max(right - left, img.width * MIN_SHARE)
        mid = (left + right) / 2
        left = max(0, min(mid - want / 2, img.width - want))
        img = img.crop((int(left), int(top), int(min(img.width, left + want)), int(bottom)))
    buf = io.BytesIO()
    if fmt == "JPEG":
        img.save(buf, "JPEG", quality=82)
    else:
        img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def render_sized(pdf_path: Path, page: int, main: list[dict], support: list[dict] | None = None, crop: bool = True) -> tuple[bytes, int, int]:
    """JPEG bytes with the pixel width and height, for placing in a PDF."""
    from PIL import Image
    data = render(pdf_path, page, main, support, crop, fmt="JPEG")
    w, h = Image.open(io.BytesIO(data)).size
    return data, w, h
