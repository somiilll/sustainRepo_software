# CBAM iron & steel guidance-alignment: status, runs (route/year, 409), multi-good results, utility, joint, route mix, shipments.
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api/cbam"
CREATED = {"installations": [], "runs": [], "shipments": []}


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "goyalsomil2001@gmail.com", "password": "TestUser123!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    sess.headers.update({"Authorization": f"Bearer {r.json()['access_token']}"})
    yield sess
    if os.environ.get("CBAM_QA_KEEP"):
        print("KEEP", CREATED)
        return
    for sid, iid in CREATED["shipments"]:
        sess.delete(f"{API}/installations/{iid}/shipments/{sid}")
    for rid in CREATED["runs"]:
        sess.delete(f"{API}/installations/{rid}")
    for iid in CREATED["installations"]:
        sess.delete(f"{API}/installations/{iid}")


def structure():
    products = [
        {"id": "qa_scrap", "name": "TEST_Scrap", "type": "raw", "cn_code": ""},
        {"id": "qa_crude", "name": "TEST_Crude steel", "type": "intermediate", "cn_code": "72071111"},
        {"id": "qa_sheet", "name": "TEST_Sheets", "type": "final", "cn_code": "72081000"},
        {"id": "qa_bar", "name": "TEST_Bars", "type": "final", "cn_code": "72131000"},
    ]
    processes = [
        {"id": "qa_eaf", "name": "TEST_EAF", "inputs": [
            {"id": "qa_eaf_scrap", "type": "raw_material", "product_id": "qa_scrap", "rm_method": "ef", "ef": 0.01},
            {"id": "qa_eaf_el", "type": "electricity", "source": "grid", "ef": 0.5}],
         "outputs": [{"id": "qa_eaf_out", "type": "intermediate_product", "product_id": "qa_crude", "use_scope": "full"}]},
        {"id": "qa_roll", "name": "TEST_Rolling", "inputs": [
            {"id": "qa_roll_crude", "type": "intermediate_product", "product_id": "qa_crude"},
            {"id": "qa_roll_flare", "type": "flaring"}],
         "outputs": [{"id": "qa_roll_sheet", "type": "final_product", "product_id": "qa_sheet"},
                     {"id": "qa_roll_bar", "type": "final_product", "product_id": "qa_bar"}]},
        {"id": "qa_pp", "name": "TEST_Power Plant", "inputs": [{"id": "qa_pp_wg", "type": "waste_gas"}],
         "outputs": [{"id": "qa_pp_el", "type": "electricity"}]},
    ]
    routes = [{"id": "qa_route1", "name": "TEST_Route A", "final_product_id": "qa_sheet", "benchmark_route": "(E)",
               "nodes": [{"id": "n1", "process_id": "qa_eaf", "x": 0, "y": 0}, {"id": "n2", "process_id": "qa_roll", "x": 200, "y": 0},
                         {"id": "n3", "process_id": "qa_pp", "x": 400, "y": 0}],
               "links": [{"id": "l1", "from": "n1", "to": "n2"}]},
              {"id": "qa_route2", "name": "TEST_Route B", "final_product_id": "qa_bar", "benchmark_route": "(E)",
               "nodes": [{"id": "m1", "process_id": "qa_eaf", "x": 0, "y": 0}, {"id": "m2", "process_id": "qa_roll", "x": 200, "y": 0}],
               "links": [{"id": "l2", "from": "m1", "to": "m2"}]}]
    return products, processes, routes


@pytest.fixture(scope="module")
def inst(s):
    facs = s.get(f"{API}/platform/facilities").json()
    fac = next(f for f in facs if f["name"] == "Fac2")
    r = s.post(f"{API}/installations", json={"facility_id": fac["id"], "cn_codes": []})
    assert r.status_code == 200, r.text
    doc = r.json()
    CREATED["installations"].append(doc["id"])
    return doc


class TestInstallationStatus:
    def test_not_started_then_completed(self, s, inst):
        got = s.get(f"{API}/installations/{inst['id']}").json()
        assert got["status"] == "Not Started"
        products, processes, routes = structure()
        r = s.put(f"{API}/installations/{inst['id']}", json={"name": "QA Steel", "products": products, "processes": processes[:2], "routes": []})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "In Progress"
        r = s.put(f"{API}/installations/{inst['id']}", json={"products": products, "processes": processes, "routes": routes})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "Completed"
        listed = next(i for i in s.get(f"{API}/installations").json() if i["id"] == inst["id"])
        assert listed["status"] == "Completed" and listed["name"] == "QA Steel"

    def test_benchmark_routes_have_names(self, s):
        r = s.get(f"{API}/reference/benchmark-routes", params={"cn": "72071111"})
        labels = [o["label"] for o in r.json()["72071111"]]
        assert "Carbon steel based on BF/BOF" in labels


