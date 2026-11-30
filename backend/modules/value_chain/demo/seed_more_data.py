# ruff: noqa
"""Second demo data pass: more suppliers, more parts on every product, and more suppliers per part (a denser flow chart).

    .venv\\Scripts\\python scripts\\seed_more_data.py      (API must run; run seed_demo_data.py first)

Goes through the normal API. Stops if the first new supplier exists already.
"""
import random
import sys

import httpx

BASE = "http://localhost:8050/api"
PW = "supplier-pass-1"
random.seed(11)
c = httpx.Client(base_url=BASE, timeout=60)


def call(method, path, token=None, **kw):
    r = c.request(method, path, headers={"Authorization": f"Bearer {token}"} if token else {}, **kw)
    if r.status_code >= 400:
        sys.exit(f"{method} {path} -> {r.status_code}: {r.text[:300]}")
    return r.json()


ADM = call("POST", "/customer/login", json={"email": "admin@example.com", "password": "demo-password-1"})["token"]
countries = set(call("GET", "/customer/factors/countries", ADM))

NEW_SUPPLIERS = [
    ("Ruhr Forge GmbH", "Germany", "karl@ruhr-forge.com"),
    ("Lombardia Components", "Italy", "giulia@lombardia-components.com"),
    ("Gyor Auto Parts", "Hungary", "bence@gyor-autoparts.com"),
    ("Monterrey Castings", "Mexico", "diego@monterrey-castings.com"),
    ("Osaka Precision", "Japan", "haru@osaka-precision.com"),
    ("Lyon Composites", "France", "claire@lyon-composites.com"),
    ("Cluj Electronics", "Romania", "andrei@cluj-electronics.com"),
]
sup = {s["name"]: s for s in call("GET", "/customer/suppliers", ADM)}
if NEW_SUPPLIERS[0][0] in sup:
    sys.exit("The second pass is already there.")
if "Rheinstahl Castings" not in sup:
    sys.exit("Run seed_demo_data.py first.")
tok = {}
for n, cty, em in NEW_SUPPLIERS:
    sup[n] = call("POST", "/customer/suppliers", ADM, json={"name": n, "country": cty})
    call("POST", f"/customer/suppliers/{sup[n]['id']}/users", ADM, json={"email": em, "name": em.split("@")[0].title()})
box = call("GET", "/customer/outbox", ADM)
for n, _, em in NEW_SUPPLIERS:
    link = next(m["link"] for m in box if m["to"] == em)
    call("POST", "/supplier/accept-invite", json={"token": link.rsplit("/", 1)[1], "password": PW})
    tok[n] = call("POST", "/supplier/login", json={"email": em, "password": PW})["token"]
# existing suppliers: log in as well (their users exist from the first pass)
OLD_USERS = {"Rheinstahl Castings": "lena@rheinstahl-castings.com", "Silesia Plastics": "piotr@silesia-plastics.com",
             "Shenzhen Electro Components": "wei@shenzhen-electro.com", "Pune Fasteners": "ravi@pune-fasteners.com",
             "Iberia Rubber": "marta@iberia-rubber.com", "Anadolu Aluminium": "emre@anadolu-aluminium.com",
             "Bohemia Glass": "jana@bohemia-glass.com", "Nordic Packaging": "olof@nordic-packaging.com"}
for n, em in OLD_USERS.items():
    tok[n] = call("POST", "/supplier/login", json={"email": em, "password": PW})["token"]

