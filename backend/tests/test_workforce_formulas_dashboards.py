# Workforce formula parity: social detail / executive esg-summary / esg-analytics / BRSR KPI calculator
import os
import sys
import asyncio
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
load_dotenv("/app/frontend/.env")
sys.path.insert(0, "/app/backend")

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
ORG = "9067d872-8a3a-4ed9-8494-e3ef04952f7c"
ADMIN = "goyalsomil2001@gmail.com"
_db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def _mint(email):
    from shared.helpers.tokens import create_access_token
    import datetime as _dt
    u = _db.users.find_one({"email": email}, {"_id": 0, "id": 1})
    if not u:
        pytest.skip(f"user {email} missing")
    now = _dt.datetime.now(_dt.timezone.utc)
    sid = f"test-{u['id']}"
    _db.auth_sessions.update_one(
        {"sid": sid},
        {"$set": {"user_id": u["id"], "status": "active", "last_activity_at": now, "expires_at": now + _dt.timedelta(days=1)}},
        upsert=True,
    )
    return create_access_token({"sub": u["id"], "sid": sid})


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    sess.headers["Authorization"] = f"Bearer {_mint(ADMIN)}"
    return sess


# --- Social detail
def test_social_detail_fy2026(s):
    r = s.get(f"{BASE_URL}/api/dashboard/social-detail", params={"start_date": "2026-04-01", "end_date": "2027-03-31"})
    assert r.status_code == 200, r.text[:300]
    k = r.json()["kpis"]
    assert round(k["turnover_rate"], 2) == 57.61, k
    assert round(k["retention_rate"], 2) == 66.67, k
    assert round(k["ltifr"], 2) == 5.0, k


def test_social_detail_yyyy_mm_format(s):
    r = s.get(f"{BASE_URL}/api/dashboard/social-detail", params={"start_date": "2026-04", "end_date": "2027-03"})
    assert r.status_code == 200
    assert round(r.json()["kpis"]["turnover_rate"], 2) == 57.61


def test_social_detail_empty_period(s):
    r = s.get(f"{BASE_URL}/api/dashboard/social-detail", params={"start_date": "2024-04-01", "end_date": "2025-03-31"})
    assert r.status_code == 200, r.text[:300]
    k = r.json()["kpis"]
    print("empty period kpis", {x: k[x] for x in ("turnover_rate", "retention_rate", "ltifr")})
    assert not k["turnover_rate"]
    assert not k["retention_rate"]


def test_social_detail_single_month(s):
    # Only Jun-2026 monthly seeded records + no yearly? (FY condition may still include yearly)
    r = s.get(f"{BASE_URL}/api/dashboard/social-detail", params={"start_date": "2026-06-01", "end_date": "2026-06-30"})
    assert r.status_code == 200
    print("jun-2026 kpis", {x: r.json()["kpis"][x] for x in ("turnover_rate", "retention_rate", "ltifr")})


# --- Executive dashboard
def test_exec_summary_matches_social(s):
    r = s.get(f"{BASE_URL}/api/dashboard/esg-summary", params={"year": 2026})
    assert r.status_code == 200, r.text[:300]
    d = r.json()
    assert d["kpis"]["turnover_pct"]["value"] == 57.61, d["kpis"]["turnover_pct"]
    assert d["kpis"]["ltifr"]["value"] == 5.0, d["kpis"]["ltifr"]
    assert d["turnover"]["start"] == 840 and d["turnover"]["end"] == 809 and d["turnover"]["left"] == 475, d["turnover"]


def test_exec_summary_empty_year(s):
    r = s.get(f"{BASE_URL}/api/dashboard/esg-summary", params={"year": 2024})
    assert r.status_code == 200
    print("exec 2024", r.json()["kpis"]["turnover_pct"], r.json()["kpis"]["ltifr"])


# --- Regression of other dashboards
@pytest.mark.parametrize("path", ["environment-detail", "governance-detail", "esg-analytics"])
def test_other_dashboards_200(s, path):
    r = s.get(f"{BASE_URL}/api/dashboard/{path}", params={"start_date": "2026-04-01", "end_date": "2027-03-31"})
    assert r.status_code == 200, f"{path}: {r.status_code} {r.text[:300]}"


def test_esg_analytics_workforce(s):
    r = s.get(f"{BASE_URL}/api/dashboard/esg-analytics", params={"start_date": "2026-04-01", "end_date": "2027-03-31"})
    assert r.status_code == 200
    body = r.json()
    import json
    txt = json.dumps(body)
    print("analytics keys", list(body.keys())[:20])
    wf = body.get("workforce") or body.get("workforce_rows") or body.get("social", {})
    print("analytics workforce", json.dumps(wf)[:1500])


# --- BRSR KPI calculator parity
_LOOP = asyncio.new_event_loop()


@pytest.mark.parametrize("code,expected", [
    ("SOC_EMPLOYEE_TURNOVER_RATE_TOTAL", 57.61),
    ("SOC_EMPLOYEE_PARENTAL_LEAVE_RETENTION_RATE_TOTAL", 66.67),
])
@pytest.mark.parametrize("rule", ["formula", "average_of_entry_formula", "ratio_of_period_totals"])
def test_proposal_calculator(code, expected, rule):
    # motor client binds to the first loop it is used on; reuse one loop for all calls
    from modules.brsr_report.proposal_calculator import calculate_kpi_contribution
    kpi = _db.esg_kpi_definitions.find_one({"metric_code": code}, {"_id": 0})
    assert kpi
    value, recs = _LOOP.run_until_complete(calculate_kpi_contribution(kpi, ORG, "FY2026-2027", rule))
    print(code, rule, value, len(recs))
    assert value is not None and round(value, 2) == expected
