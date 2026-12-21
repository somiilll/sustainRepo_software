"""Unit tests for the CBAM product/process model and the factor lookup helpers. No database or network needed."""
import pytest

from modules.cbam.engine import ef_resolver, model
from modules.cbam.engine.factors import Factors
from modules.cbam.engine.pipeline import _category_warnings, _process_order, compute_installation, good_sefa, steel_category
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


def test_refresh_keeps_quantities_and_drops_removed_rows():
    run = {"name": "A", "processes": [{"id": "p", "name": "Old", "steel": {"mn": 1}, "inputs": [
        {"id": "f", "type": "fuel", "fuels": ["Coal", "Diesel"], "data": {"Coal": {"quantity": 5}, "Diesel": {"quantity": 2}}},
        {"id": "x", "type": "electricity", "source": "grid", "quantity": 9}], "outputs": [{"id": "o", "type": "final_product", "product_id": "a", "quantity": 7}]}]}
    inst = {"name": "A", "products": [{"id": "a"}], "routes": [], "processes": [
        {"id": "p", "name": "New", "inputs": [{"id": "f", "type": "fuel", "fuels": ["Coal"]}, {"id": "n", "type": "heat"}],
         "outputs": [{"id": "o", "type": "final_product", "product_id": "a"}]},
        {"id": "q", "name": "Added", "inputs": [], "outputs": []}]}
    body = model.refresh_structure(run, inst)
    p = body["processes"][0]
    assert [pp["name"] for pp in body["processes"]] == ["New", "Added"] and p["steel"] == {"mn": 1}
    assert p["inputs"][0]["data"] == {"Coal": {"quantity": 5}}
    assert p["inputs"] == [p["inputs"][0], {"id": "n", "type": "heat"}]
    assert p["outputs"][0]["quantity"] == 7


def test_refresh_resets_a_row_whose_type_changed():
    run = {"processes": [{"id": "p", "name": "P", "inputs": [{"id": "r", "type": "fuel", "quantity": 4}], "outputs": []}]}
    inst = {"name": "A", "processes": [{"id": "p", "name": "P", "inputs": [{"id": "r", "type": "heat", "quantity": 99}], "outputs": []}]}
    assert model.refresh_structure(run, inst)["processes"][0]["inputs"] == [{"id": "r", "type": "heat"}]


def _eaf_with(**patch):
    p = {**EAF, "inputs": [{**i, **patch.get(i["id"], {})} for i in EAF["inputs"]]}
    return model.derive(inst(p), {"India": 0.7})


def test_electricity_cea_uses_grid_factor_and_own_uses_entered_factor():
    cea = _eaf_with(i2={"source": "private", "ef_source": "cea", "ef": 0.1})["processes"][0]
    assert cea["ef_el"] == 0.7
    own = _eaf_with(i2={"ef_source": "own", "ef": 0.9})["processes"][0]
    assert own["ef_el"] == 0.9


def test_fuel_ipcc_defra_ignores_own_factors():
    data = {"Natural Gas": {"quantity": 1000, "unit": "m3", "ncv": 0.03, "ef": 56}}
    own = _eaf_with(i1={"ef_source": "own", "data": data})["source_streams"][0]
    lib = _eaf_with(i1={"ef_source": "ipcc_defra", "data": data})["source_streams"][0]
    assert (own["ncv"], own["ef"]) == (0.03, 56) and (lib["ncv"], lib["ef"]) == (None, None)


def test_purchased_precursor_uses_supplier_data_only_when_chosen():
    buy = {"sources": ["purchased"], "see_direct": 1.5, "see_indirect": 0.2, "sefa": 0.1}
    row = _eaf_with(i4={**buy, "data_basis": "verified"})["precursors"][0]
    assert (row["basis"], row["see_direct"], row["see_indirect"], row["sefa"]) == ("verified", 1.5, 0.2, 0.1)
    assert _eaf_with(i4={**buy, "data_basis": "default"})["precursors"][0]["basis"] == "default"


def _fuel(**patch):
    base = {"quantity": 2, "unit": "kg", **patch.pop("data", {})}
    return _eaf_with(i1={"ef_source": "own", "fuels": ["Plastic"], "data": {"Plastic": base}, **patch})


def test_own_fuel_units_are_converted_to_the_quantity_unit():
    s = _fuel(data={"ncv": 40, "ncv_unit": "GJ/t", "ef": 75, "ef_unit": "kgCO2/GJ"})["source_streams"][0]
    assert s["ncv"] == pytest.approx(40e-3 * 1e-3) and s["ef"] == 75
    per_t = _fuel(calc_method="ef_quantity", data={"ef": 2.5, "ef_unit": "kgCO2/kg"})["source_streams"][0]
    assert (per_t["ncv"], per_t["ef"]) == (1.0, pytest.approx(2.5e-3))