# item: (part no, unit mass kg, [(material, kg, scrap %)], kWh, gas kg, km)
SPEC = {
    "Chassis frame": ("CH-100", 62.0, [("steel_primary", 58.0, 6), ("paint", 0.8, 0)], 38.0, 1.4, 420),
    "Battery housing": ("BH-210", 18.0, [("aluminium_primary", 16.5, 8)], 52.0, 0.9, 900),
    "Wiring harness": ("WH-330", 4.2, [("copper", 2.1, 3), ("pvc", 1.6, 2)], 6.5, 0.0, 7800),
    "Dashboard panel": ("DB-440", 3.4, [("abs", 3.0, 4)], 4.8, 0.0, 600),
    "Door seal set": ("DS-450", 2.6, [("rubber_synthetic", 2.4, 5)], 3.2, 0.2, 1500),
    "Wheel bolt": ("WB-070", 0.12, [("steel_primary", 0.11, 4)], 0.25, 0.01, 2200),
    "Brake disc": ("BD-610", 9.0, [("cast_iron", 8.6, 5)], 16.0, 0.9, 500),
    "Brake caliper set": ("BC-620", 6.4, [("aluminium_primary", 5.8, 7), ("steel_primary", 0.5, 3)], 14.0, 0.5, 650),
    "Headlamp unit": ("HL-700", 1.7, [("pc", 0.9, 3), ("abs", 0.5, 3), ("glass_flat", 0.3, 2)], 3.4, 0.0, 6200),
    "Side mirror": ("SM-710", 1.1, [("abs", 0.6, 3), ("glass_flat", 0.5, 2)], 1.8, 0.0, 700),
    "Cable duct": ("CD-720", 1.1, [("pvc", 1.05, 2)], 1.4, 0.0, 600),
    "Bumper": ("BP-730", 6.8, [("pp", 6.5, 3), ("paint", 0.3, 0)], 6.2, 0.3, 450),
    "Air-con compressor": ("AC-740", 5.4, [("aluminium_primary", 3.1, 6), ("copper", 0.9, 3), ("steel_primary", 1.4, 4)], 11.0, 0.4, 3000),
    "Interior floor mat": ("FM-750", 2.2, [("rubber_synthetic", 2.1, 4)], 2.0, 0.1, 1300),
    "Shipping crate": ("SC-760", 14.0, [("wood", 13.5, 5)], 1.2, 0.0, 300),
    "Battery pack": ("EB-200", 2.4, [("copper", 0.4, 3), ("aluminium_primary", 0.8, 6), ("pe_hd", 0.3, 2)], 9.0, 0.0, 8000),
    "Brake set": ("EB-210", 0.6, [("steel_primary", 0.5, 4), ("zinc", 0.1, 2)], 1.1, 0.05, 2300),
    "Saddle": ("EB-220", 0.4, [("pu_foam", 0.2, 3), ("pvc", 0.15, 2)], 0.8, 0.0, 1400),
    "Chain": ("EB-230", 0.35, [("steel_primary", 0.34, 3)], 0.7, 0.03, 2300),
    "Wheel rim pair": ("EB-240", 1.3, [("aluminium_recycled", 1.2, 6)], 2.4, 0.0, 800),
    "Display unit": ("EB-250", 0.3, [("pc", 0.1, 3), ("abs", 0.12, 3), ("glass_flat", 0.05, 2)], 0.9, 0.0, 8100),
    "Light set": ("EB-260", 0.12, [("pc", 0.08, 3), ("copper", 0.03, 3)], 0.5, 0.0, 7800),
    "Engine block": ("EN-800", 39.0, [("cast_iron", 38.0, 6)], 70.0, 4.0, 380),
    "Exhaust system": ("EX-810", 12.0, [("stainless_steel", 11.0, 5)], 22.0, 1.2, 520),
    "Fuel tank": ("FT-820", 7.2, [("pe_hd", 7.0, 3)], 8.0, 0.0, 480),
    "Radiator": ("RD-830", 5.9, [("aluminium_primary", 4.5, 6), ("copper", 1.2, 3)], 13.0, 0.5, 900),
    "Alternator": ("AL-840", 5.5, [("copper", 2.2, 3), ("steel_primary", 3.1, 4)], 9.0, 0.3, 7900),
    "Door panel": ("DP-850", 3.1, [("abs", 1.7, 3), ("pp", 1.3, 3)], 3.0, 0.0, 600),
    "Tyre set": ("TS-860", 12.0, [("rubber_natural", 6.0, 4), ("rubber_synthetic", 5.0, 4), ("steel_primary", 0.6, 3)], 21.0, 1.0, 1600),
}
# product -> [(item, qty per product)] to ADD
ADD = {
    "Electric van V1": [("Brake disc", 4), ("Brake caliper set", 2), ("Headlamp unit", 2), ("Side mirror", 2), ("Cable duct", 6), ("Bumper", 2), ("Air-con compressor", 1), ("Interior floor mat", 1), ("Shipping crate", 1)],
    "City e-bike C2": [("Battery pack", 1), ("Brake set", 1), ("Saddle", 1), ("Chain", 1), ("Wheel rim pair", 1), ("Display unit", 1), ("Light set", 1)],
    "Car model X": [("Engine block", 1), ("Exhaust system", 1), ("Fuel tank", 1), ("Radiator", 1), ("Alternator", 1), ("Door panel", 4), ("Tyre set", 1), ("Brake disc", 4), ("Headlamp unit", 2)],
    "Compact SUV Y": [("Engine block", 1), ("Exhaust system", 1), ("Radiator", 1), ("Tyre set", 1), ("Bumper", 2), ("Brake disc", 4)],
    "Truck Model Z": [("Chassis frame", 1), ("Brake disc", 6), ("Tyre set", 2), ("Air-con compressor", 1), ("Fuel tank", 1), ("Exhaust system", 1), ("Headlamp unit", 2)],
}
# item -> (mode, [(supplier, share % or yearly qty)]). Also widens items that exist already.
SPLIT = {
    "Chassis frame": ("quantity", [("Rheinstahl Castings", 30000), ("Pune Fasteners", 12000), ("Ruhr Forge GmbH", 18000), ("Monterrey Castings", 8000)]),
    "Battery housing": ("share", [("Anadolu Aluminium", 45), ("Rheinstahl Castings", 30), ("Lyon Composites", 25)]),
    "Wiring harness": ("share", [("Shenzhen Electro Components", 60), ("Cluj Electronics", 30), ("Gyor Auto Parts", 10)]),
    "Dashboard panel": ("share", [("Silesia Plastics", 55), ("Cluj Electronics", 25), ("Lombardia Components", 20)]),
    "Door seal set": ("share", [("Iberia Rubber", 65), ("Lyon Composites", 35)]),
    "Wheel bolt": ("share", [("Pune Fasteners", 55), ("Gyor Auto Parts", 30), ("Monterrey Castings", 15)]),
    "Brake disc": ("share", [("Rheinstahl Castings", 40), ("Ruhr Forge GmbH", 30), ("Pune Fasteners", 20), ("Monterrey Castings", 10)]),
    "Brake caliper set": ("share", [("Osaka Precision", 50), ("Anadolu Aluminium", 30), ("Lombardia Components", 20)]),
    "Headlamp unit": ("share", [("Silesia Plastics", 30), ("Shenzhen Electro Components", 40), ("Osaka Precision", 20), ("Bohemia Glass", 10)]),
    "Side mirror": ("share", [("Bohemia Glass", 40), ("Silesia Plastics", 35), ("Gyor Auto Parts", 25)]),
    "Cable duct": ("share", [("Silesia Plastics", 70), ("Iberia Rubber", 30)]),
    "Bumper": ("share", [("Silesia Plastics", 50), ("Lombardia Components", 30), ("Lyon Composites", 20)]),
    "Air-con compressor": ("share", [("Anadolu Aluminium", 40), ("Shenzhen Electro Components", 30), ("Osaka Precision", 30)]),
    "Interior floor mat": ("share", [("Iberia Rubber", 100)]),
    "Shipping crate": ("share", [("Nordic Packaging", 100)]),
    "Battery pack": ("share", [("Shenzhen Electro Components", 55), ("Cluj Electronics", 25), ("Osaka Precision", 20)]),
    "Brake set": ("share", [("Pune Fasteners", 60), ("Rheinstahl Castings", 40)]),
    "Saddle": ("share", [("Iberia Rubber", 100)]),
    "Chain": ("share", [("Pune Fasteners", 70), ("Osaka Precision", 30)]),
    "Wheel rim pair": ("share", [("Anadolu Aluminium", 60), ("Pune Fasteners", 40)]),
    "Display unit": ("share", [("Shenzhen Electro Components", 70), ("Cluj Electronics", 30)]),
    "Light set": ("share", [("Shenzhen Electro Components", 50), ("Silesia Plastics", 50)]),
    "Engine block": ("share", [("Rheinstahl Castings", 45), ("Ruhr Forge GmbH", 35), ("Monterrey Castings", 20)]),
    "Exhaust system": ("share", [("Rheinstahl Castings", 40), ("Anadolu Aluminium", 25), ("Pune Fasteners", 20), ("Gyor Auto Parts", 15)]),
    "Fuel tank": ("share", [("Silesia Plastics", 60), ("Lombardia Components", 40)]),
    "Radiator": ("share", [("Anadolu Aluminium", 50), ("Shenzhen Electro Components", 30), ("Lyon Composites", 20)]),
    "Alternator": ("share", [("Shenzhen Electro Components", 40), ("Pune Fasteners", 30), ("Osaka Precision", 30)]),
    "Door panel": ("share", [("Silesia Plastics", 45), ("Iberia Rubber", 25), ("Lyon Composites", 30)]),
    "Tyre set": ("share", [("Iberia Rubber", 70), ("Osaka Precision", 30)]),
}

