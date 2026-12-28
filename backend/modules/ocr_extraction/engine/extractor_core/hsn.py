"""HSN (goods) and SAC (services) codes to their chapter title and likely factor sectors. A code is a hint: suppliers mistype them."""
from __future__ import annotations

from functools import lru_cache

from .config import _json


@lru_cache(maxsize=1)
def _chapters() -> dict:
    return _json("hsn_chapters.json")["chapters"]


def chapter(code) -> dict | None:
    """{'title', 'sectors'} of the most specific entry for the code (4 digits for services, otherwise 2)."""
    digits = "".join(c for c in str(code or "") if c.isdigit())
    if len(digits) < 4:
        return None
    hit = _chapters().get(digits[:4]) or _chapters().get(digits[:2])
    return {"title": hit[0], "sectors": hit[1]} if hit else None