class TestRuns:
    def test_create_run_requires_route_and_409(self, s, inst):
        r = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2026})
        assert r.status_code == 422
        r = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2026, "route_id": "qa_route1"})
        assert r.status_code == 200, r.text
        run = r.json()
        CREATED["runs"].append(run["id"])
        assert run["route_name"] == "TEST_Route A" and run["reporting_year"] == 2026
        dup = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2026, "route_id": "qa_route1"})
        assert dup.status_code == 409
        r2 = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2027, "route_id": "qa_route2"})
        assert r2.status_code == 200
        CREATED["runs"].append(r2.json()["id"])
        listed = {x["id"]: x for x in s.get(f"{API}/runs").json()}
        assert listed[run["id"]]["status"] == "Not Started"

    def test_quantities_results_multigood(self, s):
        rid = CREATED["runs"][0]
        run = s.get(f"{API}/installations/{rid}").json()
        procs = run["processes"]
        for p in procs:
            for i in p.get("inputs", []):
                if i["id"] == "qa_eaf_scrap": i["quantity"] = 1100
                if i["id"] == "qa_eaf_el": i["quantity"] = 500
                if i["id"] == "qa_roll_flare": i["quantity"] = 1000
                if i["id"] == "qa_pp_wg": i["quantity"] = 0.5
            for o in p.get("outputs", []):
                if o["id"] == "qa_roll_sheet": o["quantity"] = 600
                if o["id"] == "qa_roll_bar": o["quantity"] = 400
                if o["id"] == "qa_pp_el": o["quantity"] = 100
        r = s.put(f"{API}/installations/{rid}", json={"processes": [{k: v for k, v in p.items() if k in ("id", "name", "inputs", "outputs")} for p in procs]})
        assert r.status_code == 200, r.text
        doc = r.json()
        assert doc["status"] == "In Progress"
        res = {p["name"]: p for p in doc["results"]["processes"]}
        roll = res["TEST_Rolling"]
        assert roll["error"] is None, roll["error"]
        assert {g["cn_code"] for g in roll["goods"]} == {"72081000", "72131000"}
        assert all("table_3_1" in g for g in roll["goods"])
        assert roll.get("sefa_incomplete") is True  # crude steel fully used, no quantity
        assert res["TEST_Power Plant"].get("utility") is True and res["TEST_Power Plant"]["error"] is None
        assert doc["results"]["joint"] == {"active": False, "requested": False, "blockers": []}
        # flaring contributes 1000 * 0.00393 t to other direct emissions
        rp = next(p for p in doc["processes"] if p["id"] == "qa_roll")
        assert abs(rp["other_direct_em"] - 3.93) < 1e-6

    def test_joint_mode_and_blocker(self, s):
        rid = CREATED["runs"][0]
        doc = s.put(f"{API}/installations/{rid}", json={"joint_process": True}).json()
        assert doc["results"]["joint"]["active"] is True
        run = s.get(f"{API}/installations/{rid}").json()
        procs = [{k: v for k, v in p.items() if k in ("id", "name", "inputs", "outputs")} for p in run["processes"]]
        for p in procs:
            for o in p["outputs"]:
                if o["id"] == "qa_eaf_out": o.update(use_scope="partial", quantity=1000, outside_quantity=0)
        doc = s.put(f"{API}/installations/{rid}", json={"processes": procs}).json()
        j = doc["results"]["joint"]
        assert j["requested"] is True and j["active"] is False and "TEST_Crude steel" in j["blockers"]
        s.put(f"{API}/installations/{rid}", json={"joint_process": False})

    def test_route_mix_weighted_benchmark(self, s):
        rid = CREATED["runs"][0]
        doc = s.put(f"{API}/installations/{rid}", json={"route_mix": {"72081000": [{"route": "(C)", "quantity": 300}, {"route": "(E)", "quantity": 300}]},
                                                       "steel_data": {"72081000": {"carbon_pct": 0.2}}}).json()
        roll = next(p for p in doc["results"]["processes"] if p["name"] == "TEST_Rolling")
        sheet = next(g for g in roll["goods"] if g["cn_code"] == "72081000")
        bar = next(g for g in roll["goods"] if g["cn_code"] == "72131000")
        assert "weighted" in sheet["bm_indicator"], sheet
        assert sheet["bm_a"] != bar["bm_a"] or sheet["sefa"] != bar["sefa"]

    def test_change_details_keeps_quantities_and_409(self, s, inst):
        rid, rid2 = CREATED["runs"]
        bad = s.put(f"{API}/runs/{rid2}/details", json={"route_id": "qa_route1", "reporting_year": 2026})
        assert bad.status_code == 409
        r = s.put(f"{API}/runs/{rid}/details", json={"route_id": "qa_route2", "reporting_year": 2028})
        assert r.status_code == 200, r.text
        doc = r.json()
        assert doc["route_id"] == "qa_route2" and doc["reporting_year"] == 2028 and doc["route_name"] == "TEST_Route B"
        eaf = next(p for p in doc["processes"] if p["id"] == "qa_eaf")
        assert next(i for i in eaf["inputs"] if i["id"] == "qa_eaf_scrap")["quantity"] == 1100
        assert not any(p["id"] == "qa_pp" for p in doc["processes"])
        r = s.put(f"{API}/runs/{rid}/details", json={"route_id": "qa_route1", "reporting_year": 2026})
        assert r.status_code == 200

    def test_shipment_uses_cn_sefa(self, s, inst):
        rid = CREATED["runs"][0]
        res = s.get(f"{API}/installations/{rid}").json()["results"]
        roll = next(p for p in res["processes"] if p["name"] == "TEST_Rolling")
        bar = next(g for g in roll["goods"] if g["cn_code"] == "72131000")
        r = s.post(f"{API}/installations/{inst['id']}/shipments", json={"ref": "TEST_SH1", "date": "2026-05-01", "process_id": "qa_roll", "cn_code": "72131000", "quantity_t": 10})
        assert r.status_code == 200, r.text
        sh = r.json()
        CREATED["shipments"].append((sh["id"], inst["id"]))
        assert sh["cn_code"] == "72131000"
        assert abs(sh["sefa"] - bar["sefa"]) < 1e-9


