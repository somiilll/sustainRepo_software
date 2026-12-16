"""Unit tests for the CBAM product/process model and the factor lookup helpers. No database or network needed."""
import pytest

from modules.cbam.engine import ef_resolver, model
from modules.cbam.engine.factors import Factors
from modules.cbam.engine.pipeline import _process_order, compute_installation, steel_category
from modules.cbam.reference.loader import load_reference

PRODUCTS = [
    {"id": "scrap", "name": "Scrap", "cn_code": "", "type": "raw"},
    {"id": "fecr", "name": "FeCr", "cn_code": "72024110", "type": "intermediate"},
    {"id": "slab", "name": "Slab", "cn_code": "72189110", "type": "intermediate"},
    {"id": "coil", "name": "Coil", "cn_code": "72189980", "type": "final"},
]
EAF = {"id": "eaf", "name": "EAF", "inputs": [
    {"id": "i1", "type": "fuel", "fuels": ["Natural Gas"], "data": {"Natural Gas": {"quantity": 1000, "unit": "m3"}}},
    {"id": "i2", "type": "electricity", "source": "grid", "quantity": 50},
    {"id": "i3", "type": "raw_material", "product_id": "scrap", "quantity": 120, "carbon_content": 0.004},
    {"id": "i4", "type": "intermediate_product", "product_id": "fecr", "quantity": 20}],
    "outputs": [{"id": "o1", "type": "intermediate_product", "product_id": "slab", "quantity": 100}]}
ROLL = {"id": "roll", "name": "Rolling", "inputs": [
    {"id": "j1", "type": "intermediate_product", "product_id": "slab", "quantity": 100},
    {"id": "j2", "type": "heat", "quantity": 2, "ef": 60}],
    "outputs": [{"id": "p1", "type": "final_product", "product_id": "coil", "quantity": 95},
                {"id": "p2", "type": "heat", "quantity": 1, "ef": 50}]}


def inst(*procs):
    return {"country": "India", "reporting_year": 2026, "products": PRODUCTS, "processes": [dict(p) for p in procs]}


def test_derive_goods_streams_and_precursors():
    d = model.derive(inst(EAF, ROLL), {"India": 0.7})
    eaf, roll = d["processes"]
    assert (eaf["cn_code"], eaf["activity_level_t"]) == ("72189110", 100.0)
    assert (roll["cn_code"], roll["activity_level_t"]) == ("72189980", 95.0)
    assert {s["id"]: s["kind"] for s in d["source_streams"]} == {"i1:Natural Gas": "combustion", "i3": "mass_balance"}
    assert (eaf["el_mwh"], eaf["ef_el"]) == (50.0, 0.7)
    by_id = {p["id"]: p for p in d["precursors"]}
    assert "internal_from" not in by_id["i4"]
    assert by_id["j1"]["internal_from"] == "eaf"
    assert (roll["heat_imp_tj"], roll["ef_heat_imp"], roll["heat_exp_tj"], roll["ef_heat_exp"]) == (2.0, 60.0, 1.0, 50.0)


def test_product_without_a_producing_process_uses_the_default_value():
    d = model.derive(inst(ROLL), {})
    assert not d["precursors"][0].get("internal_from")
    assert d["processes"][0]["model_warnings"] == []


def test_precursor_product_input_becomes_a_precursor():
    proc = {"id": "p", "name": "P", "inputs": [{"id": "k", "type": "precursor_product", "product_id": "fecr", "quantity": 5}], "outputs": []}
    d = model.derive(inst(proc), {})
    assert [(r["id"], r["cn_code"], r["mass_t"]) for r in d["precursors"]] == [("k", "72024110", 5.0)]


def test_each_chosen_fuel_gets_its_own_stream():
    fuel = {"id": "f", "type": "fuel", "fuels": ["Coal", "Diesel"], "data": {"Coal": {"quantity": 5, "unit": "t", "ncv": 0.02, "ef": 95}}}
    streams = model.derive(inst({"id": "p", "name": "P", "inputs": [fuel], "outputs": []}), {})["source_streams"]
    assert [(x["id"], x["fuel"], x["months"][0]["qty"], x["ncv"], x["ef"]) for x in streams] == [("f:Coal", "Coal", 5.0, 0.02, 95), ("f:Diesel", "Diesel", 0.0, None, None)]


def test_bought_precursor_does_not_link_to_the_producing_process():
    bought = {"id": "j1", "type": "precursor_product", "product_id": "slab", "quantity": 100, "sources": ["purchased"]}
    own = {"id": "j1", "type": "precursor_product", "product_id": "slab", "quantity": 100, "sources": ["self_route"]}
    for row, linked in ((bought, False), (own, True)):
        consumer = {"id": "roll", "name": "Rolling", "inputs": [row], "outputs": []}
        assert bool(model.derive(inst(EAF, consumer), {})["precursors"][-1].get("internal_from")) is linked


def test_waste_gas_and_process_emissions_outputs():
    proc = {"id": "p", "name": "P", "inputs": [], "outputs": [{"id": "a", "type": "waste_gas", "quantity": 3}, {"id": "b", "type": "process_emissions", "quantity": 40},
                                                             {"id": "c", "type": "by_product", "product_id": "scrap", "quantity": 9}]}
    out = model.derive(inst(proc), {})["processes"][0]
    assert (out["wg_exp_tj"], out["other_direct_em"], out["cn_code"]) == (3.0, 40.0, "")


def test_derive_leaves_legacy_processes_alone():
    legacy = {"id": "p", "name": "Old", "cn_code": "7208 51 20", "activity_level_t": 5}
    assert model.derive({"products": [], "processes": [legacy]})["processes"] == [legacy]