def test_own_fuel_unit_that_does_not_fit_warns():
    d = _fuel(data={"ncv": 40, "ncv_unit": "MJ/L", "ef": 70})
    assert d["source_streams"][0]["ncv"] is None and any("does not fit" in w for w in d["processes"][0]["model_warnings"])


def test_fuel_by_mass_balance_and_biomass_share():
    s = _fuel(calc_method="mass_balance", data={"carbon_content": 60, "cc_unit": "%", "biomass_pct": 25, "biomass_criteria": "met"})["source_streams"][0]
    assert (s["kind"], s["carbon_content"], s["biomass_fraction"]) == ("mass_balance", pytest.approx(0.6e-3), 0.25)
    pending = _fuel(data={"ncv": 0.03, "ef": 56, "biomass_pct": 25})
    assert pending["source_streams"][0]["biomass_fraction"] == 0 and any("biomass" in w for w in pending["processes"][0]["model_warnings"])


def test_mass_balance_accepts_grams_and_rejects_volume_units():
    grams = _fuel(calc_method="mass_balance", data={"unit": "g", "carbon_content": 60})["source_streams"][0]
    assert grams["carbon_content"] == pytest.approx(0.6e-6)
    litres = _fuel(calc_method="mass_balance", data={"unit": "L", "carbon_content": 60})
    assert litres["source_streams"][0]["carbon_content"] is None and any("does not fit" in w for w in litres["processes"][0]["model_warnings"])


def test_raw_material_by_carbon_percent_or_emission_factor():
    carbon = _eaf_with(i3={"carbon_pct": 0.273})["source_streams"]
    assert [(s["kind"], s["carbon_content"]) for s in carbon if s["id"] == "i3"] == [("mass_balance", pytest.approx(0.00273))]
    ef = _eaf_with(i3={"rm_method": "ef", "ef": 0.45})["source_streams"]
    assert [(s["kind"], s["ef"]) for s in ef if s["id"] == "i3"] == [("process", 0.45)]
    assert not [s for s in _eaf_with(i3={"carbon_content": None})["source_streams"] if s["id"] == "i3"]


def test_purchased_precursor_carbon_joins_the_mass_balance():
    streams = _eaf_with(i4={"sources": ["purchased"], "data_basis": "verified", "carbon_pct": 5.2})["source_streams"]
    assert [(s["kind"], s["carbon_content"], s["months"][0]["qty"]) for s in streams if s["id"] == "i4:carbon"] == [("mass_balance", pytest.approx(0.052), 20.0)]
    assert not [s for s in _eaf_with(i4={"sources": ["purchased"], "data_basis": "default", "carbon_pct": 5.2})["source_streams"] if s["id"] == "i4:carbon"]


def test_custom_fuel_always_uses_its_own_parameters():
    d = _eaf_with(i1={"ef_source": "ipcc_defra", "fuels": ["Natural Gas", "Pet coke mix"], "custom_fuels": ["Pet coke mix"],
                      "data": {"Natural Gas": {"quantity": 5, "ncv": 9, "ef": 9}, "Pet coke mix": {"quantity": 5, "unit": "t", "ncv": 0.03, "ef": 90}}})
    by_fuel = {s["fuel"]: s for s in d["source_streams"] if s.get("fuel")}
    assert (by_fuel["Natural Gas"]["ncv"], by_fuel["Natural Gas"]["ef"]) == (None, None) and (by_fuel["Pet coke mix"]["ncv"], by_fuel["Pet coke mix"]["ef"]) == (0.03, 90)


def _allocated(pct_a, pct_b, **extra):
    a = {"id": "a", "name": "P1", "inputs": [{"id": "e1", "type": "electricity", "tracking": "allocation", "allocation_pct": pct_a, **extra}], "outputs": []}
    b = {"id": "b", "name": "P2", "inputs": [{"id": "e2", "type": "electricity", "tracking": "allocation", "allocation_pct": pct_b, **extra}], "outputs": []}
    return {p["id"]: p["model_warnings"] for p in model.derive({"country": "India", "products": [], "processes": [a, b]})["processes"]}


def test_allocation_above_100_percent_warns_every_process_that_shares_it():
    over = _allocated(70, 50)
    assert all("allocated 120% across P1 70%, P2 50%" in w[0] for w in over.values())
    assert _allocated(60, 40) == {"a": [], "b": []}
    assert _allocated(70, 50, source="private")["a"] and _allocated(70, 50, source="private")["a"] != over["a"]


def test_waste_gas_input_is_counted_as_imported_waste_gas():
    p = {**EAF, "inputs": [*EAF["inputs"], {"id": "wg", "type": "waste_gas", "quantity": 3}]}
    assert model.derive(inst(p), {"India": 0.7})["processes"][0]["wg_imp_tj"] == 3.0


