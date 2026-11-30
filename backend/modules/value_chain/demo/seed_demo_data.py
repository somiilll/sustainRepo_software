# ruff: noqa
"""Fill a running API (port 8050) with demo data through its normal endpoints, so every number comes from the real calculation.

    .venv\\Scripts\\python scripts\\seed_demo_data.py            (API must run; starter factors must be loaded)

Safe to run once. It stops if the first demo supplier already exists.
"""
import random
import sys

import httpx

BASE = "http://localhost:8050/api"
ADMIN = {"email": "admin@example.com", "password": "demo-password-1"}
PW = "supplier-pass-1"
random.seed(7)
c = httpx.Client(base_url=BASE, timeout=60)


def call(method, path, token=None, **kw):
    r = c.request(method, path, headers={"Authorization": f"Bearer {token}"} if token else {}, **kw)
    if r.status_code >= 400:
        sys.exit(f"{method} {path} -> {r.status_code}: {r.text[:300]}")
    return r.json()


ADM = call("POST", "/customer/login", json=ADMIN)["token"]
if not call("GET", "/customer/factors/summary", ADM):
    sys.exit("No emission factors yet. Open the customer portal > Emission factors > Load starter set, then run this again.")
countries = set(call("GET", "/customer/factors/countries", ADM))

# --- suppliers: name, country, user e-mail
SUPPLIERS = [
    ("Rheinstahl Castings", "Germany", "lena@rheinstahl-castings.com"),
    ("Silesia Plastics", "Poland", "piotr@silesia-plastics.com"),
    ("Shenzhen Electro Components", "China", "wei@shenzhen-electro.com"),
    ("Pune Fasteners", "India", "ravi@pune-fasteners.com"),
    ("Iberia Rubber", "Spain", "marta@iberia-rubber.com"),
    ("Anadolu Aluminium", "Turkey", "emre@anadolu-aluminium.com"),
    ("Bohemia Glass", "Czech Republic", "jana@bohemia-glass.com"),
    ("Nordic Packaging", "Sweden", "olof@nordic-packaging.com"),
]
existing = {s["name"]: s for s in call("GET", "/customer/suppliers", ADM)}
if SUPPLIERS[0][0] in existing:
    sys.exit("Demo data is already there.")
sup, tok = {}, {}
for name, country, email in SUPPLIERS:
    sup[name] = call("POST", "/customer/suppliers", ADM, json={"name": name, "country": country})
    call("POST", f"/customer/suppliers/{sup[name]['id']}/users", ADM, json={"email": email, "name": email.split("@")[0].title()})
outbox = call("GET", "/customer/outbox", ADM)
for name, _, email in SUPPLIERS:
    link = next(m["link"] for m in outbox if m["to"] == email)
    call("POST", "/supplier/accept-invite", json={"token": link.rsplit("/", 1)[1], "password": PW})
    tok[name] = call("POST", "/supplier/login", json={"email": email, "password": PW})["token"]
for n in existing:
    sup[n] = existing[n]

