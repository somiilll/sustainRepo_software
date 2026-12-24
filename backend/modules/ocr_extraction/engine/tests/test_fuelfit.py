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


def test_converted_quantity_is_what_the_row_shows(fake):
    eng = Engine(providers=[fake])
    eng.classifier._index = lambda: FactorIndex([GAS])
    it = item(description="PNG gas bill Oct24", quantity=1725.4, unit="MMBTU", amount=2225766)
    dec = {**eng.classifier.classify(item(description="HSD diesel for DG set", quantity=1, unit="L")), "activity_id": "fuel.natural_gas", "factor_match": None}
    main = rows_for(eng, it, dec)[0]
    assert main["unit"] == "kg" and main["quantity"] == pytest.approx(37925, rel=0.01) and main["dimension"] == "mass"


def test_linked_wtt_line_gets_litres_from_density(fake):
    eng = Engine(providers=[fake])
    lpg = {**GAS, "id": "lpg", "name": "Liquefied Petroleum Gases", "allowed_units": ["L", "kg"], "density": 0.4935}
    wtt = {**GAS, "id": "w", "name": "LPG", "scope": "scope3", "category": "C3 - Fuel and energy-related activities", "allowed_units": ["L", "kl"]}
    idx = FactorIndex([lpg, wtt])
    main = {"quantity": 4850.0, "unit": "kg", "dimension": "mass", "ghg": {"subcategory_label": "Liquefied Petroleum Gases", "category_label": "Stationary Combustion"}, "review": {}}
    st, q, u, note = Engine._density_bridge(main, wtt, idx)
    assert st == "ok" and u == "L" and q == pytest.approx(9827, rel=0.01)


def _energy_rows(fake, desc, qty, unit, aid, entries):
    eng = Engine(providers=[fake], energy_rows=True)
    eng.classifier._index = lambda: FactorIndex(entries)
    it = item(description=desc, quantity=qty, unit=unit, amount=1000)
    dec = {**eng.classifier.classify(item(description="HSD diesel for DG set", quantity=1, unit="L")), "activity_id": aid, "factor_match": None}
    return rows_for(eng, it, dec)


def test_energy_line_for_a_fuel_is_in_gj_from_calorific_value(fake):
    rows = _energy_rows(fake, "PNG gas bill Oct24", 1725.4, "MMBTU", "fuel.natural_gas", [GAS])
    en = next(r for r in rows if r.get("companion") == "energy")
    assert en["derived"] and en["parent_id"] == rows[0]["row_id"] and en["ghg"]["scope"] == "energy"
    assert en["calc"]["fields"]["energy_unit"] == "GJ" and en["calc"]["fields"]["energy"] == pytest.approx(1820.4, rel=0.01)
    assert en["energy"]["fuel_type"] == "Natural Gas" and en["amount"] is None and "Diesel" in [o[0] for o in en["energy"]["options"]]


def test_energy_line_without_calorific_value_cannot_be_approved(fake):
    rows = _energy_rows(fake, "Diesel for DG", 500, "L", "fuel.diesel", [{**GAS, "name": "Diesel", "allowed_units": ["L"], "calorific_value": None}])
    en = next(r for r in rows if r.get("companion") == "energy")
    assert en["calc"]["formula_id"] is None and any("calorific" in n for n in en["calc"]["notes"])


def test_no_energy_line_when_ghg_derives_energy(fake):
    eng = Engine(providers=[fake])
    rows = rows_for(eng, item(description="HSD diesel for DG set", quantity=500, unit="Ltr", amount=45000))
    assert not any(r.get("companion") == "energy" for r in rows)


def test_electricity_energy_line_in_kwh(fake):
    eng = Engine(providers=[fake], energy_rows=True)
    rows = rows_for(eng, item(description="Electricity bill HT connection", quantity=214, unit="MWh", amount=1305400))
    en = next((r for r in rows if r.get("companion") == "energy"), None)
    if en is not None:
        assert en["calc"]["fields"] == {"energy": pytest.approx(214000), "energy_unit": "kWh"}


def test_energy_record_fields():
    from modules.ocr_extraction.ghg_save.energy import field_values
    assert field_values("Fuel Within Organization", {"fuel_type": "Diesel"}, 10, "GJ")["fuel_types"] == [{"fuel_type": "Diesel", "energy": 10, "energy_unit": "GJ"}]
    assert field_values("Electricity Within Organization", {}, 5, "kWh")["grid_electricity"] == 5
    assert field_values("Electricity Within Organization", {"source": "solar"}, 5, "kWh")["solar_electricity"] == 5
    assert field_values("Fuel Within Organization", {"fuel_type": "LPG"}, 1, "GJ")["fuel_types"][0]["fuel_type"] == "LPG"
    assert "non_renewable_steam" in field_values("Steam Within Organization", {}, 5, "kWh")


def test_reviewer_can_set_the_energy_value(fake):
    from extractor_core.energyrow import set_value
    rows = _energy_rows(fake, "PNG gas bill Oct24", 1725.4, "MMBTU", "fuel.natural_gas", [GAS])
    en = next(r for r in rows if r.get("companion") == "energy")
    set_value(en, 1800, "mwh")
    assert en["calc"]["fields"] == {"energy": 1800, "energy_unit": "MWh"} and en["calc"]["formula_id"] == "energy_direct"
    with pytest.raises(ValueError):
        set_value(en, 5, "kg")


@pytest.mark.parametrize("text,opt", [("Liquefied Petroleum Gases", "LPG"), ("LDO for thermic fluid heater", "Diesel"), ("Other Bituminous Coal", "Coal"), ("Petrol - company vehicle", "Petrol / Gasoline"),
                                       ("Natural Gas", "Natural Gas"), ("F.O. (Furnace Oil) 180 CST", "Furnace Oil"), ("Biodiesel B20", "Biodiesel"), ("Pet coke for kiln", "Coal"), ("Argon", "Other")])
def test_fuel_type_matches_the_energy_form_options(text, opt):
    from extractor_core.energyrow import fuel_type_of
    assert fuel_type_of(text) == opt


def _f(name):
    return {"collection": "scope3_ef", "id": name, "name": name, "scope": "scope3", "category": "C1 - Purchased Goods and Services", "category_id": "c", "method": "activity", "allowed_units": ["kg"]}


def test_generic_factor_needs_no_variant_word():
    metals, scrap, rec = _f("Metals"), _f("scrap metal"), _f("Recycled scrap metal")
    idx = FactorIndex([metals, scrap, rec])
    assert idx.variants(metals, [metals, scrap, rec], "Copper Rod 8 mm")[1] is False


def test_variant_factor_still_needs_its_variant_named():
    scrap, rec = _f("scrap metal"), _f("Recycled scrap metal")
    idx = FactorIndex([scrap, rec])
    assert idx.variants(rec, [scrap, rec], "Copper Rod 8 mm")[1] is True
    assert idx.variants(rec, [scrap, rec], "recycled scrap copper")[1] is False
