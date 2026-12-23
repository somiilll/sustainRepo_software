"""A fuel line is Ready only in a unit its factor accepts; energy/mass/volume are bridged with the fuel's own calorific value and density."""
from __future__ import annotations

import pytest

from extractor_core.decider.factors import FactorIndex
from extractor_core.fuelfit import convert
from extractor_core.pipeline import Engine

from conftest import item
from test_rows import rows_for

GAS = {"collection": "fuel_database", "id": "ng", "name": "Natural Gas", "scope": "scope1", "category": "Stationary Combustion", "category_id": "c",
       "method": "activity", "allowed_units": ["kg", "g", "t", "L", "kl", "ml", "m3", "cm3"], "activity_type": None, "region": "India", "year": "2024",
       "density": 0.0007, "calorific_value": 4.8e-05, "calorific_value_unit": "TJ/kg"}


def test_energy_becomes_mass_with_calorific_value():
    st, q, u, note = convert(GAS, 1725.4, "MMBTU")
    assert st == "ok" and u == "kg" and q == pytest.approx(37925, rel=0.01) and "calorific value" in note


def test_energy_without_calorific_value_is_not_accepted():
    assert convert({**GAS, "calorific_value": None}, 100, "kWh")[0] == "mismatch"


def test_unit_the_factor_accepts_is_untouched():
    assert convert(GAS, 5, "m3")[:3] == ("ok", 5, "m3")


def test_png_row_in_mmbtu_is_calculated_in_an_allowed_unit(fake):
    eng = Engine(providers=[fake])
    eng.classifier._index = lambda: FactorIndex([GAS])
    it = item(description="PNG gas bill Oct24", quantity=1725.4, unit="MMBTU", amount=2225766)
    dec = {**eng.classifier.classify(item(description="HSD diesel for DG set", quantity=1, unit="L")), "activity_id": "fuel.natural_gas", "factor_match": None}
    main = rows_for(eng, it, dec)[0]
    f = main["calc"]["fields"]
    assert f["qty_unit"] == "kg" and f["qty"] == pytest.approx(37925, rel=0.01)
    assert any("calorific value" in i for i in main["calc"]["info"])


def test_png_row_without_calorific_value_needs_input(fake):
    eng = Engine(providers=[fake])
    eng.classifier._index = lambda: FactorIndex([{**GAS, "calorific_value": None}])
    it = item(description="PNG gas bill Oct24", quantity=1725.4, unit="MMBTU", amount=2225766)
    dec = {**eng.classifier.classify(item(description="HSD diesel for DG set", quantity=1, unit="L")), "activity_id": "fuel.natural_gas", "factor_match": None}
    main = rows_for(eng, it, dec)[0]
    assert main["calc"]["missing"] and main["review_status"] != "ready"
