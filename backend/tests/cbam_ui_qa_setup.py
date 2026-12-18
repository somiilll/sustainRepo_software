# Setup/teardown of a 'QA Steel UI' installation + run for CBAM UI testing. Usage: python3 cbam_ui_qa_setup.py setup|teardown
import json
import os
import sys
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api/cbam"
IDS = "/tmp/cbam_ui_ids.json"

s = requests.Session()
tok = s.post(f"{BASE_URL}/api/auth/login", json={"email": "goyalsomil2001@gmail.com", "password": "TestUser123!"}).json()["access_token"]
s.headers["Authorization"] = f"Bearer {tok}"

if sys.argv[1] == "setup":
    sys.path.insert(0, os.path.dirname(__file__))
    from test_cbam_guidance_iron_steel import structure
    products, processes, routes = structure()
    for p in processes:
        if p["id"] == "qa_roll":
            p["units"] = "TEST_hot mill, rod mill"
    fac = next(f for f in s.get(f"{API}/platform/facilities").json() if f["name"] == "Fac2")
    inst = s.post(f"{API}/installations", json={"facility_id": fac["id"], "cn_codes": []}).json()
    r = s.put(f"{API}/installations/{inst['id']}", json={"name": "QA Steel UI", "products": products, "processes": processes, "routes": routes})
    assert r.status_code == 200, r.text
    run = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2026, "route_id": "qa_route1"}).json()
    run2 = s.post(f"{API}/runs", json={"installation_id": inst["id"], "reporting_year": 2027, "route_id": "qa_route2"}).json()
    ids = {"inst": inst["id"], "run": run["id"], "run2": run2["id"]}
    json.dump(ids, open(IDS, "w"))
    print(ids)
else:
    ids = json.load(open(IDS))
    for sh in s.get(f"{API}/installations/{ids['inst']}/shipments").json() or []:
        print("del shipment", s.delete(f"{API}/installations/{ids['inst']}/shipments/{sh['id']}").status_code)
    for k in ("run", "run2"):
        print(k, s.delete(f"{API}/installations/{ids[k]}").status_code)
    print("inst", s.delete(f"{API}/installations/{ids['inst']}").status_code)