class TestBubbleNotSticky:
    # Bubble placeholder (1 t) must be dropped once the intermediate quantity is entered
    def test_bubble_cleared_after_quantity_entered(self, s):
        rid = CREATED["runs"][1]  # route B run, crude steel fully used
        run = s.get(f"{API}/installations/{rid}").json()
        procs = [{k: v for k, v in p.items() if k in ("id", "name", "inputs", "outputs")} for p in run["processes"]]
        for p in procs:
            for o in p["outputs"]:
                if o["id"] == "qa_eaf_out": o["quantity"] = 1000
                if o["id"] == "qa_roll_sheet": o["quantity"] = 600
                if o["id"] == "qa_roll_bar": o["quantity"] = 400
        doc = s.put(f"{API}/installations/{rid}", json={"processes": procs}).json()
        roll = next(p for p in doc["results"]["processes"] if p["name"] == "TEST_Rolling")
        assert not roll.get("sefa_incomplete"), "SEFA still flagged incomplete after crude steel quantity entered (stale bubble flag)"


class TestNewRunStatus:
    # A freshly created run with no quantities must be Not Started
    def test_new_run_not_started(self, s, inst):
        r = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2030, "route_id": "qa_route2"})
        assert r.status_code == 200, r.text
        CREATED["runs"].append(r.json()["id"])
        listed = {x["id"]: x for x in s.get(f"{API}/runs").json()}
        assert listed[r.json()["id"]]["status"] == "Not Started"


class TestRetestIteration2:
    # Shipments: a cn_code that is not a good of the process -> 422
    def test_shipment_bad_cn_422(self, s, inst):
        r = s.post(f"{API}/installations/{inst['id']}/shipments", json={"ref": "TEST_SH_BAD", "date": "2026-05-01", "process_id": "qa_roll", "cn_code": "72071111", "quantity_t": 5})
        assert r.status_code == 422, r.text

    # New run: consumer input carries no phantom 1 t and no bubble flag persisted as quantity
    def test_new_run_no_phantom_quantity(self, s):
        rid = CREATED["runs"][-1]
        run = s.get(f"{API}/installations/{rid}").json()
        roll = next(p for p in run["processes"] if p["id"] == "qa_roll")
        crude = next(i for i in roll["inputs"] if i["id"] == "qa_roll_crude")
        # while bubbled the derived 1 t stand-in is flagged bubble=True (not a real quantity)
        assert crude.get("quantity") in (None, "") or crude.get("bubble") is True, crude

    # Switching the intermediate to partly used clears bubble/sefa_incomplete
    def test_partial_scope_clears_bubble(self, s):
        rid = CREATED["runs"][-1]
        run = s.get(f"{API}/installations/{rid}").json()
        procs = [{k: v for k, v in p.items() if k in ("id", "name", "inputs", "outputs")} for p in run["processes"]]
        for p in procs:
            for o in p["outputs"]:
                if o["id"] == "qa_roll_sheet": o["quantity"] = 600
                if o["id"] == "qa_roll_bar": o["quantity"] = 400
            for i in p["inputs"]:
                if i["id"] == "qa_eaf_scrap": i["quantity"] = 1100
        doc = s.put(f"{API}/installations/{rid}", json={"processes": procs}).json()
        roll = next(p for p in doc["results"]["processes"] if p["name"] == "TEST_Rolling")
        assert roll.get("sefa_incomplete") is True
        procs = [{k: v for k, v in p.items() if k in ("id", "name", "inputs", "outputs")} for p in doc["processes"]]
        for p in procs:
            for o in p["outputs"]:
                if o["id"] == "qa_eaf_out": o.update(use_scope="partial", quantity=1000, outside_quantity=100)
        doc = s.put(f"{API}/installations/{rid}", json={"processes": procs}).json()
        res = {p["name"]: p for p in doc["results"]["processes"]}
        assert not res["TEST_Rolling"].get("sefa_incomplete")
        assert not res["TEST_EAF"].get("bubbled_into")
        listed = next(x for x in s.get(f"{API}/runs").json() if x["id"] == rid)
        assert any(x["name"] == "TEST_EAF" for x in listed["summary"])