# --- products and items. Each item: part number, unit mass, materials (key, kg, scrap %), kWh, gas kg, transport km
ITEMS = {
    "Chassis frame": ("CH-100", 62.0, [("steel_primary", 58.0, 6), ("paint", 0.8, 0)], 38.0, 1.4, 420),
    "Battery housing": ("BH-210", 18.0, [("aluminium_primary", 16.5, 8)], 52.0, 0.9, 900),
    "Wiring harness": ("WH-330", 4.2, [("copper", 2.1, 3), ("pvc", 1.6, 2)], 6.5, 0.0, 7800),
    "Dashboard panel": ("DB-440", 3.4, [("abs", 3.0, 4)], 4.8, 0.0, 600),
    "Door seal set": ("DS-450", 2.6, [("rubber_synthetic", 2.4, 5)], 3.2, 0.2, 1500),
    "Wheel bolt": ("WB-070", 0.12, [("steel_primary", 0.11, 4)], 0.25, 0.01, 2200),
    "Seat set": ("ST-500", 21.0, [("pu_foam", 5.0, 3), ("steel_primary", 9.0, 5), ("pa6", 4.0, 3)], 14.0, 0.5, 700),
    "Alloy frame": ("EB-100", 3.6, [("aluminium_primary", 3.3, 10)], 14.0, 0.4, 900),
    "Handlebar": ("EB-120", 0.9, [("aluminium_recycled", 0.85, 6)], 1.9, 0.0, 800),
    "Tyre pair": ("EB-130", 1.8, [("rubber_natural", 0.9, 4), ("rubber_synthetic", 0.8, 4)], 2.6, 0.1, 1500),
    "Motor controller": ("EB-140", 0.7, [("copper", 0.2, 3), ("pc", 0.3, 3), ("abs", 0.15, 3)], 2.2, 0.0, 8000),
    "Mudguard": ("EB-150", 0.35, [("pp", 0.33, 3)], 0.7, 0.0, 600),
    "Carton": ("EB-160", 0.5, [("paper_cardboard", 0.48, 2)], 0.4, 0.0, 400),
}
prods = {p["name"]: p for p in call("GET", "/customer/products", ADM)}
items = {i["name"]: i for i in call("GET", "/customer/items", ADM)}


def product(name, year, volume, code=""):
    return prods.get(name) or call("POST", "/customer/products", ADM, json={"name": name, "code": code, "reporting_year": year, "volume": volume})


def line(prod, item, qty):
    if item in items:
        call("POST", f"/customer/products/{prod['id']}/lines", ADM, json={"item_id": items[item]["id"], "qty": qty})
    else:
        part, mass = ITEMS[item][:2]
        res = call("POST", f"/customer/products/{prod['id']}/lines", ADM, json={"new_item": {"name": item, "part_number": part, "unit_mass_kg": mass}, "qty": qty})
        items[item] = next(i for i in call("GET", "/customer/items", ADM) if i["id"] == res["item_id"])


van = product("Electric van V1", 2026, 8000, "EV-V1")
for it, q in [("Chassis frame", 1), ("Battery housing", 1), ("Wiring harness", 1), ("Dashboard panel", 1), ("Door seal set", 4), ("Wheel bolt", 20), ("Seat set", 2), ("Windshield", 1)]:
    line(van, it, q)
bike = product("City e-bike C2", 2026, 20000, "EB-C2")
for it, q in [("Alloy frame", 1), ("Handlebar", 1), ("Tyre pair", 1), ("Motor controller", 1), ("Mudguard", 2), ("Carton", 1)]:
    line(bike, it, q)
old = product("Compact SUV Y", 2025, 45000, "SY-3")
for it, q in [("Windshield", 1), ("Wheel bolt", 24), ("Chassis frame", 1)]:
    line(old, it, q)
items = {i["name"]: i for i in call("GET", "/customer/items", ADM)}

# --- supply split per item (share in %, or yearly quantity)
SPLIT = {
    "Chassis frame": ("quantity", [("Rheinstahl Castings", 30000), ("Pune Fasteners", 12000)]),
    "Battery housing": ("share", [("Anadolu Aluminium", 60), ("Rheinstahl Castings", 40)]),
    "Wiring harness": ("share", [("Shenzhen Electro Components", 100)]),
    "Dashboard panel": ("share", [("Silesia Plastics", 100)]),
    "Door seal set": ("share", [("Iberia Rubber", 100)]),
    "Wheel bolt": ("share", [("Pune Fasteners", 100)]),
    "Seat set": ("share", [("Iberia Rubber", 40), ("Silesia Plastics", 60)]),
    "Alloy frame": ("share", [("Anadolu Aluminium", 100)]),
    "Handlebar": ("share", [("Anadolu Aluminium", 50), ("Pune Fasteners", 50)]),
    "Tyre pair": ("share", [("Iberia Rubber", 100)]),
    "Motor controller": ("share", [("Shenzhen Electro Components", 100)]),
    "Mudguard": ("share", [("Silesia Plastics", 100)]),
    "Carton": ("share", [("Nordic Packaging", 100)]),
}
for name, (mode, rows) in SPLIT.items():
    key = "yearly_qty" if mode == "quantity" else "share_pct"
    call("PUT", f"/customer/items/{items[name]['id']}/allocations", ADM,
         json={"mode": mode, "rows": [{"supplier_id": sup[s]["id"], key: v} for s, v in rows]})
