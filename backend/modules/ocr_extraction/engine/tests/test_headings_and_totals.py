"""Group / name / unit heading rows, and waste of no stated type."""
from extractor_core import layout
from extractor_core.normalise import tables_from_grid

from modules.ocr_extraction.ghg_save import environment as saving

GRID = [["Month", "Withdrawal", None, "Discharge", "Reuse"],
        [None, "Borewell", "Tanker", "Effluent to CETP", "Recycled"],
        [None, "KL", "Litres", "ML", "KL"],
        ["Apr-25", 3200, 640000, 0.92, 760],
        ["May-25", 3350, 720000, 0.94, 780],
        ["Jun-25", 3410, 815000, 0.95, 790]]


def test_group_name_and_unit_rows_name_each_column():
    [table] = tables_from_grid("Water", GRID, False)
    assert table.header[1:] == ["Withdrawal - Borewell (KL)", "Withdrawal - Tanker (Litres)",
                                "Discharge - Effluent to CETP (ML)", "Reuse - Recycled (KL)"]
    assert len(table.rows) == 3
    spec = layout.heuristic_spec(table)
    assert spec["shape"] == "column_items" and spec["score"] >= 0.9
    assert spec["item_columns"][2] == {"description": "Withdrawal - Tanker (Litres)", "unit": "Litres", "value_kind": "quantity"}


def test_a_two_row_heading_without_units_is_read_as_before():
    [table] = tables_from_grid("Bills", [["Item", "Value", "Value"], ["Name", "Qty", "Amount"], ["Diesel", 10, 900]], False)
    assert not table.grouped and table.header == ["Item Name", "Value Qty", "Value Amount"]


def test_waste_of_no_stated_type_fills_the_total_only():
    env = {"kind": "waste", "outcome": "disposed", "disposal": "landfilling"}
    keys = saving._streams(env)[0][2]
    assert keys == ["quantity", "waste_disposed_through_landfilling"]
    assert not any("hazardous" in k for values in saving.prefill_waste(env, 5, "kg").values() for k in values)
