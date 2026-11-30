# Value Chain (Scope 3.1) module: end-to-end API regression (customer + supplier + public verify)
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
VC = f"{BASE_URL}/api/value-chain"
CUST = ("goyalsomil2001@gmail.com", "TestUser123!")
SUP = ("vc-supplier-test@example.com", "TestUser123!")
NONADMIN = ("goyalsomil2001+1@gmail.com", "TestUser123!")

STATE: dict = {}   # shared across ordered tests (ids created by this run, cleaned in mongo at the end)


def _login(email, pw):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        return None
    d = r.json()
    tok = d.get("access_token") or d.get("token")
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


@pytest.fixture(scope="module")
def cust():
    s = _login(*CUST)
    if not s:
        pytest.skip("customer login failed")
    return s


@pytest.fixture(scope="module")
def sup():
    s = _login(*SUP)
    if not s:
        pytest.skip("supplier login failed")
    return s


# --- identity / RBAC
def test_customer_me(cust):
    r = cust.get(f"{VC}/customer/me")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["user"]["kind"] == "customer" and d["user"]["role"] == "admin"
    assert d["customer"]["id"] == "9067d872-8a3a-4ed9-8494-e3ef04952f7c"


def test_supplier_me(sup):
    r = sup.get(f"{VC}/supplier/me")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["supplier"]["name"] == "Test Supplier RA 01"
    STATE["supplier_id"] = d["supplier"]["id"]


def test_cross_role_403(cust, sup):
    assert sup.get(f"{VC}/customer/products").status_code == 403
    assert sup.get(f"{VC}/customer/me").status_code == 403
    assert cust.get(f"{VC}/supplier/tasks").status_code == 403
    assert cust.get(f"{VC}/supplier/me").status_code == 403
    assert requests.get(f"{VC}/customer/products").status_code in (401, 403)


def test_nonadmin_readonly():
    s = _login(*NONADMIN)
    if not s:
        pytest.skip("non-admin login failed")
    me = s.get(f"{VC}/customer/me")
    assert me.status_code == 200, me.text
    assert me.json()["user"]["role"] == "viewer"
    r = s.post(f"{VC}/customer/products", json={"name": "TEST_x", "reporting_year": 2026, "volume": 1})
    assert r.status_code == 403


# --- factors
def test_factors_loaded(cust):
    summ = cust.get(f"{VC}/customer/factors/summary").json()
    if not summ:
        r = cust.post(f"{VC}/customer/factors/load-starter")
        assert r.status_code == 200, r.text
        summ = cust.get(f"{VC}/customer/factors/summary").json()
    cats = {x["category"] for x in summ}
    assert {"material", "electricity"} <= cats, cats
    rows = cust.get(f"{VC}/customer/factors", params={"category": "material", "limit": 5}).json()
    assert rows["total"] > 0


# --- suppliers
def test_suppliers_and_available(cust):
    sups = cust.get(f"{VC}/customer/suppliers").json()
    names = [s["name"] for s in sups]
    assert "Test Supplier RA 01" in names
    av = cust.get(f"{VC}/customer/suppliers/available").json()
    taken = {s.get("relationship_id") for s in sups}
    assert all(a["relationship_id"] not in taken for a in av)
    bad = cust.post(f"{VC}/customer/suppliers", json={"relationship_id": "nope"})
    assert bad.status_code == 422


# --- product -> line -> allocation -> assignment
def test_product_flow(cust):
    sid = STATE.get("supplier_id") or next(s["id"] for s in cust.get(f"{VC}/customer/suppliers").json() if s["name"] == "Test Supplier RA 01")
    STATE["supplier_id"] = sid
    tag = uuid.uuid4().hex[:6]
    p = cust.post(f"{VC}/customer/products", json={"name": f"TEST_Prod_{tag}", "code": "T1", "reporting_year": 2026, "volume": 1000})
    assert p.status_code == 200, p.text
    pid = p.json()["id"]
    STATE["product_id"] = pid
    l = cust.post(f"{VC}/customer/products/{pid}/lines", json={"qty": 2, "new_item": {"name": f"TEST_Item_{tag}", "part_number": "TP-1", "declared_unit": "piece", "unit_mass_kg": 1.5}})
    assert l.status_code == 200, l.text
    iid = l.json()["item_id"]
    STATE["item_id"] = iid
    # >100% rejected
    over = cust.put(f"{VC}/customer/items/{iid}/allocations", json={"mode": "share", "rows": [{"supplier_id": sid, "share_pct": 120}]})
    assert over.status_code == 422
    a = cust.put(f"{VC}/customer/items/{iid}/allocations", json={"mode": "share", "rows": [{"supplier_id": sid, "share_pct": 100}]})
    assert a.status_code == 200, a.text
    assert a.json()["alloc"]["complete"] is True
    asg = cust.post(f"{VC}/customer/products/{pid}/assign", json={})
    assert asg.status_code == 200, asg.text
    assert asg.json()["created"] == 1
    rows = cust.get(f"{VC}/customer/assignments").json()
    mine = [r for r in rows if r["item_id"] == iid]
    assert len(mine) == 1 and mine[0]["status"] == "Assigned"
    STATE["aid"] = mine[0]["id"]
    got = cust.get(f"{VC}/customer/products/{pid}").json()
    assert got["lines"][0]["qty"] == 2


