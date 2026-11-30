# ruff: noqa
"""Demo data, step 1 of 3: the windshield suppliers, Car model X and Truck Model Z.

    .venv\\Scripts\\python scripts\\seed_base.py      (API must run; normally started by reset_demo.py)
"""
import sys

import httpx

BASE = "http://localhost:8050/api"
PW = "supplier-pass-1"
c = httpx.Client(base_url=BASE, timeout=60)


def call(method, path, token=None, **kw):
    r = c.request(method, path, headers={"Authorization": f"Bearer {token}"} if token else {}, **kw)
    if r.status_code >= 400:
        sys.exit(f"{method} {path} -> {r.status_code}: {r.text[:300]}")
    return r.json()


ADM = call("POST", "/customer/login", json={"email": "admin@example.com", "password": "demo-password-1"})["token"]
if not call("GET", "/customer/factors/summary", ADM):
    call("POST", "/customer/factors/load-starter", ADM)
if call("GET", "/customer/products", ADM):
    sys.exit("There are products already. Use reset_demo.py to start from an empty demo.")
countries = set(call("GET", "/customer/factors/countries", ADM))

# name, country, user e-mail, share of the windshield %, footprint multiplier
GLASS = [("Pilkington Glass", "United Kingdom", "tom@pilkington-glass.com", 50, 1.0),
         ("Saint-Gobain Sekurit", "France", "lea@sekurit-glass.com", 30, 0.92),
         ("Fuyao Glass", "China", "li@fuyao-glass.com", 20, 1.18)]
sup, tok = {}, {}
for name, cty, email, _, _ in GLASS:
    sup[name] = call("POST", "/customer/suppliers", ADM, json={"name": name, "country": cty})
    call("POST", f"/customer/suppliers/{sup[name]['id']}/users", ADM, json={"email": email, "name": email.split("@")[0].title()})
box = call("GET", "/customer/outbox", ADM)
for name, _, email, _, _ in GLASS:
    link = next(m["link"] for m in box if m["to"] == email)
    call("POST", "/supplier/accept-invite", json={"token": link.rsplit("/", 1)[1], "password": PW})
    tok[name] = call("POST", "/supplier/login", json={"email": email, "password": PW})["token"]

car = call("POST", "/customer/products", ADM, json={"name": "Car model X", "code": "CX-1", "reporting_year": 2026, "volume": 50000})
call("POST", "/customer/products", ADM, json={"name": "Truck Model Z", "code": "TSL-MX-07", "reporting_year": 2026, "volume": 12000})
ws = call("POST", f"/customer/products/{car['id']}/lines", ADM,
          json={"new_item": {"name": "Windshield", "part_number": "WS-100", "unit_mass_kg": 14.5}, "qty": 1})["item_id"]
call("PUT", f"/customer/items/{ws}/allocations", ADM,
     json={"mode": "share", "rows": [{"supplier_id": sup[n]["id"], "share_pct": s} for n, _, _, s, _ in GLASS]})
call("POST", f"/customer/products/{car['id']}/assign", ADM, json={"due_date": "2026-12-15"})

for a in call("GET", "/customer/assignments", ADM):
    n = a["supplier_name"]
    _, cty, _, _, f = next(g for g in GLASS if g[0] == n)
    far = n == "Fuyao Glass"
    body = {"inputs": {
        "about": {"unit_mass_kg": 14.5, "site_country": cty if cty in countries else "Germany", "sector": "Manufacturing", "site_name": f"{n} float line"},
        "steps": [],
        "materials": [{"id": "m0", "material_key": "glass_flat", "name": "", "mass_kg": 13.8, "scrap_pct": 6, "measured": True, "step_id": ""},
                      {"id": "m1", "material_key": "pvc", "name": "PVB interlayer", "mass_kg": 0.7, "scrap_pct": 3, "measured": not far, "step_id": ""}],
        "energy": [{"id": "e1", "kind": "electricity", "qty": round(28 * f, 2), "unit": "kWh", "basis": "per_piece", "share_pct": 100, "measured": True}],
        "transport": [{"id": "t1", "mode": "sea" if far else "road", "distance_km": 9500 if far else 900, "measured": False}],
        "packaging": [{"id": "p1", "packaging_key": "cardboard_box", "mass_kg": 0.6}], "waste": [], "notes": ""}}
    call("PUT", f"/supplier/tasks/{a['id']}/inputs", tok[n], json=body)
    if far:
        continue                                        # stays in progress
    call("POST", f"/supplier/tasks/{a['id']}/submit", tok[n])
    call("POST", f"/customer/reviews/{a['id']}/approve", ADM, json={"comment": "Matches the float-glass benchmark."})
print("Base done: Car model X with a windshield from 3 suppliers, Truck Model Z created.", flush=True)
