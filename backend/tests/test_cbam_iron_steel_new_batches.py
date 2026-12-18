# CBAM iron & steel new guidance batches: physical units, flaring, power-plant electricity factor, output carbon, allocation <100%, atypical precursor.
import os
import copy
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api/cbam"
CREATED = {"installations": [], "runs": []}


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "goyalsomil2001@gmail.com", "password": "TestUser123!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    sess.headers.update({"Authorization": f"Bearer {r.json()['access_token']}"})
    yield sess
    for rid in CREATED["runs"]:
        sess.delete(f"{API}/installations/{rid}")
    for iid in CREATED["installations"]:
        sess.delete(f"{API}/installations/{iid}")


def structure():
    products = [
        {"id": "nb_scrap", "name": "TEST_Scrap", "type": "raw", "cn_code": ""},
        {"id": "nb_crude", "name": "TEST_Crude steel", "type": "intermediate", "cn_code": "72071111"},
        {"id": "nb_slag", "name": "TEST_Slag", "type": "byproduct", "cn_code": ""},
        {"id": "nb_bar", "name": "TEST_Bars", "type": "final", "cn_code": "72131000"},
        {"id": "nb_sinter", "name": "TEST_Sinter", "type": "final", "cn_code": "26011200"},
    ]
    processes = [
        {"id": "nb_eaf", "name": "TEST_EAF", "units": "EAF1, LF2", "inputs": [
            {"id": "nb_eaf_scrap", "type": "raw_material", "product_id": "nb_scrap", "rm_method": "mass_balance", "carbon_pct": 0.5},
            {"id": "nb_eaf_el", "type": "electricity", "source": "private"}],
         "outputs": [{"id": "nb_eaf_out", "type": "intermediate_product", "product_id": "nb_crude", "use_scope": "full"},
                     {"id": "nb_eaf_slag", "type": "by_product", "product_id": "nb_slag"}]},
        {"id": "nb_roll", "name": "TEST_Rolling", "inputs": [
            {"id": "nb_roll_crude", "type": "intermediate_product", "product_id": "nb_crude"},
            {"id": "nb_roll_flare", "type": "flaring"},
            {"id": "nb_roll_el", "type": "electricity", "source": "grid", "ef": 0.5, "tracking": "allocation", "allocation_pct": 60}],
         "outputs": [{"id": "nb_roll_bar", "type": "final_product", "product_id": "nb_bar"}]},
        {"id": "nb_pp", "name": "TEST_Power Plant", "inputs": [{"id": "nb_pp_wg", "type": "waste_gas"}],
         "outputs": [{"id": "nb_pp_el", "type": "electricity"}]},
        {"id": "nb_sin", "name": "TEST_Sinter plant", "inputs": [
            {"id": "nb_sin_crude", "type": "intermediate_product", "product_id": "nb_crude"}],
         "outputs": [{"id": "nb_sin_out", "type": "final_product", "product_id": "nb_sinter"}]},
    ]
    routes = [{"id": "nb_r1", "name": "TEST_Route Bars", "final_product_id": "nb_bar", "benchmark_route": "(E)",
               "nodes": [{"id": "a", "process_id": "nb_pp", "x": 0, "y": 0}, {"id": "b", "process_id": "nb_eaf", "x": 200, "y": 0},
                         {"id": "c", "process_id": "nb_roll", "x": 400, "y": 0}],
               "links": [{"id": "l1", "from": "a", "to": "b"}, {"id": "l2", "from": "b", "to": "c"}]},
              {"id": "nb_r2", "name": "TEST_Route Sinter", "final_product_id": "nb_sinter", "benchmark_route": "(E)",
               "nodes": [{"id": "x", "process_id": "nb_eaf", "x": 0, "y": 0}, {"id": "y", "process_id": "nb_sin", "x": 200, "y": 0}],
               "links": [{"id": "l3", "from": "x", "to": "y"}]}]
    return products, processes, routes


def strip(procs):
    return [{k: v for k, v in p.items() if k in ("id", "name", "units", "inputs", "outputs")} for p in procs]


def setq(procs, q):
    for p in procs:
        for row in (*p["inputs"], *p["outputs"]):
            if row["id"] in q:
                row.update(q[row["id"]])
    return procs


@pytest.fixture(scope="module")
def run(s):
    facs = s.get(f"{API}/platform/facilities").json()
    fac = next(f for f in facs if f["name"] == "Fac2")
    r = s.post(f"{API}/installations", json={"facility_id": fac["id"], "cn_codes": []})
    assert r.status_code == 200, r.text
    inst = r.json()
    CREATED["installations"].append(inst["id"])
    products, processes, routes = structure()
    r = s.put(f"{API}/installations/{inst['id']}", json={"name": "QA Steel NB", "products": products, "processes": processes, "routes": routes})
    assert r.status_code == 200, r.text
    r = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2026, "route_id": "nb_r1"})
    assert r.status_code == 200, r.text
    CREATED["runs"].append(r.json()["id"])
    r2 = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2026, "route_id": "nb_r2"})
    assert r2.status_code == 200, r2.text
    CREATED["runs"].append(r2.json()["id"])
    return {"inst": inst, "rid": r.json()["id"], "rid2": r2.json()["id"]}