prods = {p["name"]: p for p in call("GET", "/customer/products", ADM)}
items = {i["name"]: i for i in call("GET", "/customer/items", ADM)}
have = {}
for pname, p in prods.items():
    have[pname] = {l["item"]["name"] for l in call("GET", f"/customer/products/{p['id']}", ADM)["lines"]}
for pname, rows in ADD.items():
    if pname not in prods:
        continue
    for item, qty in rows:
        if item in have[pname]:
            continue
        if item in items:
            call("POST", f"/customer/products/{prods[pname]['id']}/lines", ADM, json={"item_id": items[item]["id"], "qty": qty})
        else:
            part, mass = SPEC[item][:2]
            res = call("POST", f"/customer/products/{prods[pname]['id']}/lines", ADM, json={"new_item": {"name": item, "part_number": part, "unit_mass_kg": mass}, "qty": qty})
            items[item] = next(i for i in call("GET", "/customer/items", ADM) if i["id"] == res["item_id"])
        have[pname].add(item)
for name, (mode, rows) in SPLIT.items():
    if name not in items:
        continue
    key = "yearly_qty" if mode == "quantity" else "share_pct"
    call("PUT", f"/customer/items/{items[name]['id']}/allocations", ADM, json={"mode": mode, "rows": [{"supplier_id": sup[s]["id"], key: v} for s, v in rows]})
