# ruff: noqa
"""Demo purchase prices per declared unit, for the sourcing simulator.

    .venv\\Scripts\\python scripts\\seed_prices.py      (API must run)

Cleaner suppliers are a bit dearer on average, with noise, so some moves cost money and some save money as well as carbon.
Shares and modes are sent back unchanged; only the price is added. Fixed random seed: the same prices every time.
"""
import random
import sys
from statistics import median

import httpx

random.seed(31)
BASE = {  # typical price per piece in EUR
    "windshield": 115, "chassis frame": 420, "exhaust system": 260, "brake disc": 38, "headlamp unit": 145, "battery housing": 310,
    "wiring harness": 180, "dashboard panel": 95, "wheel bolt": 0.9, "battery pack": 4200, "engine block": 950, "air-con compressor": 240,
    "radiator": 120, "alternator": 160, "door panel": 85, "bumper": 110, "brake caliper set": 140, "side mirror": 65, "seat set": 520,
    "mudguard": 18, "light set": 35, "alloy frame": 210, "saddle": 24, "cable duct": 6, "interior floor mat": 22, "display unit": 130,
    "window": 60, "bolt": 0.5,
}

H = {"Authorization": "Bearer cust"}

pcf = {}   # (item_id, supplier_id) -> approved kg per unit
for it in (await c.get("/customer/simulator", headers=H)).json()["items"]:
    for s in it["suppliers"]:
        if s["pcf_kg"] is not None:
            pcf[(it["item_id"], s["supplier_id"])] = s["pcf_kg"]

done = 0
for it in (await c.get("/customer/items", headers=H)).json():
    allocs = it.get("allocations") or []
    if not allocs:
        continue
    base = BASE.get(it["name"].lower(), round(random.uniform(8, 250), 0))
    known = [pcf[(it["id"], a["supplier_id"])] for a in allocs if (it["id"], a["supplier_id"]) in pcf]
    med = median(known) if known else None
    rows = []
    for a in allocs:
        k = pcf.get((it["id"], a["supplier_id"]))
        cleaner = (med - k) / med if (k is not None and med) else 0.0           # >0: below the median footprint
        f = min(1.5, max(0.7, 1 + 0.18 * cleaner + random.uniform(-0.10, 0.10)))
        price = round(base * f, 2 if base < 50 else 1)
        row = {"supplier_id": a["supplier_id"], "price": price}
        row.update({"yearly_qty": a["yearly_qty"]} if it["alloc"]["mode"] == "quantity" else {"share_pct": a["share_pct"]})
        rows.append(row)
    res = await c.put(f"/customer/items/{it['id']}/allocations", headers=H, json={"mode": it["alloc"]["mode"], "rows": rows})
    if res.status_code >= 400:
        sys.exit(f"{it['name']}: {res.status_code} {res.text[:200]}")
    done += 1
print(f"Prices set on {done} items.")