def _shared_run(**inst_extra):
    prods = [{"id": "lime", "name": "Lime", "type": "raw"}, {"id": "mid", "name": "Mid", "cn_code": "72189110", "type": "intermediate"},
             {"id": "fin", "name": "Fin", "cn_code": "72189980", "type": "final"}]
    a = {"id": "a", "name": "A", "inputs": [{"id": "a1", "type": "raw_material", "product_id": "lime", "tracking": "allocation", "allocation_pct": 30}],
         "outputs": [{"id": "ao", "type": "intermediate_product", "product_id": "mid", "quantity": 100}]}
    b = {"id": "b", "name": "B", "inputs": [{"id": "b1", "type": "raw_material", "product_id": "lime", "tracking": "allocation", "allocation_pct": 70},
                                           {"id": "b2", "type": "intermediate_product", "product_id": "mid", "quantity": 999}],
         "outputs": [{"id": "bo", "type": "final_product", "product_id": "fin", "quantity": 90}]}
    return model.derive({"country": "India", "products": prods, "processes": [a, b], **inst_extra})


def test_shared_raw_material_is_split_by_allocation_and_single_user_intermediate_follows_its_maker():
    inputs = {i["id"]: i for p in _shared_run(shared_quantities={"lime": 200})["processes"] for i in p["inputs"]}
    assert (inputs["a1"]["quantity"], inputs["b1"]["quantity"], inputs["b2"]["quantity"]) == (60.0, 140.0, 100.0)


def test_intermediate_used_by_several_processes_needs_an_allocation():
    run = _shared_run()
    c = {"id": "c", "name": "C", "inputs": [{"id": "c1", "type": "intermediate_product", "product_id": "mid"}], "outputs": []}
    run2 = model.derive({"country": "India", "products": [{"id": "mid", "name": "Mid", "cn_code": "72189110", "type": "intermediate"}],
                         "processes": [run["processes"][0], run["processes"][1], c]})
    assert any("is used by 2 processes" in w for p in run2["processes"] for w in p["model_warnings"])


def test_intermediate_partly_used_outside_the_route_gives_the_rest_to_the_route_and_checks_the_outside_quantity():
    run = _shared_run()
    make = run["processes"][0]["outputs"][0]
    procs = [{**run["processes"][0], "outputs": [{**make, "use_scope": "partial", "outside_quantity": 20}]}, run["processes"][1]]
    prods = [{"id": "mid", "name": "Mid", "cn_code": "72189110", "type": "intermediate"}]
    out = model.derive({"country": "India", "products": prods, "processes": procs})
    assert out["processes"][1]["inputs"][1]["quantity"] == 80
    procs[0]["outputs"][0]["outside_quantity"] = 500
    out = model.derive({"country": "India", "products": prods, "processes": procs})
    assert any("500 t is used outside the route, but only 100 t is made" in w for w in out["processes"][0]["model_warnings"])


def test_own_electricity_factor_is_converted_to_tco2_per_mwh():
    assert _eaf_with(i2={"ef_source": "own", "ef": 800, "ef_unit": "kgCO2/MWh"})["processes"][0]["ef_el"] == 0.8
    assert _eaf_with(i2={"ef_source": "own", "ef": 0.9})["processes"][0]["ef_el"] == 0.9


def test_intermediate_without_a_quantity_is_bubbled_into_the_process_that_uses_it():
    run = _shared_run()
    make = run["processes"][0]["outputs"][0]
    procs = [{**run["processes"][0], "outputs": [{**make, "quantity": None}]}, run["processes"][1]]
    out = model.derive({"country": "India", "products": [{"id": "mid", "name": "Mid", "cn_code": "72189110", "type": "intermediate"}, {"id": "fin", "name": "Fin", "cn_code": "72189980", "type": "final"}], "processes": procs})
    maker, user = out["processes"]
    assert maker["activity_level_t"] == 1.0
    assert maker["outputs"][0]["quantity"] is None
    assert user["inputs"][1]["bubble"] and user["inputs"][1]["quantity"] == 1.0
    assert any("bubble approach" in w for w in maker["model_warnings"])
    assert [p["bubble"] for p in out["precursors"]] == [True]


def test_a_chain_of_bubbled_processes_is_shown_with_the_last_process():
    from modules.cbam.engine.pipeline import _mark_bubbled

    def proc(pid, bubble_from=None):
        return {"process_id": pid, "name": pid, "attr_direct": 1.0, "attr_indirect_monitored": 0.0, "precursors": [{"internal_from": bubble_from, "bubble": True}] if bubble_from else []}

    by_id = {"a": proc("a"), "b": proc("b", "a"), "c": proc("c", "b")}
    _mark_bubbled(by_id)
    assert by_id["a"]["bubbled_into"]["process_id"] == "c" and by_id["b"]["bubbled_into"]["process_id"] == "c"
    assert [x["process_id"] for x in by_id["c"]["bubbled_from"]] == ["a", "b"] and "bubbled_into" not in by_id["c"]