# Windshield is split already (Pilkington, Saint-Gobain, Fuyao). Make Bohemia Glass a fourth source.
ws = items["Windshield"]
cur = call("GET", "/customer/items", ADM)
cur_ws = next(i for i in cur if i["id"] == ws["id"])
rows = [{"supplier_id": a["supplier_id"], "share_pct": a["share_pct"]} for a in cur_ws["allocations"]]
if len(rows) == 3 and abs(sum(r["share_pct"] for r in rows) - 100) < 0.01:
    rows = [{**r, "share_pct": round(r["share_pct"] * 0.9, 4)} for r in rows] + [{"supplier_id": sup["Bohemia Glass"]["id"], "share_pct": 10}]
    call("PUT", f"/customer/items/{ws['id']}/allocations", ADM, json={"mode": "share", "rows": rows})
for p in (van, bike, old):
    call("POST", f"/customer/products/{p['id']}/assign", ADM, json={"due_date": "2026-12-15"})

# --- supplier work
cat = call("GET", "/supplier/catalog", next(iter(tok.values())))
gas = next((f["key"] for f in cat["fuels"] if "natural gas" in f["name"].lower()), "")
tasks = {(a["supplier_name"], a["item_name"]): a for a in call("GET", "/customer/assignments", ADM)}
FACTOR = {"Rheinstahl Castings": 1.0, "Pune Fasteners": 1.25, "Anadolu Aluminium": 1.15, "Silesia Plastics": 1.0, "Iberia Rubber": 0.95,
          "Shenzhen Electro Components": 1.1, "Bohemia Glass": 1.0, "Nordic Packaging": 0.9}
SITE = {n: (cty if cty in countries else "Germany") for n, cty, _ in SUPPLIERS}
SITE["Anadolu Aluminium"] = "Turkey" if "Turkey" in countries else ("Türkiye" if "Türkiye" in countries else "Germany")
OUTLIER = ("Pune Fasteners", "Chassis frame")           # a deliberately high footprint


def inputs_for(supplier, item):
    _, mass, mats, kwh, gas_kg, km = ITEMS[item]
    f = FACTOR.get(supplier, 1.0) * (2.2 if (supplier, item) == OUTLIER else 1.0)
    measured = supplier != "Silesia Plastics"          # Silesia: meter data for energy only, materials estimated
    energy = [{"id": "e1", "kind": "electricity", "qty": round(kwh * f, 3), "unit": "kWh", "basis": "per_piece", "share_pct": 100, "measured": True}]
    if gas_kg and gas:
        energy.append({"id": "e2", "kind": "fuel", "fuel_key": gas, "qty": round(gas_kg * f, 3), "unit": "kg", "basis": "per_piece", "share_pct": 100, "measured": True})
    return {"inputs": {
        "about": {"unit_mass_kg": mass, "site_country": SITE[supplier], "sector": "Manufacturing", "site_name": f"{supplier} plant"},
        "steps": [], "materials": [{"id": f"m{i}", "material_key": k, "name": "", "mass_kg": round(kg * f if i == 0 and f > 1.5 else kg, 3), "scrap_pct": s, "measured": measured, "step_id": ""}
                                   for i, (k, kg, s) in enumerate(mats)],
        "energy": energy, "transport": [{"id": "t1", "mode": "sea" if km > 5000 else "road", "distance_km": km, "measured": False}],
        "packaging": [{"id": "p1", "packaging_key": "cardboard_box", "mass_kg": round(max(0.02, mass * 0.03), 3)}], "waste": [], "notes": ""}}


