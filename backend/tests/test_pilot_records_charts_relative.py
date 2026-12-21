# Repo-Pilot data mode: E2 record details/links, E4 records in source panel (API side), D2/D3 charts, A8 relative periods (live API, ORG1)
import os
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
    r = s.post(f"{BASE_URL}/api/pilot/ask", json={"question": q, "include_app_data": True, **kw}, timeout=200)
    assert r.status_code == 200, r.text[:300]
    d = r.json()
    print("\nQ:", q, "\nSUMMARY:", d.get("summary"), "\nNOTES:", d.get("notes"), "\nINTERP:", d.get("interpretation"))
    for b in d.get("blocks") or []:
        print("BLOCK:", b.get("type"), b.get("title"), b.get("columns"), b.get("rows"))
    return d


def text(d):
    return " ".join([d.get("summary") or "", " ".join(d.get("notes") or []), d.get("note") or "", " ".join(d.get("interpretation") or [])])


def records(d):
    return [r for src in d.get("sources") or [] for r in src.get("records") or []]


@pytest.fixture(scope="module")
def diesel(s):
    return ask(s, "diesel consumption by facility FY 2026-27")


# E2: records + links + /record endpoint
def test_diesel_records(diesel):
    recs = records(diesel)
    assert len(recs) == 7, len(recs)
    assert all(r["col"] == "emission" and r["link"] == "/ghg/scope1" for r in recs)
    assert {r["facility"] for r in recs} == {"Fac1"}


def test_record_endpoint(s, diesel):
    rid = records(diesel)[0]["id"]
    r = s.get(f"{BASE_URL}/api/pilot/record", params={"col": "emission", "id": rid})
    assert r.status_code == 200
    f = {x["label"]: x["value"] for x in r.json()["fields"]}
    print(f)
    assert f.get("facility") == "Fac1"
    assert any("Stationary" in str(v) for v in f.values())
    assert "_id" not in f and "organization_id" not in f


def test_record_errors(s):
    assert s.get(f"{BASE_URL}/api/pilot/record", params={"col": "emission", "id": "nope-123"}).status_code == 404
    assert s.get(f"{BASE_URL}/api/pilot/record", params={"col": "users", "id": "x"}).status_code == 400
    assert requests.get(f"{BASE_URL}/api/pilot/record", params={"col": "emission", "id": "x"}).status_code in (401, 403)


def test_base_year_link(s):
    d = ask(s, "base year emissions for scope 1")
    links = [src.get("link") for src in d.get("sources") or []]
    print("LINKS", links)
    assert "/ghg/base-year" in links


def test_energy_water_links(s):
    e = ask(s, "total electricity consumption FY 2026-27")
    w = ask(s, "total water consumption FY 2026-27")
    er, wr = records(e), records(w)
    assert er and all(r["link"] == "/environment/energy" and r["col"] == "environment" for r in er)
    assert wr and all(r["link"] == "/environment/water" for r in wr)


# D2/D3 charts
def test_chart_two_facility_lines(s):
    d = ask(s, "monthly electricity use for Fac1 and Fac2 FY 2026-27")
    lines = [b for b in d["blocks"] if b["type"] == "line"]
    assert len(lines) == 1, [b["type"] for b in d["blocks"]]
    b = lines[0]
    assert len(b["columns"]) == 3 and any("Fac1" in c for c in b["columns"]) and any("Fac2" in c for c in b["columns"])
    assert len(b["rows"]) == 6


def test_chart_monthly_diesel(s):
    d = ask(s, "monthly diesel quantity FY 2026-27")
    ch = [b for b in d["blocks"] if b["type"] in ("line", "bar")]
    assert ch and len(ch[0]["rows"]) >= 6


def test_chart_renewable_donut(s):
    d = ask(s, "what share of our energy was renewable in FY 2026-27")
    dn = [b for b in d["blocks"] if b["type"] == "donut"]
    assert dn, [b["type"] for b in d["blocks"]]
    assert [r[0] for r in dn[0]["rows"]] == ["Selected", "Rest of the base"]


def test_chart_water_h1_h2(s):
    d = ask(s, "water consumption H1 vs H2 FY 2026-27")
    assert d["blocks"] or d["summary"]
    print([b["type"] for b in d["blocks"]])


def test_chart_builder_two_years():
    from modules.pilot.engine.dq.speak import _chart
    items = [{"entity": f"{m} {y}", "label": "Energy", "period": p, "value": v, "unit": "GJ"} for (m, y, p, v) in [
        ("April", 2025, "FY 2025-2026", 1.0), ("May", 2025, "FY 2025-2026", 2.0),
        ("April", 2026, "FY 2026-2027", 3.0), ("May", 2026, "FY 2026-2027", 4.0), ("June", 2026, "FY 2026-2027", 5.0)]]
    r = {"query": {"operation": "trend", "group_by": "month"}, "items": items, "interpretation": "x"}
    b = _chart(r, 1)
    print(b)
    assert b["columns"] == ["Month", "FY 2025-2026 (GJ)", "FY 2026-2027 (GJ)"]
    assert [row[0] for row in b["rows"]] == ["Apr", "May", "Jun"]
    assert b["rows"][2][1] == "" and b["rows"][2][2] != ""
    assert b["type"] == "line"


# A8 relative periods
@pytest.fixture(scope="module")
def q2(s):
    return ask(s, "diesel consumption in Q2 FY 2026-27")


def test_next_quarter(s, q2):
    d = ask(s, "and for the next quarter?", previous_id=q2["id"])
    t = text(d)
    assert "'next quarter' was counted from the last question's period and read as Q3 FY 2026-2027" in t


def test_previous_quarter(s, q2):
    d = ask(s, "the previous quarter", previous_id=q2["id"])
    assert "Q1 FY 2026-2027" in text(d)


def test_same_period_last_year(s, q2):
    d = ask(s, "same period last year", previous_id=q2["id"])
    t = text(d)
    assert "Q2 FY 2025-2026" in t


def test_last_month_from_today(s):
    t = text(ask(s, "water consumption last month"))
    assert "November 2026" in t and "today" in t


def test_this_and_last_quarter(s):
    assert "Q3 FY 2026-2027" in text(ask(s, "diesel this quarter"))
    assert "Q2 FY 2026-2027" in text(ask(s, "diesel last quarter"))


def test_previous_quarter_after_fy(s):
    fy = ask(s, "diesel FY 2026-27")
    t = text(ask(s, "and the previous quarter?", previous_id=fy["id"]))
    assert "Q2 FY 2026-2027" in t and "today" in t