def test_energy_only_process_is_reported_without_an_error():
    power = {"id": "pp", "name": "Power Plant", "inputs": [
        {"id": "f1", "type": "fuel", "fuels": ["Natural Gas"], "data": {"Natural Gas": {"quantity": 1000, "unit": "m3"}}}],
        "outputs": [{"id": "e1", "type": "electricity", "quantity": 500, "ef": 0.4}]}
    d = model.derive(inst(power), {"India": 0.7})
    assert d["processes"][0]["energy_only"] is True
    d["source_streams"] = [{"process_id": "pp", "kind": "combustion", "months": [{"qty": 100}], "ncv": 40, "ef": 0.05}]
    res = compute_installation(d, load_reference(), Factors())["processes"][0]
    assert res["error"] is None and res["utility"] is True and res["stream_emissions"] > 0
    assert res["el_factor"] == pytest.approx(res["stream_emissions"] / 500)


def test_benchmark_route_of_the_production_route_reaches_its_processes():
    d = inst(EAF, ROLL)
    d["routes"] = [{"id": "r", "benchmark_route": "(C)", "nodes": [{"id": "n1", "process_id": "eaf"}], "links": []}]
    eaf, roll = model.derive(d, {})["processes"]
    assert eaf["route"] == "(C)" and "route" not in roll


def test_route_options_only_for_codes_with_several_routes():
    from modules.cbam.engine.lookups import route_options
    ref = load_reference()
    assert route_options(ref, "72071111") == ["(C)", "(D)", "(E)"]
    assert route_options(ref, "72011011") == []


def test_route_scope_keeps_only_the_chosen_route():
    routes = [{"id": "a", "final_product_id": "slab", "nodes": [{"process_id": "eaf"}]}, {"id": "b", "final_product_id": "coil", "nodes": [{"process_id": "roll"}]}]
    products, procs, kept = model.route_scope(PRODUCTS, [EAF, ROLL], routes, "a")
    assert [p["id"] for p in procs] == ["eaf"] and [r["id"] for r in kept] == ["a"]
    assert {p["id"] for p in products} == {"scrap", "fecr", "slab"}
    with pytest.raises(ValueError):
        model.route_scope(PRODUCTS, [EAF], routes, "gone")


def test_installation_and_run_status():
    from modules.cbam.engine.status import installation_status, run_status
    assert installation_status({"products": [], "processes": [], "routes": []}) == "Not Started"
    assert installation_status({"products": [{"name": "A", "type": "final", "cn_code": ""}], "processes": [], "routes": []}) == "In Progress"
    done = {"products": [{"name": "A", "type": "final", "cn_code": "72081000"}], "processes": [{"name": "P", "outputs": [{"id": "o"}]}],
            "routes": [{"nodes": [{"process_id": "p"}], "final_product_id": "a"}]}
    assert installation_status(done) == "Completed"
    assert run_status({"verification_status": "Draft", "processes": [{"inputs": [{"quantity": ""}]}]}) == "Not Started"
    assert run_status({"verification_status": "Not started", "processes": [{"inputs": [{"data": {"Diesel": {"quantity": 5}}}]}]}) == "In Progress"
    assert run_status({"verification_status": "Ready for verification", "processes": []}) == "Ready for verification"


MILL = {"id": "mill", "name": "Rolling", "inputs": [{"id": "r1", "type": "raw_material", "product_id": "scrap", "quantity": 120, "carbon_content": 0.004}],
        "outputs": [{"id": "g1", "type": "final_product", "product_id": "coil", "quantity": 60}, {"id": "g2", "type": "final_product", "product_id": "bar", "quantity": 40}]}


def _mill_inst(*procs):
    d = inst(*procs)
    d["products"] = [*PRODUCTS, {"id": "bar", "name": "Bars", "cn_code": "72131000", "type": "final"}]
    return d


def test_goods_of_one_process_share_see_and_have_their_own_sefa():
    d = model.derive(_mill_inst(MILL), {})
    assert d["processes"][0]["activity_level_t"] == 100.0 and len(d["processes"][0]["goods"]) == 2
    res = compute_installation(d, load_reference(), Factors())["processes"][0]
    assert res["error"] is None and [g["cn_code"] for g in res["goods"]] == ["72189980", "72131000"]
    assert res["goods"][0]["bm_a"] != res["goods"][1]["bm_a"]


