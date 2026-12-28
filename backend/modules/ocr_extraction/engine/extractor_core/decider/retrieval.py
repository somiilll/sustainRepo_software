"""Builds the factor list for one line from several search methods, merged so that names found by more methods rank higher.

Only factors that already passed the scope, unit and data checks are searched: a method can add or re-order, never remove.
"""
from __future__ import annotations

from functools import lru_cache

from .. import hsn, naics
from ..config import _json
from .factors import item_text, words

TOP = 40             # names each search method contributes
RRF_K = 60           # reciprocal rank fusion constant

_semantic_source = None


def set_semantic_source(fn) -> None:
    """The host app supplies fn(query, factor names, spent) -> names ordered by closeness in meaning ([] when unavailable).
    It adds a usage record to `spent` for every paid call."""
    global _semantic_source
    _semantic_source = fn


@lru_cache(maxsize=1)
def _taxonomy() -> dict:
    return _json("product_taxonomy.json")


def _named(entries: list[dict]) -> dict[str, list[dict]]:
    by_name: dict[str, list[dict]] = {}
    for e in entries:
        by_name.setdefault(e["name"].strip().lower(), []).append(e)
    return by_name


def _by_meaning(query: str, entries: list[dict], spent: list[dict]) -> list[dict]:
    if not (_semantic_source and query and entries):
        return []
    by_name = _named(entries)
    return [e for name in _semantic_source(query, list(by_name), spent)[:TOP] for e in by_name.get(name, [])]


def _by_industry_entries(wanted: frozenset, entries: list[dict]) -> list[dict]:
    by_name = _named(entries)
    return [e for name in naics.rank(wanted, list(by_name))[:TOP] for e in by_name[name]]


def wanted_words(item: dict) -> frozenset:
    """The words that say what the line is, as matched against industry index entries."""
    reading = item.get("_described") or {}
    return naics.line_words(" ".join([item_text(item), reading.get("product", ""), *reading.get("synonyms", [])]))


def _by_words(query: str, entries: list[dict]) -> list[dict]:
    wanted = words(query)
    scored = sorted(((len(words(e["name"]) & wanted), len(e["name"]), i) for i, e in enumerate(entries)), key=lambda t: (-t[0], t[1]))
    return [entries[i] for common, _, i in scored[:TOP] if common]


def _by_text(query: str, entries: list[dict], spent: list[dict]) -> list[dict]:
    return _by_meaning(query, entries, spent) or _by_words(query, entries)


def _hsn_hits(item: dict, entries: list[dict], spent: list[dict]) -> list[dict]:
    chapter = hsn.chapter(item.get("hsn"))
    return _by_text(chapter["title"], entries, spent) if chapter else []


def _taxonomy_hits(reading: dict, entries: list[dict], idx) -> list[dict]:
    tables = _taxonomy()
    sectors = {*tables["material"].get(reading.get("material"), []), *tables["function"].get(reading.get("function"), [])}
    query = " ".join(str(reading.get(k) or "") for k in ("family", "material_detail", "product", "form"))
    return _by_words(query, [e for e in entries if idx.sector_of(e) in sectors]) if sectors else []


def _query(item: dict, reading: dict) -> str:
    return " ".join(str(x) for x in [item_text(item), reading.get("plain"), reading.get("family"), reading.get("material_detail")] if x)[:1000]


def _fuse(rankings: list[list[dict]]) -> list[dict]:
    scores: dict[str, float] = {}
    found: dict[str, dict] = {}
    for ranking in rankings:
        for position, e in enumerate(ranking):
            scores[e["id"]] = scores.get(e["id"], 0.0) + 1 / (RRF_K + position)
            found[e["id"]] = e
    return [found[i] for i in sorted(scores, key=lambda i: -scores[i])]


def candidate_pool(idx, item: dict, cands: list[dict], industry: list[list[dict]], limit: int, spent: list[dict],
                   suggestion: dict | None = None) -> list[dict]:
    """`industry` holds the candidates of each likely sector, best sector first."""
    reading = item.get("_described") or {}
    extra = " ".join([reading.get("plain", ""), *reading.get("synonyms", [])])
    keyword = idx.rank(item, cands, extra, matching_only=True)
    rankings = [[suggestion] if suggestion else [],
                keyword[:TOP],
                _by_meaning(_query(item, reading), cands, spent),
                _by_industry_entries(wanted_words(item), cands),
                _hsn_hits(item, cands, spent),
                _taxonomy_hits(reading, cands, idx),
                [e for members in industry for e in idx.rank(item, members, extra)]]
    pool = _fuse(rankings)
    if len(cands) <= limit or not pool:          # everything fits (or nothing was found): no candidate is left out
        chosen = {e["id"] for e in pool}
        pool += [e for e in idx.rank(item, cands, extra) if e["id"] not in chosen]
    return pool[:limit]
