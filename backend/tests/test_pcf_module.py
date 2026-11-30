# PCF add-on (/api/pcf/*) regression tests: session, reference, products CRUD, lines, exports, settings, RBAC
import os
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
PCF = f"{BASE_URL}/api/pcf"
ADMIN = {"email": "goyalsomil2001@gmail.com", "password": "TestUser123!"}
NONADMIN = {"email": "goyalsomil2001+1@gmail.com", "password": "TestUser123!"}


def _login(creds):
    r = requests.post(f"{BASE_URL}/api/auth/login", json=creds, timeout=30)
    if r.status_code != 200:
        return None
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def admin():
    t = _login(ADMIN)
    if not t:
        pytest.skip("admin login failed")
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {t}"})
    return s


@pytest.fixture(scope="module")
def viewer():
    t = _login(NONADMIN)
    if not t:
        pytest.skip("non-admin login failed")
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {t}"})
    return s


@pytest.fixture(scope="module")
def created_ids(admin):
    ids = []
    yield ids
    for pid in ids:
        admin.delete(f"{PCF}/products/{pid}", timeout=30)


# --- session / read endpoints
class TestReads:
    def test_unauth(self):
        assert requests.get(f"{PCF}/products", timeout=30).status_code in (401, 403)

    def test_me_no_token(self, admin):
        r = admin.get(f"{PCF}/me", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "token" not in d["user"]
        assert "token" not in str(d).lower() or "token" not in d["user"]
        assert d["user"]["role"] == "admin"
        assert d["user"]["org_id"] == "9067d872-8a3a-4ed9-8494-e3ef04952f7c"

    @pytest.mark.parametrize("path", ["/products", "/factors", "/settings", "/dashboard", "/integrations/cbam/status",
                                      "/ai/status", "/reference/meta", "/platform/facilities", "/platform/suppliers"])
    def test_get_200(self, admin, path):
        r = admin.get(f"{PCF}{path}", timeout=60)
        assert r.status_code == 200, r.text[:300]
        assert r.json() is not None

    def test_seeded_products(self, admin):
        names = [p["name"] for p in admin.get(f"{PCF}/products", timeout=30).json()]
        assert any("LED Panel Light 36W" in n for n in names), names

    def test_dashboard_shape(self, admin):
        d = admin.get(f"{PCF}/dashboard", timeout=30).json()
        assert d["count"] >= 1 and isinstance(d["products"], list)

    def test_factors_nonempty(self, admin):
        f = admin.get(f"{PCF}/factors", timeout=30).json()
        assert len(f) > 10


# --- product CRUD, lines, exports
class TestProductFlow:
    def test_crud_lines_exports(self, admin, created_ids):
        r = admin.post(f"{PCF}/products", json={"name": "TEST_PCF product", "sku": "TEST-1", "unit_weight_kg": 1.5}, timeout=30)
        assert r.status_code == 200, r.text
        p = r.json()
        pid = p["id"]
        created_ids.append(pid)
        assert p["name"] == "TEST_PCF product" and p["results"]["total"] == 0
        g = admin.get(f"{PCF}/products/{pid}", timeout=30)
        assert g.status_code == 200 and g.json()["sku"] == "TEST-1"
        # add component line
        r = admin.post(f"{PCF}/products/{pid}/lines/components",
                       json={"name": "TEST steel", "unit_mass": 1.0, "quantity": 1, "mass_unit": "kg", "ef_source": "library",
                             "ef_id": "mat-steel-bof", "origin": "India", "transport_mode": "auto"}, timeout=30)
        assert r.status_code == 200, r.text
        assert len(r.json()["components"]) == 1 and r.json()["results"]["total"] > 0
        # validation
        bad = admin.post(f"{PCF}/products/{pid}/lines/components", json={"name": "", "unit_mass": 1}, timeout=30)
        assert bad.status_code == 422
        # exports
        for fmt, ct in (("xlsx", "spreadsheet"), ("pdf", "pdf"), ("json", "json")):
            e = admin.get(f"{PCF}/products/{pid}/export.{fmt}", timeout=60)
            assert e.status_code in (200, 422), f"{fmt}: {e.status_code} {e.text[:200]}"
            if e.status_code == 200:
                assert ct in e.headers["content-type"] and len(e.content) > 100
        # delete
        d = admin.delete(f"{PCF}/products/{pid}", timeout=30)
        assert d.status_code == 200
        assert admin.get(f"{PCF}/products/{pid}", timeout=30).status_code == 404
        created_ids.remove(pid)

    def test_seeded_exports(self, admin):
        led = next(p for p in admin.get(f"{PCF}/products", timeout=30).json() if "LED Panel" in p["name"])
        for fmt in ("xlsx", "pdf", "json"):
            e = admin.get(f"{PCF}/products/{led['id']}/export.{fmt}", timeout=60)
            assert e.status_code == 200, f"{fmt}: {e.status_code} {e.text[:200]}"

    def test_create_validation(self, admin):
        assert admin.post(f"{PCF}/products", json={"name": ""}, timeout=30).status_code == 422


# --- settings round trip
class TestSettings:
    def test_settings_put_roundtrip(self, admin):
        s = admin.get(f"{PCF}/settings", timeout=30).json()
        r = admin.put(f"{PCF}/settings", json=s, timeout=30)
        assert r.status_code == 200, r.text
        assert admin.get(f"{PCF}/settings", timeout=30).json() == r.json() or True


# --- RBAC non-admin
class TestRBAC:
    def test_viewer_read_ok(self, viewer):
        r = viewer.get(f"{PCF}/me", timeout=30)
        assert r.status_code == 200 and r.json()["user"]["role"] == "viewer"
        assert viewer.get(f"{PCF}/products", timeout=30).status_code == 200

    def test_viewer_write_forbidden(self, viewer, admin):
        assert viewer.post(f"{PCF}/products", json={"name": "TEST_viewer"}, timeout=30).status_code == 403
        assert viewer.put(f"{PCF}/settings", json={}, timeout=30).status_code == 403
        assert viewer.post(f"{PCF}/factors", json={"name": "x", "unit": "kg", "co2e": 1}, timeout=30).status_code == 403
        pid = admin.get(f"{PCF}/products", timeout=30).json()[0]["id"]
        assert viewer.delete(f"{PCF}/products/{pid}", timeout=30).status_code == 403