BASE_Q = {"nb_eaf_scrap": {"quantity": 1100}, "nb_eaf_el": {"quantity": 400}, "nb_eaf_out": {"quantity": 1000},
          "nb_roll_bar": {"quantity": 950}, "nb_roll_el": {"quantity": 100}, "nb_pp_wg": {"quantity": 0.5}, "nb_pp_el": {"quantity": 100}}


def put(s, rid, q):
    doc = s.get(f"{API}/installations/{rid}").json()
    procs = setq(strip(copy.deepcopy(doc["processes"])), q)
    r = s.put(f"{API}/installations/{rid}", json={"processes": procs})
    assert r.status_code == 200, r.text
    return r.json()


def res(doc, name):
    return next(p for p in doc["results"]["processes"] if p["name"] == name)


class TestNewBatches:
    def test_units_carried_to_run_results(self, s, run):
        doc = put(s, run["rid"], BASE_Q)
        assert res(doc, "TEST_EAF").get("units") == "EAF1, LF2", res(doc, "TEST_EAF").get("units")

    def test_flaring_adds_direct_emissions(self, s, run):
        before = put(s, run["rid"], {**BASE_Q, "nb_roll_flare": {"quantity": 0}})
        after = put(s, run["rid"], {**BASE_Q, "nb_roll_flare": {"quantity": 1000}})
        rp = next(p for p in after["processes"] if p["id"] == "nb_roll")
        assert abs(rp["other_direct_em"] - 3.93) < 1e-6
        print("roll before", {k: v for k, v in res(before, "TEST_Rolling").items() if isinstance(v, (int, float))})
        print("roll after", {k: v for k, v in res(after, "TEST_Rolling").items() if isinstance(v, (int, float))})
        assert res(before, "TEST_Rolling") != res(after, "TEST_Rolling")

    def test_power_plant_factor_and_consumer(self, s, run):
        doc = put(s, run["rid"], BASE_Q)
        pp = res(doc, "TEST_Power Plant")
        assert pp.get("utility") is True
        assert abs(pp["el_factor"] - 0.5 * 56.1 / 100) < 1e-9, pp
        eaf = res(doc, "TEST_EAF")
        print("EAF result", {k: v for k, v in eaf.items() if k not in ("goods",)})
        # EAF uses 400 MWh private electricity with no own factor -> 400 * 0.2805 indirect
        text = str(eaf)
        assert "112.2" in text or any(abs(v - 112.2) < 1e-6 for v in eaf.values() if isinstance(v, (int, float))), "EAF indirect does not use plant factor"

    def test_output_carbon_reduces_direct(self, s, run):
        before = put(s, run["rid"], {**BASE_Q, "nb_eaf_slag": {"quantity": 0, "carbon_pct": None}})
        after = put(s, run["rid"], {**BASE_Q, "nb_eaf_slag": {"quantity": 100, "carbon_pct": 1}})
        sb = [x for x in before["source_streams"] if x["process_id"] == "nb_eaf"]
        sa = [x for x in after["source_streams"] if x["process_id"] == "nb_eaf"]
        assert any("carbon leaving" in x["name"] for x in sa)
        b, a = res(before, "TEST_Bars" if False else "TEST_EAF"), res(after, "TEST_EAF")
        print("EAF dir before/after", b.get("attr_direct"), a.get("attr_direct"), len(sb), len(sa))
        assert a["attr_direct"] < b["attr_direct"]
        assert abs((b["attr_direct"] - a["attr_direct"]) - 1 * 44 / 12) < 0.05

    def test_carbon_leaving_warning(self, s, run):
        doc = put(s, run["rid"], {**BASE_Q, "nb_eaf_slag": {"quantity": 100, "carbon_pct": 10}})
        assert any("More carbon leaves in outputs" in w for w in res(doc, "TEST_EAF")["warnings"])
        put(s, run["rid"], {**BASE_Q, "nb_eaf_slag": {"quantity": 0, "carbon_pct": None}})

    def test_allocation_under_100_warning(self, s, run):
        doc = put(s, run["rid"], BASE_Q)
        assert any(" only " in w for w in res(doc, "TEST_Rolling")["warnings"]), res(doc, "TEST_Rolling")["warnings"]

    def test_atypical_precursor_warning(self, s, run):
        doc = put(s, run["rid2"], {"nb_eaf_scrap": {"quantity": 1100}, "nb_eaf_out": {"quantity": 1000}, "nb_sin_out": {"quantity": 900}})
        w = res(doc, "TEST_Sinter plant")["warnings"]
        assert any("not a typical precursor" in x for x in w), (w, {k: v for k, v in res(doc, "TEST_Sinter plant").items() if k in ("error", "cn_code", "precursors", "goods")}, [p for p in doc.get("precursors", [])])