def test_carbon_leaving_in_an_output_is_a_negative_mass_balance_stream():
    slag = {"id": "s1", "type": "by_product", "product_id": "scrap", "quantity": 10, "carbon_pct": 3}
    used_inside = {"id": "s2", "type": "intermediate_product", "product_id": "slab", "quantity": 50, "carbon_pct": 4, "use_scope": "route"}
    partly_out = {"id": "s3", "type": "intermediate_product", "product_id": "fecr", "quantity": 50, "carbon_pct": 5, "use_scope": "partial", "outside_quantity": 8}
    d = model.derive(_mill_inst({**MILL, "outputs": [slag, used_inside, partly_out]}), {})
    out = {s["id"]: s for s in d["source_streams"] if s["id"].endswith(":carbon-out")}
    assert set(out) == {"s1:carbon-out", "s3:carbon-out"}
    assert (out["s1:carbon-out"]["months"][0]["qty"], out["s1:carbon-out"]["carbon_content"]) == (-10.0, 0.03)
    assert out["s3:carbon-out"]["months"][0]["qty"] == -8.0


def test_forming_process_that_makes_crude_steel_from_crude_steel_is_flagged():
    proc = {"id": "x", "goods": [{"cn_code": "72189110"}]}
    assert "from crude steel" in _category_warnings(proc, {"precursors": [{"process_id": "x", "cn_code": "72071111"}]})[0]
    assert _category_warnings({"id": "x", "goods": [{"cn_code": "72081000"}]}, {"precursors": [{"process_id": "x", "cn_code": "72071111"}]}) == []


def test_good_sefa_picks_the_cn_code_of_the_good():
    result = {"sefa": 1.0, "goods": [{"cn_code": "72081000", "sefa": 2.0}]}
    assert good_sefa(result, "7208 10 00") == 2.0 and good_sefa(result, "7213 10 00") == 1.0


def test_plant_electricity_factor_counts_imported_waste_gas_at_the_natural_gas_factor():
    from modules.cbam.engine import plant
    assert plant.electricity_factor(100.0, 10.0, 56.1, 500.0) == pytest.approx((100 + 561) / 500)
    assert plant.electricity_factor(100.0, 0.0, 56.1, 0.0) is None


def test_consumers_of_plant_electricity_follow_the_route_links():
    from modules.cbam.engine import plant
    inst_ = {"processes": [{"id": "pp", "energy_only": True}, {"id": "sp"}],
             "routes": [{"nodes": [{"id": "n1", "process_id": "pp"}, {"id": "n2", "process_id": "sp"}], "links": [{"from": "n1", "to": "n2"}]}]}
    assert plant.supplier_by_consumer(inst_) == {"sp": "pp"}
    private = {"inputs": [{"type": "electricity", "source": "private"}]}
    assert plant.takes_plant_electricity(private)
    assert not plant.takes_plant_electricity({"inputs": [{"type": "electricity", "source": "private", "ef": 0.4}]})
    assert not plant.takes_plant_electricity({"inputs": [{"type": "electricity", "source": "grid"}]})


def test_table_3_1_is_kept_for_each_cn_code():
    d = model.derive(_mill_inst(MILL), {})
    d["steel_data"] = {"72189980": {"mn_pct": 1.0, "cr_pct": 0, "ni_pct": 0, "other_alloys_pct": 0, "scrap_t_per_t": 0.2, "preconsumer_scrap_pct": 50}}
    goods = {g["cn_code"]: g for g in compute_installation(d, load_reference(), Factors())["processes"][0]["goods"]}
    assert goods["72189980"]["table_3_1"]["missing"] == []
    assert "mn_pct" in goods["72131000"]["table_3_1"]["missing"]


def test_precursor_and_allocation_checks():
    sinter_from_steel = {"id": "x", "goods": [{"cn_code": "26011200"}]}
    assert "not a typical precursor of sintered ore" in _category_warnings(sinter_from_steel, {"precursors": [{"process_id": "x", "cn_code": "72071111"}]})[0]
    steel = {"id": "y", "goods": [{"cn_code": "72071111"}]}
    assert _category_warnings(steel, {"precursors": [{"process_id": "y", "cn_code": "72011011"}]}) == []
    shared = {"id": "a", "name": "A", "inputs": [{"id": "e", "type": "electricity", "tracking": "allocation", "allocation_pct": 40}]}
    assert any("only 40%" in w for w in model._allocation_warnings([shared], {}).get("a", []))


def test_flared_gas_and_exported_electricity_without_a_factor():
    proc = {**MILL, "inputs": [{"id": "fl", "type": "flaring", "quantity": 1000}],
            "outputs": [{"id": "g1", "type": "final_product", "product_id": "coil", "quantity": 10}, {"id": "e1", "type": "electricity", "quantity": 100}]}
    p = model.derive(_mill_inst(proc), {"India": 0.7})["processes"][0]
    assert p["other_direct_em"] == pytest.approx(1000 * 0.00393) and p["el_prod_em"] == pytest.approx(70.0)
    assert model.derive({**_mill_inst(proc), "country": "India"}, {"India": 0.7})["processes"][0]["el_prod_em"] == pytest.approx(70.0)


