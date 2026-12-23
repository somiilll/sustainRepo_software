"""An unresolved linked line must not block its main line; a main line missing facility/period still blocks everything."""
from extractor_core.export import approval_blockers, optional_unresolved

FAC = {"id": "f1"}


def rows(parent_ok=True, child_formula=False):
    parent = {"row_id": "r0", "calc": {"formula_id": "s1_heat" if parent_ok else None}, "facility": FAC, "reporting_period": "2024-06"}
    child = {"row_id": "r1", "parent_id": "r0", "derived": True, "calc": {"formula_id": "s3_activity" if child_formula else None}, "facility": FAC, "reporting_period": "2024-06"}
    return [parent, child]


def test_unresolved_linked_line_is_left_out_not_blocking():
    r = rows()
    assert approval_blockers(r, {"r0", "r1"}) == set()
    assert optional_unresolved(r, {"r0", "r1"}) == {"r1"}


def test_resolved_linked_line_is_saved_with_its_parent():
    r = rows(child_formula=True)
    assert approval_blockers(r, {"r0", "r1"}) == set() and optional_unresolved(r, {"r0", "r1"}) == set()


def test_unresolved_main_line_still_blocks_itself_and_its_linked_line():
    r = rows(parent_ok=False)
    assert approval_blockers(r, {"r0", "r1"}) == {"r0", "r1"}


def test_linked_line_without_facility_or_period_still_blocks():
    r = rows()
    r[1]["reporting_period"] = None
    assert approval_blockers(r, {"r0", "r1"}) == {"r0", "r1"} and optional_unresolved(r, {"r0", "r1"}) == set()