for p in prods.values():
    call("POST", f"/customer/products/{p['id']}/assign", ADM, json={"due_date": "2026-12-20"})

# supplier work on every new task
cat = call("GET", "/supplier/catalog", next(iter(tok.values())))
gas = next((f["key"] for f in cat["fuels"] if "natural gas" in f["name"].lower()), "")
SITE_FACTOR = {n: round(random.uniform(0.85, 1.3), 2) for n in sup}
# chance that a line is measured (meter / invoice / BOM) rather than estimated; two suppliers are weak on purpose
MEASURED_P = {n: round(random.uniform(0.86, 0.99), 2) for n in sup}
MEASURED_P.update({"Lombardia Components": 0.3, "Cluj Electronics": 0.35})
SITE_COUNTRY = {n: s.get("country") if s.get("country") in countries else "Germany" for n, s in sup.items()}
SITE_COUNTRY["Anadolu Aluminium"] = "Turkey" if "Turkey" in countries else ("Türkiye" if "Türkiye" in countries else "Germany")


def body(supplier, item):
    _, mass, mats, kwh, gas_kg, km = SPEC[item]
    f = SITE_FACTOR[supplier]
    m = lambda: random.random() < MEASURED_P[supplier]
    energy = [{"id": "e1", "kind": "electricity", "qty": round(kwh * f, 3), "unit": "kWh", "basis": "per_piece", "share_pct": 100, "measured": m()}]
    if gas_kg and gas:
        energy.append({"id": "e2", "kind": "fuel", "fuel_key": gas, "qty": round(gas_kg * f, 3), "unit": "kg", "basis": "per_piece", "share_pct": 100, "measured": m()})
    return {"inputs": {
        "about": {"unit_mass_kg": mass, "site_country": SITE_COUNTRY[supplier], "sector": "Manufacturing", "site_name": f"{supplier} plant"}, "steps": [],
        "materials": [{"id": f"m{i}", "material_key": k, "name": "", "mass_kg": kg, "scrap_pct": s, "measured": m(), "step_id": ""} for i, (k, kg, s) in enumerate(mats)],
        "energy": energy, "transport": [{"id": "t1", "mode": "sea" if km > 5000 else "road", "distance_km": km, "measured": False}],
        "packaging": [{"id": "p1", "packaging_key": "cardboard_box", "mass_kg": round(max(0.02, mass * 0.03), 3)}], "waste": [], "notes": ""}}


done = 0
for a in call("GET", "/customer/assignments", ADM):
    if a["status"] != "Assigned" or a["supplier_name"] not in tok or a["item_name"] not in SPEC:
        continue
    roll = random.random()
    if roll > 0.9:
        continue                                              # stays Assigned
    t = a["id"]
    call("PUT", f"/supplier/tasks/{t}/inputs", tok[a["supplier_name"]], json=body(a["supplier_name"], a["item_name"]))
    if roll > 0.85:
        continue                                              # in progress
    call("POST", f"/supplier/tasks/{t}/submit", tok[a["supplier_name"]])
    if roll > 0.78:
        continue                                              # waits for review
    if roll > 0.74:
        call("POST", f"/customer/reviews/{t}/return", ADM, json={"comment": "Please check the transport distance and the energy figure."})
        continue
    call("POST", f"/customer/reviews/{t}/approve", ADM, json={"comment": "Checked."})
    done += 1

d = call("GET", "/customer/dashboard", ADM)
print(f"Done. {done} more approved. Scope 3.1 = {d['scope3_t']:.0f} t CO2e, coverage {d['coverage_pct']:.0f}%, {len(d['products'])} products, "
      f"{len(d['sankey']['nodes'])} nodes and {len(d['sankey']['links'])} links in the flow chart, {d['awaiting_review']} waiting for review, {len(d['gaps'])} gaps.")
print("New supplier logins (password supplier-pass-1):", ", ".join(e for _, _, e in NEW_SUPPLIERS))