def test_more_carbon_leaving_than_entering_is_flagged():
    slag = {"id": "s1", "type": "by_product", "product_id": "scrap", "quantity": 100, "carbon_pct": 50}
    d = model.derive(_mill_inst({**MILL, "outputs": [slag]}), {})
    assert any("leaves in outputs" in w for w in d["processes"][0]["model_warnings"])


def test_benchmark_of_a_cn_made_by_several_routes_is_weighted_by_tonnes():
    from modules.cbam.engine.pipeline import _good_benchmarks
    ref = load_reference()
    c, _, _ = _good_benchmarks(ref, "72071111", "(C)", [], 2026)
    e, _, _ = _good_benchmarks(ref, "72071111", "(E)", [], 2026)
    mixed, label, _ = _good_benchmarks(ref, "72071111", "(C)", [{"route": "(C)", "quantity": 75}, {"route": "(E)", "quantity": 25}], 2026)
    assert mixed == pytest.approx(0.75 * c + 0.25 * e) and label.startswith("weighted")


def test_raw_material_reported_as_cbam_good_becomes_precursor_with_country():
    inst = {"country": "India", "products": [{"id": "ore", "name": "Ore", "cn_code": "26011200"}, {"id": "pi", "name": "Pig", "cn_code": "72011011"}],
            "processes": [{"id": "p1", "name": "BF", "inputs": [{"id": "i1", "type": "raw_material", "product_id": "ore", "rm_method": "cbam", "data_basis": "default", "quantity": "100"}],
                           "outputs": [{"id": "o1", "type": "final_product", "product_id": "pi", "quantity": "90"}]}]}
    out = model.derive(inst)
    assert out["precursors"][0]["cn_code"] == "26011200" and out["precursors"][0]["country"] == "India" and out["source_streams"] == []


def test_single_user_intermediate_ignores_stale_allocation():
    inst = {"products": [{"id": "cs", "name": "Crude steel", "cn_code": "72071111"}],
            "processes": [{"id": "p1", "name": "Rolling", "inputs": [{"id": "i1", "type": "intermediate_product", "product_id": "cs", "tracking": "allocation", "allocation_pct": 30}]}]}
    assert model._allocation_warnings(inst["processes"], {p["id"]: p for p in inst["products"]}) == {}


def test_quantities_in_other_units_are_converted_before_the_calculation():
    inst = {"country": "India", "products": [{"id": "ore", "name": "Ore", "cn_code": ""}, {"id": "st", "name": "Steel", "cn_code": "72071111"}],
            "processes": [{"id": "p1", "name": "BF", "inputs": [
                {"id": "i1", "type": "raw_material", "product_id": "ore", "carbon_pct": 100, "quantity": "2000", "unit": "kg"},
                {"id": "i2", "type": "electricity", "quantity": "5000", "unit": "kWh", "source": "private", "ef": 1, "ef_source": "own"},
                {"id": "i3", "type": "heat", "quantity": "2000", "unit": "GJ", "ef": 10}],
                "outputs": [{"id": "o1", "type": "final_product", "product_id": "st", "quantity": "500", "unit": "kg"}]}]}
    out = model.derive(inst)
    assert out["source_streams"][0]["months"][0]["qty"] == pytest.approx(2.0) and out["source_streams"][0]["unit"] == "t"
    proc = out["processes"][0]
    assert proc["el_mwh"] == pytest.approx(5.0) and proc["activity_level_t"] == pytest.approx(0.5)
    assert inst["processes"][0]["inputs"][0]["quantity"] == "2000"


def test_shared_total_in_other_unit_is_split_in_tonnes():
    from modules.cbam.engine import units
    assert units.shared_in_tonnes({"a": 2000, "b": "", "c": 3}, {"a": "kg"}) == {"a": 2.0, "b": "", "c": 3.0}


def test_waste_gas_uses_the_factors_the_user_entered_and_warns_without_them():
    given = {"id": "a", "type": "waste_gas", "quantity": 10, "ef": 60, "corr": 0.5}
    proc = {"id": "p", "name": "P", "inputs": [], "outputs": [given]}
    out = model.derive(inst(proc), {})["processes"][0]
    assert (out["wg_exp_tj"], out["ef_wg_exp"], out["corr_wg_exp"]) == (10.0, 60.0, 0.5)
    from modules.cbam.engine import calc
    assert calc.attributed_direct(1000, wg_exp_tj=10, ef_wg_exp=60, corr_wg_exp=0.5).value == pytest.approx(700)
    bare = {**proc, "outputs": [{"id": "a", "type": "waste_gas", "quantity": 10}]}
    d = model.derive(inst(bare), {})
    assert d["processes"][0]["ef_wg_exp"] == 0.0 and any("emission factor and correction factor" in w for w in d["processes"][0]["model_warnings"])


