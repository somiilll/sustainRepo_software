"""One confirmed answer for every line of the same product: which lines qualify and how their rows are rebuilt.

A reviewer's choice is copied, a quantity or amount never is: each line is recalculated from its own data.
"""
from __future__ import annotations

import copy

from extractor_core import rowstate, wastepair
from extractor_core.validate import finish, row_checks

from .edit_override import Override, apply_override


def main_row(rows: list[dict]) -> dict | None:
    """The line's emission row: behind a Waste KPI parent it is the linked line."""
    return next((r for r in rows if r.get("companion") == wastepair.GHG), None) or next((r for r in rows if not r.get("derived")), None)


def is_confirmed(row: dict) -> bool:
    return (row.get("decision") or {}).get("source") == "user"


def is_open(rows: list[dict]) -> bool:
    """Lines already decided by a person (approved, rejected, saved or edited) are left exactly as they are."""
    reviews = [r.get("review") or {} for r in rows]
    return bool(main_row(rows)) and not any(
        rv.get("saved") or rv.get("state") in ("approved", "rejected") for rv in reviews) and not any(is_confirmed(r) for r in rows)


def confirmed_label(source: dict, activity_label) -> str:
    override = (source.get("review") or {}).get("override")
    factor = None if override else (source.get("decision") or {}).get("factor_match")
    return (factor or {}).get("name") or (source.get("ghg") or {}).get("subcategory_label") or activity_label(source.get("activity_id")) or ""


def rebuild_rows(engine, org: str, item: dict, decision: dict, override: Override | None = None, facility: dict | None = None,
                 remember: bool = False) -> list[dict]:
    """The rows of one item after a reviewer's decision."""
    rows = engine.rows_for_item(item, decision, pair=False)
    if facility:
        for r in rows:
            r["facility"] = {"id": facility["id"], "name": facility["name"], "method": "set by reviewer", "confidence": 0.99}
            r["checks"] = row_checks(r, item)
            finish(r, item)
    if override:
        parent = main_row(rows)
        before = parent["ghg"]
        if (parent.get("env") or {}).get("kind") == "water":      # the reviewer says this line is not water
            parent.pop("env")
        apply_override(parent, item, override, remember, org)
        same = before.get("scope") == parent["ghg"]["scope"] and str(before.get("category_label") or "").lower() == parent["ghg"]["category_label"].lower()
        rows = [r for r in rows if r is parent or (same and r.get("derived"))]
        wastepair.follow_category(parent, item)
    rows = wastepair.split(rows, item)
    for r in rows:
        r["review"] = {**(r.get("review") or {}), "state": r["review_status"], "edited": True}
        r["shown"] = rowstate.shown(r)
    return rows


def override_for(source: dict, target: dict) -> Override | None:
    chosen = (source.get("review") or {}).get("override")
    if not chosen:
        return None
    return Override(scope=chosen["scope"], category_id=chosen["category_id"], ef_method=chosen["ef_method"],
                    factor_collection=chosen["factor"]["collection"], factor_id=chosen["factor"]["id"],
                    quantity=target.get("quantity"), unit=target.get("unit"), amount=target.get("amount"), currency=target.get("currency"))


def apply_to(engine, org: str, source: dict, item: dict, rows: list[dict]) -> list[dict]:
    """The target item's new rows carrying the source row's decision. Raises HTTPException when its data cannot feed that factor."""
    decision = {**copy.deepcopy(source["decision"]), "reason": "Same answer as a line you confirmed", "tags": ["confirmed_by_you"]}
    return rebuild_rows(engine, org, item, decision, override_for(source, main_row(rows)))