def work(supplier, item, plan):
    """plan: approve | submit | return | draft | none"""
    t = tasks.get((supplier, item))
    if not t or plan == "none":
        return
    body = inputs_for(supplier, item)
    if plan in ("submit", "approve", "return", "draft"):
        call("PUT", f"/supplier/tasks/{t['id']}/inputs", tok[supplier], json=body)
    if plan in ("submit", "approve", "return"):
        call("POST", f"/supplier/tasks/{t['id']}/submit", tok[supplier])
    if plan == "approve":
        call("POST", f"/customer/reviews/{t['id']}/approve", ADM, json={"comment": "Checked against the invoices."})
    if plan == "return":
        call("POST", f"/customer/reviews/{t['id']}/return", ADM, json={"comment": "The energy use looks too low. Please check the meter reading."})


PLAN = {}
for (s, i) in tasks:
    if s in tok:
        PLAN[(s, i)] = "approve"
PLAN[("Pune Fasteners", "Handlebar")] = "submit"
PLAN[("Iberia Rubber", "Tyre pair")] = "submit"
PLAN[("Anadolu Aluminium", "Battery housing")] = "submit"
PLAN[("Silesia Plastics", "Mudguard")] = "return"
PLAN[("Shenzhen Electro Components", "Motor controller")] = "draft"
PLAN[("Nordic Packaging", "Carton")] = "none"
PLAN[("Bohemia Glass", "Windshield")] = "none"
PLAN[("Iberia Rubber", "Seat set")] = "none"
for (s, i), plan in PLAN.items():
    work(s, i, plan)

# --- action plans, in different states
def cap(supplier, item, **kw):
    return call("POST", "/customer/caps", ADM, json={"supplier_id": sup[supplier]["id"], "item_id": items[item]["id"], **kw})


c1 = cap("Pune Fasteners", "Chassis frame", kind="outlier", severity="high", title="Lower the footprint of the chassis frame",
         finding="Your footprint is far above the other supplier of this item.", target_text="Reduce by 30% within a year", due_date="2027-06-30")
c2 = cap("Silesia Plastics", "Dashboard panel", kind="data_quality", severity="medium", title="Replace estimates with meter data",
         finding="Most of the footprint is based on estimates.", target_text="Measured data at least 60%", due_date="2027-03-31")
tp = tok["Silesia Plastics"]
call("PUT", f"/supplier/caps/{c2['id']}/plan", tp, json={"root_cause": "No sub-meter on the moulding line.",
     "actions": [{"action": "Install a sub-meter on line 2", "owner": "Piotr", "due_date": "2026-12-20"}, {"action": "Send 3 months of readings", "owner": "Piotr", "due_date": "2027-02-28"}]})
call("POST", f"/supplier/caps/{c2['id']}/submit-plan", tp)
c3 = cap("Anadolu Aluminium", "Alloy frame", kind="manual", severity="low", title="Share your renewable energy contract",
         finding="Please upload the contract for the green electricity you use.", target_text="Contract uploaded", due_date="2027-01-31")
ta = tok["Anadolu Aluminium"]
call("PUT", f"/supplier/caps/{c3['id']}/plan", ta, json={"root_cause": "The contract was not in the portal.", "actions": [{"action": "Upload the contract", "owner": "Emre", "due_date": "2026-12-10"}]})
call("POST", f"/supplier/caps/{c3['id']}/submit-plan", ta)
call("POST", f"/customer/caps/{c3['id']}/accept-plan", ADM, json={"comment": "Thank you."})

# --- workflow settings
call("PUT", "/customer/settings", ADM, json={"default_due_days": 30, "reminder_every_days": 7, "max_reminders": 3, "escalation_email": "purchasing-lead@example.com",
                                             "outlier_pct": 25, "min_measured_pct": 50, "auto_reminders": True})
d = call("GET", "/customer/dashboard", ADM)
print(f"Done. Scope 3.1 = {d['scope3_t']:.1f} t CO2e, coverage {d['coverage_pct']:.0f}%, {len(d['products'])} products, "
      f"{d['awaiting_review']} waiting for review, {len(d['gaps'])} gaps, {d['caps']['open']} open action plans.")
print("Supplier logins (password supplier-pass-1):", ", ".join(e for _, _, e in SUPPLIERS))
