"""Approved rows -> the payload Emergent's Save-all receives.

One record per row. Emergent resolves category_id / subcategory_id / emission-factor id from the labels until its JSON
export lets mappings/activity_taxonomy.json carry the real ids (then they are filled here and the labels are only
for display). `fields` holds exactly the formula's field keys plus '<key>_unit', so Save-all can calculate without
re-deriving anything. Rows with review_status 'rejected' are never exported.
"""
from __future__ import annotations



def to_record(row: dict) -> dict:
    g, c, p = row["ghg"], row["calc"], row["period"]
    alloc = p.get("allocation") or [{"period": p["reporting_period"], "share": 1.0}]
    return {
        "row_id": row["row_id"],
        "parent_row_id": row.get("parent_id"),
        "derived": bool(row.get("derived")),
        "facility_id": row["facility"]["id"],
        "reporting_period": p["reporting_period"],
        "period_allocation": alloc,
        "scope": g.get("scope"), "category": g.get("category"), "subcategory": g.get("subcategory"),
        "scope_label": g.get("scope_label"), "category_label": g.get("category_label"), "subcategory_label": g.get("subcategory_label"),
        "category_id": g.get("category_id"), "subcategory_id": g.get("subcategory_id"),
        "modules": row.get("modules", []), "energy": row.get("energy"),
        "activity_id": row.get("activity_id"),
        "formula_id": c.get("formula_id"), "emergent_formula_id": c.get("emergent_formula_id"),
        "ef_method": c.get("ef_method"),
        "fields": c.get("fields", {}),
        "description": row.get("extracted_item"), "original_text": row.get("original_text"),
        "vendor": row.get("vendor"), "invoice_number": row.get("invoice_number"), "document_date": row.get("date"),
        "amount": row.get("amount"), "currency": row.get("currency"),
        "evidence": {"file": row.get("file"), "file_hash": (row.get("source") or {}).get("file_hash"),
                     "page": (row.get("source") or {}).get("page"), "sheet": (row.get("source") or {}).get("sheet"),
                     "excel_row": (row.get("source") or {}).get("row"), "quotes": row.get("evidence", [])[:3]},
        "classification": {"source": row["decision"].get("source"), "level": row["basis"]["classification"]["level"], "tags": row["basis"]["classification"]["tags"],
                           "reason": row["decision"].get("reason")},
        "review": row.get("review") or {"state": row.get("review_status")},
    }


def with_linked(rows: list[dict], ids: set[str], state: str) -> set[str]:
    """`ids` plus their linked lines, except a linked line already decided the opposite way (rejected stays out of an approval,
    approved stays out of a rejection), so a decision made on the linked line itself is never overruled from its main line."""
    keep = "rejected" if state == "approved" else "approved"
    return set(ids) | {r["row_id"] for r in rows if r.get("parent_id") in ids and (r.get("review") or {}).get("state") != keep}


def optional_unresolved(rows: list[dict], ids: set[str]) -> set[str]:
    """Linked (added-automatically) lines that only lack a calculation. They are left out when their main line is approved
    instead of blocking it, and can be completed and added later."""
    return {r["row_id"] for r in rows if r["row_id"] in ids and r.get("derived") and not (r.get("calc") or {}).get("formula_id")
            and (r.get("facility") or {}).get("id") and r.get("reporting_period")}


def approval_blockers(rows: list[dict], ids: set[str]) -> set[str]:
    """Rows among `ids` that cannot be approved yet (no formula, facility or period), plus their parent and companions,
    because a parent and its linked rows are saved together. A linked line that only lacks a calculation does not block."""
    skipped = optional_unresolved(rows, ids)
    bad = {r["row_id"] for r in rows if r["row_id"] in ids and r["row_id"] not in skipped and
           (not (r.get("calc") or {}).get("formula_id") or not (r.get("facility") or {}).get("id") or not r.get("reporting_period"))}
    bad |= {r["parent_id"] for r in rows if r["row_id"] in bad and r.get("parent_id")}
    bad |= {r["row_id"] for r in rows if r.get("parent_id") in bad}
    return bad