def test_assign_ids_fills_missing_ids_only():
    body = {"products": [{"name": "A"}], "processes": [{"id": "keep", "inputs": [{}], "outputs": [{"id": "o"}]}]}
    model.assign_ids(body, lambda: "new")
    assert body["products"][0]["id"] == "new"
    assert body["processes"][0]["id"] == "keep" and body["processes"][0]["inputs"][0]["id"] == "new" and body["processes"][0]["outputs"][0]["id"] == "o"


def test_internal_precursor_uses_upstream_process_result():
    i = inst(ROLL, EAF)
    i.update(model.derive(i, {"India": 0.7}))
    assert [p["id"] for p in _process_order(i)] == ["eaf", "roll"]
    res = {r["process_id"]: r for r in compute_installation(i, load_reference(), Factors())["processes"]}
    assert not res["eaf"]["error"] and not res["roll"]["error"], (res["eaf"]["error"], res["roll"]["error"])
    slab = next(p for p in res["roll"]["precursors"] if p["id"] == "j1")
    assert slab["see_direct_used"] == pytest.approx(res["eaf"]["see_direct"])
    assert slab["sefa_used"] == pytest.approx(res["eaf"]["sefa"])


def test_process_loop_does_not_hang():
    a = {"id": "a", "name": "A", "inputs": [{"id": "x", "type": "intermediate_product", "product_id": "slab", "quantity": 1}],
         "outputs": [{"id": "y", "type": "intermediate_product", "product_id": "fecr", "quantity": 1}]}
    b = {"id": "b", "name": "B", "inputs": [{"id": "z", "type": "intermediate_product", "product_id": "fecr", "quantity": 1}],
         "outputs": [{"id": "w", "type": "intermediate_product", "product_id": "slab", "quantity": 1}]}
    i = inst(a, b)
    i.update(model.derive(i, {}))
    assert {p["id"] for p in _process_order(i)} == {"a", "b"}


@pytest.mark.parametrize("cn", ["72181000", "72189110", "72189980", "72241090", "72249090", "72061000"])
def test_semi_finished_steel_is_crude_steel(cn):
    assert steel_category(cn) == "Crude steel"


def test_custom_factor_converts_denominator_unit():
    doc = {"sub_category": "Fuel X", "factor": 2.5, "unit": "kg CO2e/L", "source": "Own lab"}
    hit, _ = ef_resolver.custom_factor(doc, "m3")
    assert hit["ef"] == pytest.approx(2.5) and hit["kind"] == "process" and hit["tier"] == "custom"
    hit, why = ef_resolver.custom_factor(doc, "t")
    assert hit is None and "same unit" in why


def test_library_factor_units():
    diesel = {"fuel_name": "Diesel", "calorific_value": 4.3e-05, "calorific_value_unit": "TJ/kg", "emission_factor_co2": 74100.0, "density": 0.9, "source": "IPCC 2006"}
    t, _ = ef_resolver.library_factor(diesel, "t")
    assert t["ncv"] == pytest.approx(0.043) and t["ef"] == pytest.approx(74.1)
    litre, _ = ef_resolver.library_factor(diesel, "l")
    assert litre["ncv"] == pytest.approx(0.043 * 0.9 / 1000)
    mj, _ = ef_resolver.library_factor({**diesel, "calorific_value": 43.0, "calorific_value_unit": "MJ/kg"}, "t")
    assert mj["ncv"] == pytest.approx(0.043)
    none, why = ef_resolver.library_factor({**diesel, "density": None}, "kl")
    assert none is None and "density" in why


def stepped():
    """One production process with two steps: step 1 makes slabs, step 2 rolls them into coil. A second process buys the coil."""
    step1 = {"id": "s1", "name": "Melt", "inputs": [{"id": "a", "type": "fuel", "fuels": ["Coal"], "data": {"Coal": {"quantity": 2, "unit": "t"}}},
                                                    {"id": "b", "type": "precursor_product", "product_id": "fecr", "quantity": 7}],
             "outputs": [{"id": "c", "type": "intermediate_product", "product_id": "slab", "quantity": 100}]}
    step2 = {"id": "s2", "name": "Roll", "inputs": [{"id": "d", "type": "intermediate_product", "product_id": "slab", "quantity": 100}, {"id": "h", "type": "heat", "quantity": 1, "ef": 50}],
             "outputs": [{"id": "e", "type": "final_product", "product_id": "coil", "quantity": 95}]}
    return inst({"id": "pp", "name": "Production process 1", "steps": [step1, step2]})


def test_steps_are_rolled_up_into_their_process():
    d = model.derive(stepped(), {})
    proc = d["processes"][0]
    assert (proc["cn_code"], proc["activity_level_t"]) == ("72189980", 95.0)
    assert [s["id"] for s in d["source_streams"]] == ["a:Coal"]
    assert [p["id"] for p in d["precursors"]] == ["b"]
    assert proc["heat_imp_tj"] == 1.0 and "steps" in proc


def test_product_passed_between_steps_is_not_a_precursor_of_the_process():
    ids = {p["id"] for p in model.derive(stepped(), {})["precursors"]}
    assert "d" not in ids


def test_upgrade_gives_old_process_one_step_with_its_own_id():
    i = model.upgrade({"processes": [{"id": "p1", "name": "P", "inputs": [{"id": "x"}], "outputs": []}]})
    assert i["processes"][0]["steps"] == [{"id": "p1", "name": "Step 1", "inputs": [{"id": "x"}], "outputs": []}]
    assert "inputs" not in i["processes"][0]