def test_stale_allocation_is_dropped_from_unshared_intermediates_only():
    def rows(users):
        return [{"id": f"p{n}", "inputs": [{"id": f"i{n}", "type": "intermediate_product", "product_id": "cs", "tracking": "allocation", "allocation_pct": 30}], "outputs": []} for n in range(users)] + [
            {"id": "mk", "inputs": [], "outputs": [{"id": "o", "type": "intermediate_product", "product_id": "cs"}]}]
    single = model.drop_stale_allocation(rows(1))
    assert "tracking" not in single[0]["inputs"][0] and "allocation_pct" not in single[0]["inputs"][0]
    shared = model.drop_stale_allocation(rows(2))
    assert shared[0]["inputs"][0]["allocation_pct"] == 30


def test_route_can_have_several_final_products_and_old_routes_still_read():
    from modules.cbam.engine.status import final_product_ids
    assert final_product_ids({"final_product_ids": ["a", "b"]}) == ["a", "b"]
    assert final_product_ids({"final_product_id": "a"}) == ["a"]
    assert final_product_ids({"final_product_id": ""}) == []


def test_purchased_precursor_can_be_split_between_suppliers():
    sups = [{"id": "a", "request_id": "r1", "supplier_name": "A", "share_pct": 15, "see_direct": 1.0, "see_indirect": 0.1, "sefa": 0.2},
            {"id": "b", "request_id": "r2", "supplier_name": "B", "share_pct": 50, "see_direct": 2.0, "see_indirect": 0.0, "sefa": 0.3}]
    buy = {"sources": ["purchased"], "data_basis": "verified", "suppliers": sups, "quantity": 100}
    out = _eaf_with(i4=buy)
    rows = out["precursors"]
    assert [r["mass_t"] for r in rows[:2]] == [15, 50] and rows[0]["see_direct"] == 1.0 and rows[1]["sefa"] == 0.3
    assert rows[-1]["basis"] == "default" and rows[-1]["mass_t"] == 35
    assert any("not allocated to a supplier" in w for w in out["processes"][0]["model_warnings"])
    over = _eaf_with(i4={**buy, "suppliers": [{**sups[0], "share_pct": 60}, sups[1]]})
    assert any("scaled to 100%" in w for w in over["processes"][0]["model_warnings"])
    one = _eaf_with(i4={**buy, "suppliers": [{**sups[1], "share_pct": 100}]})
    assert [r["mass_t"] for r in one["precursors"] if r["basis"] == "verified"] == [100]


def _chain():
    proc = lambda pid, cn, al, **kw: {"id": pid, "name": pid, "cn_code": cn, "activity_level_t": al, "route": "(C)", "units": "", **kw}      # noqa: E731
    pre = lambda pid, src, cn, **kw: {"id": f"pre-{pid}", "process_id": pid, "name": src, "cn_code": cn, "mass_t": 100, "internal_from": src, "basis": "own", **kw}      # noqa: E731
    return {"reporting_year": 2026, "country": "India", "products": [], "source_streams": [],
            "processes": [proc("sinter", "26011200", 100, el_mwh=100, ef_el=1.0), proc("pig", "72011011", 100), proc("steel", "72071111", 100)],
            "precursors": [pre("pig", "sinter", "26011200"), pre("steel", "pig", "72011011")]}


def test_indirect_emissions_of_sinter_reach_every_annex_ii_step_downstream():
    res = {r["process_id"]: r for r in compute_installation(_chain(), load_reference(), Factors())["processes"]}
    assert not any(r["error"] for r in res.values()), [r["error"] for r in res.values()]
    assert res["sinter"]["see_indirect"] == pytest.approx(1.0)
    assert res["pig"]["see_indirect"] == pytest.approx(1.0)
    assert res["steel"]["see_indirect"] == pytest.approx(1.0)
    assert res["steel"]["precursors"][0]["basis"] == "own"


def test_table_3_1_values_are_checked():
    from modules.cbam.engine.pipeline import table_3_1
    ok = table_3_1({"mn_pct": 1, "cr_pct": 2, "ni_pct": 3, "other_alloys_pct": 4}, "72071111")
    assert ok["errors"] == []
    bad = table_3_1({"mn_pct": 150, "cr_pct": 60, "ni_pct": 50, "scrap_t_per_t": 3}, "72071111")
    assert len(bad["errors"]) >= 3


def test_actual_import_line_needs_see_and_sefa_and_rejects_negative_values():
    from modules.cbam.engine.pipeline import compute_import_line
    ref, f = load_reference(), Factors()
    base = {"cn_code": "72081000", "country_of_origin": "IN", "import_date": "2026-06-30", "net_mass": 100, "basis": "actual"}
    assert "SEE direct is required" in compute_import_line(base, ref, f)["error"]
    assert "SEFA is required" in compute_import_line({**base, "see_direct": 2}, ref, f)["error"]
    assert "between 0 and" in compute_import_line({**base, "see_direct": -1, "sefa": 0}, ref, f)["error"]
    good = compute_import_line({**base, "see_direct": 2, "sefa": 1.5}, ref, f)
    assert good["error"] is None and good["certificates"] == pytest.approx(50)


