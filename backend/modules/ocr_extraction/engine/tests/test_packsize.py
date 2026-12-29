"""Pack-size conversion: a count of packs becomes a physical quantity only when the activity needs one and the description gives exactly one size."""
from __future__ import annotations

import pytest

from extractor_core import packsize
from extractor_core.config import load
from extractor_core.fields import build_calc

PHYSICAL = {"mass", "volume"}


def item(desc, qty, unit, amount=None):
    return {"description": desc, "quantity": qty, "unit": unit, "amount": amount, "currency": "INR"}


@pytest.mark.parametrize("desc,qty,unit,total,out_unit", [
    ("Commercial LPG Cylinder 19 Kg", 36, "Number", 684, "kg"),
    ("LPG container 47.5kg", 2, "Container", 95, "kg"),
    ("Diesel barrel 200 L", 3, "nos", 600, "litre"),
    ("R-410A refrigerant cylinder 11.3 kg", 4, "Cylinder", 45.2, "kg"),
    ("Cement bag 50 kg", 100, "Bags", 5000, "kg"),
    ("Acetylene cylinder 7 m3", 5, "Nos", 35, "m3"),
    ("Pack of 2 x 5 kg", 3, "pack", 30, "kg"),
])
def test_converts_count_to_physical(desc, qty, unit, total, out_unit):
    out, note, kind = packsize.apply(item(desc, qty, unit), PHYSICAL | {"energy", "gas_volume"})
    assert kind == "converted" and out["unit"] == out_unit and out["quantity"] == pytest.approx(total)
    assert "pack size read" in note


@pytest.mark.parametrize("desc,qty,unit", [
    ("M12 bolt", 100, "Nos"),
    ("Paper 22 HCC 76 micron", 5, "Nos"),
    ("Vessel 500 DWT", 1, "Nos"),
    ("Split AC 1.5 ton", 2, "Nos"),
])
def test_never_invents_a_size(desc, qty, unit):
    out, _, kind = packsize.apply(item(desc, qty, unit), PHYSICAL)
    assert out["quantity"] == qty and kind == "missing"


def test_two_different_sizes_are_ambiguous():
    out, note, kind = packsize.apply(item("Gas cylinder 19 kg refill 5 kg", 2, "Nos"), PHYSICAL)
    assert kind == "ambiguous" and out["quantity"] == 2 and "more than one size" in note


def test_physical_unit_and_count_activities_are_left_alone():
    assert packsize.apply(item("LPG 19 kg", 684, "kg"), PHYSICAL)[2] is None
    assert packsize.apply(item("Laptop 15 kg bag", 3, "Nos"), {"count", "currency"})[2] is None
    assert packsize.apply(item("Electricity 11 kWh", 1000, "Units"), {"energy"})[2] is None


def test_size_must_fit_the_activity_dimension():
    out, _, kind = packsize.apply(item("Diesel drum 10 kWh", 2, "Nos"), {"volume"})
    assert kind == "missing" and out["quantity"] == 2


def test_lpg_row_calculates_from_pack_size():
    act = load().taxonomy.get("fuel.lpg")
    calc = build_calc(act, load().taxonomy.resolve_ghg("fuel.lpg"), item("Commercial LPG Cylinder 19 Kg", 36, "Number", 76888.8))
    assert calc["missing"] == [] and calc["fields"]["qty"] == pytest.approx(684)
    assert any("36 Number x 19 kg" in i for i in calc["info"])


def test_lpg_row_without_size_explains_what_to_enter():
    act = load().taxonomy.get("fuel.lpg")
    calc = build_calc(act, load().taxonomy.resolve_ghg("fuel.lpg"), item("Commercial LPG Cylinder", 36, "Number", 76888.8))
    assert calc["missing"] and any("pack size" in n for n in calc["notes"])


def test_matched_factor_row_uses_pack_size():
    from extractor_core.decider.factors import row_parts
    fm = {"scope": "scope1", "method": "activity", "allowed_units": ["kg", "tonne", "litre"], "name": "LPG", "category": "Stationary Combustion",
          "category_id": "c", "id": "x", "collection": "fuel_database"}
    p = row_parts(fm, item("Commercial LPG Cylinder 19 Kg", 36, "Number", 76888.8))
    assert p["quantity"] == pytest.approx(684) and p["unit"] == "kg" and p["calc"]["missing"] == []
    p = row_parts(fm, item("Commercial LPG Cylinder", 36, "Number", 76888.8))
    assert p["calc"]["missing"] and any("pack size" in n for n in p["calc"]["notes"])
