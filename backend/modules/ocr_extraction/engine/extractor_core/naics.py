"""NAICS 2017 product descriptions for the spend factor names (those names are NAICS titles): the products of each industry."""
from __future__ import annotations

import math
import re
from collections import Counter
from functools import lru_cache

from .config import _json
from .decider.factors import words

SEARCH_CHARS = 24000      # keeps one industry within the embedding model's input limit; all current ones fit
RARE = 3.0                # a match needs one word found in fewer than about 1 in 20 entries


def _norm(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(name).lower().replace("&", " and ")).strip()


@lru_cache(maxsize=1)
def _industries() -> dict[str, list[str]]:
    """Normalised factor name -> product descriptions."""
    data = _json("naics_2017.json")
    codes = data["industries"]
    out = {_norm(v["title"]): v["items"] for v in codes.values()}
    for alias, members in data["aliases"].items():
        out[_norm(alias)] = [entry for code in members for entry in codes[code]["items"]]
    return out


def line_words(text: str) -> frozenset:
    return frozenset(w for w in words(text) if not w.isdigit())


@lru_cache(maxsize=None)
def _entry_words(name: str) -> tuple[tuple[str, frozenset], ...]:
    return tuple((entry, line_words(entry)) for entry in _industries().get(name, []))


@lru_cache(maxsize=1)
def _rarity() -> dict[str, float]:
    found = Counter(w for name in _industries() for _, ws in _entry_words(name) for w in ws)
    total = sum(len(v) for v in _industries().values())
    return {w: math.log(total / n) for w, n in found.items()}


def _weight(wanted: frozenset, entry: frozenset) -> float:
    common = wanted & entry
    weights = [_rarity()[w] for w in common]
    return sum(weights) * math.sqrt(len(common) / len(entry)) if weights and max(weights) >= RARE else 0.0


def search_text(name: str) -> str:
    entries = _industries().get(_norm(name))
    return f"{name}: {'; '.join(entries)}"[:SEARCH_CHARS] if entries else name


def rank(wanted: frozenset, names: list[str]) -> list[str]:
    """Names with a product description matching the line, best single description first."""
    scored = ((max((_weight(wanted, ws) for _, ws in _entry_words(_norm(n))), default=0.0), n) for n in names)
    return [n for score, n in sorted(scored, key=lambda t: -t[0]) if score]


def products(name: str, wanted: frozenset, limit: int | None = None) -> str:
    """The industry's product descriptions, the closest to the line first; `limit` is in characters (None keeps all)."""
    entries = sorted(_entry_words(_norm(name)), key=lambda e: -_weight(wanted, e[1]))
    out = ""
    for entry, _ in entries:
        joined = f"{out}; {entry}" if out else entry
        if limit is not None and len(joined) > limit:
            return out or entry[:limit]
        out = joined
    return out
