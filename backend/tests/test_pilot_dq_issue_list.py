# Repo-Pilot internal data mode (/api/pilot): issue list A1-A10, B1, C1-C3, E1 regression tests (live API, ORG1)
import os
import re
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
EMAIL, PASSWORD = "goyalsomil2001@gmail.com", "TestUser123!"


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
    if r.status_code != 200:
        pytest.skip("login failed")
    d = r.json()
    sess.headers.update({"Authorization": f"Bearer {d.get('access_token') or d.get('token')}"})
    return sess


def ask(s, q, **kw):
    r = s.post(f"{BASE_URL}/api/pilot/ask", json={"question": q, **kw}, timeout=180)
    assert r.status_code == 200, r.text[:300]
    d = r.json()
    print("\nQ:", q, "\nSUMMARY:", d.get("summary"), "\nNOTES:", d.get("notes"), d.get("note"), "\nINTERP:", d.get("interpretation"))
    return d


def text(d):
    return " ".join([d.get("summary") or "", " ".join(d.get("notes") or []), d.get("note") or "", " ".join(d.get("interpretation") or [])])


def chips(d, i=0):
    return {c["key"]: c for c in (d.get("chips") or [[]])[i]}


# C2/C3: chip structure
def test_chips_structure(s):
    d = ask(s, "total water consumption FY 2026-27")
    c = chips(d)
    assert c["dataset"]["options"] is None and c["operation"]["options"] is None
    for k in ("facility", "source", "period0", "group", "unit", "status"):
        assert c[k]["options"], k
        assert any(o["label"] == c[k]["label"] for o in c[k]["options"]), f"C3 label mismatch {k}"
    assert "1.398" in d["summary"]


# C1: multi-change chip edit, group facility + Litres
def test_chip_edit_multi(s):
    d = ask(s, "total water consumption FY 2026-27")
    r = s.post(f"{BASE_URL}/api/pilot/ask/chip", json={"answer_id": d["id"], "changes": [
        {"query_index": 0, "key": "group", "value": "facility"}, {"query_index": 0, "key": "unit", "value": "Litres"}]}, timeout=180)
    assert r.status_code == 200, r.text[:300]
    n = r.json()
    print("\nCHIP EDIT:", n["summary"], n.get("interpretation"))
    c = chips(n)
    assert c["group"]["label"] == "By facility"
    assert c["unit"]["label"] == "Litres"
    assert "1,398" in text(n) or "1398" in text(n)


def test_chip_old_body_rejected(s):
    d = ask(s, "total water consumption FY 2026-27")
    r = s.post(f"{BASE_URL}/api/pilot/ask/chip", json={"answer_id": d["id"], "key": "unit", "value": "Litres"})
    assert r.status_code == 422


def test_chip_bad_value_400(s):
    d = ask(s, "total water consumption FY 2026-27")
    r = s.post(f"{BASE_URL}/api/pilot/ask/chip", json={"answer_id": d["id"], "changes": [{"query_index": 0, "key": "dataset", "value": "ghg"}]})
    assert r.status_code == 400
    r = s.post(f"{BASE_URL}/api/pilot/ask/chip", json={"answer_id": "nope", "changes": [{"query_index": 0, "key": "unit", "value": "kL"}]})
    assert r.status_code == 404


# A1/A5/A6: wrong period never silent; stated figure cannot be checked
def test_fy2425_withdrawal(s):
    d = ask(s, "Confirm our FY 2024-25 water withdrawal was 4,12,000 kL.")
    c = chips(d)
    assert c["period0"]["label"] == "FY 2024-2025"
    t = text(d)
    assert "cannot be checked" in t
    assert "April 2026" in t and "July 2026" in t


# A2: incomplete periods warned, no 99.7% claim
def test_h1_h2(s):
    d = ask(s, "water consumption H1 vs H2 FY 2026-27, did it fall?")
    assert "99.7" not in d["summary"]
    assert "incomplete" in d["summary"].lower() or "in the future" in d["summary"].lower() or "in progress" in d["summary"].lower()
    assert sum(1 for n in d.get("notes") or [] if re.search(r"completed months have data|in the future", n)) >= 2


# A3: renewable share
def test_renewable_energy_share(s):
    d = ask(s, "what share of our energy was renewable in FY 2026-27?")
    assert "78.8" in d["summary"]
    assert "Share base" in text(d)


def test_renewable_electricity_share(s):
    d = ask(s, "what share of electricity was renewable in FY 2026-27")
    m = [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)\s*%", d["summary"])]
    assert m and all(v <= 100 for v in m)
    assert any(abs(v - 90.6) < 0.2 for v in m)


# A4/A7/A9/E1: diesel by facility in litres, outlier flagged
def test_diesel_by_facility_litres(s):
    d = ask(s, "diesel consumption by facility in litres FY 2026-27")
    t = text(d)
    assert "Litres" in t
    assert any("Breakdown by facility" in i or "By facility" in i for i in d.get("interpretation") or []) or chips(d)["group"]["label"] == "By facility"
    assert re.search(r"Check this value: Diesel in September 2026.*9\d%", t)
    recs = [r for src in d["sources"] for r in (src.get("records") or [])]
    assert recs


# B1: details form
def test_details_form(s):
    d = ask(s, "how much oil")
    print("FORM:", d.get("form"))
    assert d["status"] == "needs_input" and d.get("form")
    assert len(d["form"]) <= 4
    for f in d["form"]:
        assert f["default"] in [o["value"] for o in f["options"]]
    det = [{"key": f["key"], "value": f["default"]} for f in d["form"]]
    n = ask(s, "how much oil", details=det)
    assert n["status"] not in ("needs_input",)


# A5: stated figure matches / does not match
def test_verdict_match(s):
    d = ask(s, "Confirm diesel quantity in FY 2026-27 was 2,49,207 litres")
    assert "matches" in text(d) and "does not match" not in text(d)


def test_verdict_mismatch(s):
    d = ask(s, "Confirm total energy in FY 2026-27 was 100 GJ")
    assert "does not match" in text(d) and "difference" in text(d)


# A6: future period
def test_future_period(s):
    d = ask(s, "water withdrawal in FY 2028-29")
    t = text(d)
    assert "future" in t and "April 2028" in t


# Regression
def test_base_year(s):
    d = ask(s, "base year emissions for scope 1")
    t = text(d)
    assert "1,230" in t and "4,566" in t


def test_biogenic(s):
    d = ask(s, "is there any biogenic emissions?")
    assert re.search(r"no |none|not recorded|zero", d["summary"].lower())


def test_brsr_completion(s):
    d = ask(s, "what is the completion % of brsr")
    assert "Could not be matched to a source" not in text(d)
    assert d["summary"]