def test_country_codes_names_and_exempt_origins():
    from modules.cbam.engine.guards import CbamError
    from modules.cbam.engine.lookups import clean_origin, country_table
    ref = load_reference()
    assert {clean_origin(ref, x) for x in ("IN", "IND", "india", "India")} == {"India"}
    assert country_table(ref, "VN") == country_table(ref, "Vietnam")
    for bad in ("XX", "DE", "Norway"):
        with pytest.raises(CbamError):
            clean_origin(ref, bad)


def test_default_benchmark_band_follows_the_year_of_each_projection_step():
    from modules.cbam.engine.pipeline import compute_import_line
    from modules.cbam.engine.projection import project
    ref, f = load_reference(), Factors()
    c = compute_import_line({"cn_code": "25233000", "country_of_origin": "IN", "import_date": "2026-06-30", "net_mass": 100, "basis": "default"}, ref, f)
    line = [{"calc": c, "net_mass": 100, "basis": "default"}]
    new, old = project(line, f, ref=ref), project(line, f)
    assert new[0]["certificates"] == pytest.approx(old[0]["certificates"]) and new[2]["certificates"] > old[2]["certificates"]


def test_partly_used_good_counts_only_the_quantity_used_outside_the_route():
    from modules.cbam.engine.exposure import leaving_quantity
    inst = {"processes": [{"inputs": [{"product_id": "x"}]}]}
    assert leaving_quantity({"product_id": "x", "type": "intermediate_product", "use_scope": "partial", "outside_quantity": 930}, inst, 1330) == 930
    assert leaving_quantity({"product_id": "x", "type": "intermediate_product"}, inst, 1330) == 0
    assert leaving_quantity({"product_id": "y", "type": "final_product"}, inst, 500) == 500


def test_partly_used_intermediate_fills_in_the_quantity_used_in_the_route():
    eaf = {**EAF, "outputs": [{"id": "o1", "type": "intermediate_product", "product_id": "slab", "quantity": 100, "use_scope": "partial", "outside_quantity": 30}]}
    roll = {**ROLL, "inputs": [{k: v for k, v in i.items() if k != "quantity"} if i["id"] == "j1" else i for i in ROLL["inputs"]]}
    i = inst(eaf, roll)
    i.update(model.derive(i, {"India": 0.7}))
    used = next(x for x in i["processes"] if x["id"] == "roll")["inputs"][0]
    assert used["quantity"] == pytest.approx(70)
    assert not any("accounted for" in w for ws in model.derive(i, {"India": 0.7}).get("warnings", {}).values() for w in ws)


def test_ec_template_helpers_list_suppliers_and_exported_waste_gas():
    import openpyxl
    from modules.cbam.reports import ec_template as t
    ws = openpyxl.Workbook().active
    res = {"processes": [{"precursors": [{"basis": "verified", "supplier": "Acme", "country": "India"}, {"basis": "default"}]}]}
    t.fill_connected(ws, res)
    assert [ws["D18"].value, ws["J18"].value, ws["L18"].value] == ["Acme", "India", True]
    inst = {"processes": [{"id": "a", "outputs": [{"type": "waste_gas", "energy_value": 100, "ef": 50, "corr": 0.5}]}]}
    assert t._exported_waste_gas(inst, "a") == (100.0, 25.0) and t._exported_waste_gas(inst, "b") is None
    assert t._kept_in_route({"processes": [{"outputs": [{"product_id": "x"}, {"product_id": "y", "use_scope": "partial"}]}, {"inputs": [{"product_id": "x"}, {"product_id": "y"}]}]}) == {"x"}


def test_supplier_sefa_above_benchmark_is_capped_and_flagged():
    from modules.cbam.engine.factors import Factors
    from modules.cbam.engine.pipeline import _precursor_inputs
    from modules.cbam.engine.supplier_check import reference_check, sefa_ceiling
    from modules.cbam.reference.loader import load_reference
    ref, f = load_reference(), Factors()
    ceiling = sefa_ceiling(ref, f, "72011011", None, 2026, "A")
    assert ceiling and ceiling < 1.2
    p = {"name": "Pig iron", "cn_code": "72011011", "mass_t": 100, "basis": "verified", "see_direct": 1.9, "see_indirect": 0.1, "sefa": 2.1, "ceiling_col": "A"}
    inputs, rows, warns = _precursor_inputs([p], 2026, ref, f)
    assert abs(rows[0]["sefa_used"] - ceiling) < 1e-9 and rows[0]["sefa_supplier"] == 2.1
    assert any("above the benchmark-based maximum" in w for w in warns)
    chk = reference_check(ref, f, "72011011", None, None, 2026, 2.0, 2.1, "A")
    assert any(x.startswith("SEFA") for x in chk["flags"]) and chk["max_sefa"] == ceiling