# --- supplier fills builder and submits
def test_supplier_submit(sup):
    aid = STATE.get("aid") or pytest.skip("no assignment")
    tasks = sup.get(f"{VC}/supplier/tasks").json()
    assert any(t["id"] == aid for t in tasks)
    cat = sup.get(f"{VC}/supplier/catalog").json()
    assert cat["factors_loaded"] is True
    mat = cat["materials"][0]["key"]
    country = "India" if "India" in cat["countries"] else cat["countries"][0]
    inputs = {"about": {"unit_mass_kg": 1.5, "site_name": "TEST site", "site_country": country},
              "materials": [{"id": "m1", "material_key": mat, "mass_kg": 1.5, "scrap_pct": 5}],
              "energy": [{"id": "e1", "kind": "electricity", "qty": 2, "unit": "kWh", "basis": "per_piece"}],
              "transport": [{"id": "t1", "mode": cat["transport"][0]["key"], "distance_km": 200}]}
    calc = sup.post(f"{VC}/supplier/tasks/{aid}/calculate", json={"inputs": inputs})
    assert calc.status_code == 200, calc.text
    assert "factor" not in str(calc.json()["lines"][0].keys())
    sv = sup.put(f"{VC}/supplier/tasks/{aid}/inputs", json={"inputs": inputs})
    assert sv.status_code == 200, sv.text
    assert sv.json()["total"] > 0, sv.json()
    sb = sup.post(f"{VC}/supplier/tasks/{aid}/submit")
    assert sb.status_code == 200, sb.text
    assert sb.json()["version"] == 1
    t = sup.get(f"{VC}/supplier/tasks/{aid}").json()
    assert t["status"] == "Submitted" and t["editable"] is False


# --- customer reviews and approves; dashboard, export, certificate
def test_review_approve(cust, sup):
    aid = STATE.get("aid") or pytest.skip("no assignment")
    rv = cust.get(f"{VC}/customer/reviews/{aid}")
    assert rv.status_code == 200, rv.text
    assert rv.json()["status"] == "Submitted" and rv.json()["result"]["total"] > 0
    ap = cust.post(f"{VC}/customer/reviews/{aid}/approve", json={"comment": "TEST ok"})
    assert ap.status_code == 200, ap.text
    assert cust.post(f"{VC}/customer/reviews/{aid}/approve", json={}).status_code == 409
    dash = cust.get(f"{VC}/customer/dashboard").json()
    assert dash["scope3_t"] > 0, dash.get("scope3_t")
    ex = cust.get(f"{VC}/customer/export.xlsx")
    assert ex.status_code == 200 and ex.content[:2] == b"PK"
    cert = sup.get(f"{VC}/supplier/tasks/{aid}/certificate")
    assert cert.status_code == 200, cert.text
    STATE["code"] = cert.json()["code"]
    assert cert.json()["customer"]


def test_public_verify():
    code = STATE.get("code") or pytest.skip("no certificate")
    r = requests.get(f"{VC}/verify/{code}")
    assert r.status_code == 200, r.text
    assert r.json()["valid"] is True
    assert requests.get(f"{VC}/verify/SR-0000000000").status_code == 404


def test_other_pages(cust, sup):
    for path in ("simulator", "analysis", "caps", "settings", "outbox", "audit", "items", f"products/{STATE.get('product_id','x')}/rollup"):
        r = cust.get(f"{VC}/customer/{path}")
        assert r.status_code == 200, (path, r.status_code, r.text[:200])
    for path in ("history", "benchmark", "caps"):
        r = sup.get(f"{VC}/supplier/{path}")
        assert r.status_code == 200, (path, r.status_code, r.text[:200])
