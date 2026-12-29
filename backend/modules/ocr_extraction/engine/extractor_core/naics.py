"""NAICS 2017 knowledge for the spend factor names (those names are NAICS titles): definition, products and exclusions."""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache

from . import exclusions
from .config import _json
from .decider.factors import words
from .exclusions import Exclusion, ItemWords

SEARCH_CHARS = 24000      # keeps one industry within the embedding model's input limit
RARE = 3.0                # a match needs one word found in fewer than about 1 in 20 entries
_BOILERPLATE = re.compile(r"This (?:U\.S\. )?industry comprises establishments (?:primarily engaged in )?")


@dataclass(frozen=True)
class Entry:
    text: str
    words: frozenset                       # of the included part only
    excluded: tuple[Exclusion, ...]


@dataclass(frozen=True)
class Industry:
    codes: tuple[str, ...]
    definition: str
    products: tuple[Entry, ...]
    excludes: tuple[tuple[str, str, Exclusion], ...]     # (activity, industry it belongs to, rule)
    title_excludes: tuple[Exclusion, ...]


def _norm(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(name).lower().replace("&", " and ")).strip()


def line_words(text: str) -> frozenset:
    return frozenset(w for w in words(text) if not w.isdigit())


def _entry(text: str) -> Entry:
    return Entry(text, line_words(exclusions.included_text(text)), tuple(exclusions.listed(text)))


def _industry(title: str, codes: list[str], data: dict) -> Industry:
    members = [data["industries"][c] for c in codes]
    titles = data["titles"]
    excludes = [(what, titles.get(see, see), exclusions.activity(what))
                for m in members for what, see in m.get("excludes", []) if see not in codes]
    return Industry(tuple(codes), " ".join(m.get("definition", "") for m in members).strip(),
                    tuple(_entry(i) for m in members for i in m["items"]), tuple(excludes), tuple(exclusions.listed(title)))


@lru_cache(maxsize=1)
def _catalogue() -> dict[str, Industry]:
    """Normalised factor name -> industry."""
    data = _json("naics_2017.json")
    named = {v["title"]: [code] for code, v in data["industries"].items()}
    return {_norm(title): _industry(title, codes, data) for title, codes in {**named, **data["aliases"]}.items()}


def industry(name: str) -> Industry | None:
    return _catalogue().get(_norm(name))


@lru_cache(maxsize=1)
def _rarity() -> dict[str, float]:
    entries = [e for i in _catalogue().values() for e in i.products]
    found = Counter(w for e in entries for w in e.words)
    return {w: math.log(len(entries) / n) for w, n in found.items()}


def _weight(item: ItemWords, entry: Entry) -> float:
    """How well one product description matches the line; 0 when the description itself excludes the item."""
    common = item.every & entry.words
    weights = [_rarity()[w] for w in common]
    if not weights or max(weights) < RARE or any(x.applies(item) for x in entry.excluded):
        return 0.0
    return sum(weights) * math.sqrt(len(common) / len(entry.words))


def search_text(name: str) -> str:
    """What is embedded for meaning search: the definition and products, never the excluded ones."""
    found = industry(name)
    if not found:
        return name
    products = "; ".join(exclusions.included_text(e.text) for e in found.products)
    return f"{name}: {exclusions.included_text(_BOILERPLATE.sub('', found.definition))} Products: {products}"[:SEARCH_CHARS]


def rank(item: ItemWords, names: list[str]) -> list[str]:
    """Names with a product description matching the line, best single description first."""
    scored = []
    for name in names:
        found = industry(name)
        if found and not exclusion(name, item):
            scored.append((max((_weight(item, e) for e in found.products), default=0.0), name))
    return [n for score, n in sorted(scored, key=lambda t: -t[0]) if score]


def exclusion(name: str, item: ItemWords) -> str | None:
    """Why this industry does not cover the line, or None."""
    found = industry(name)
    if not found:
        return None
    for rule in found.title_excludes:
        if rule.applies(item):
            return f"the industry excludes {' '.join(sorted(rule.product))}"
    return next((f"{what} belongs to {see}" for what, see, rule in found.excludes if rule.applies(item)), None)


def _fill(parts: list[str], limit: int | None) -> str:
    out = ""
    for part in parts:
        joined = f"{out}; {part}" if out else part
        if limit is not None and len(joined) > limit:
            return out or part[:limit]
        out = joined
    return out


def describe(name: str, item: ItemWords, limit: int | None = None) -> str:
    """Definition, products and exclusions for the selection models, what is closest to the line first.

    `limit` is in characters; None gives everything.
    """
    found = industry(name)
    if not found:
        return ""
    share = (lambda fraction: None) if limit is None else (lambda fraction: int(limit * fraction))
    definition = _BOILERPLATE.sub("", found.definition)[:share(0.45)]
    relevant = found.excludes if limit is None else [x for x in found.excludes if x[2].product & item.every]
    excluded = _fill([f"{what} (in {see})" for what, see, _ in relevant], share(0.2))
    used = len(definition) + len(excluded)
    products = sorted(found.products, key=lambda e: -_weight(item, e))
    listed = _fill([e.text for e in products], None if limit is None else max(limit - used, 0))
    parts = [("definition", definition), ("products", listed), ("excludes", excluded)]
    return " | ".join(f"{label}: {text}" for label, text in parts if text)
