"""From approved supplier footprints to product emissions and Scope 3.1. Pure functions, no database.

  item per unit    = sum over suppliers with an APPROVED footprint of  share x footprint(supplier)      [kg CO2e / declared unit]
                     A supplier without an approved footprint is LEFT OUT. The missing share is the gap.
  coverage (item)  = sum of the shares of suppliers with an approved footprint
  product per unit = sum over lines of  quantity x item per unit
  product total    = product per unit x yearly volume                                                  [kg -> t CO2e]
  Scope 3.1        = sum of product totals of the reporting year
  Coverage of a product / of Scope 3.1 = mean of the item coverage over the product lines (every line counts the same).
  `extrapolated` figures divide a covered amount by its coverage. They are information only and are never counted.
"""
from collections import defaultdict
from statistics import median

STATUSES = ["Assigned", "In progress", "Submitted", "Returned", "Approved"]
OUTLIER_PCT = 25.0


def compute_rollup(products: list[dict], lines: list[dict], items: list[dict], allocs: list[dict], assigns: list[dict],
                   pcfs: dict[str, dict], suppliers: list[dict], year: int | None = None, today: str = "") -> dict:
    """pcfs: assignment_id -> {"total": kg per declared unit, "stages": {...}, "measured_share": x} for APPROVED assignments only."""
    items_by = {i["id"]: i for i in items}
    sup_by = {s["id"]: s for s in suppliers}
    asg_by = {(a["item_id"], a["supplier_id"]): a for a in assigns}
    allocs_by: dict[str, list[dict]] = defaultdict(list)
    for a in allocs:
        allocs_by[a["item_id"]].append(a)
    lines_by: dict[str, list[dict]] = defaultdict(list)
    for l in lines:
        lines_by[l["product_id"]].append(l)

    by_supplier: dict[str, float] = defaultdict(float)
    by_stage: dict[str, float] = defaultdict(float)
    by_country: dict[str, float] = defaultdict(float)
    by_item: dict[str, dict] = {}
    sankey_links: dict[tuple, float] = defaultdict(float)
    gaps: list[dict] = []
    out_products: list[dict] = []
    total_kg = extrapolated_kg = qty_all = qty_cov = 0.0

    for p in products:
        if year and int(p.get("reporting_year") or 0) != year:
            continue
        vol = float(p.get("volume") or 0)
        per_unit = p_extra = pq = pq_cov = 0.0
        out_lines = []
        for l in lines_by.get(p["id"], []):
            it = items_by.get(l["item_id"])
            if not it:
                continue
            qty = float(l["qty"])
            covered, item_kg, sups = 0.0, 0.0, []
            stage_kg: dict[str, float] = defaultdict(float)
            for a in allocs_by.get(it["id"], []):
                share = float(a.get("share_pct") or 0) / 100.0
                s = sup_by.get(a["supplier_id"], {})
                asg = asg_by.get((it["id"], a["supplier_id"]))
                pcf = pcfs.get(asg["id"]) if asg else None
                row = {"supplier_id": a["supplier_id"], "name": s.get("name", "?"), "country": s.get("country", ""), "share_pct": share * 100, "price": a.get("price"),
                       "status": asg["status"] if asg else "Not assigned", "pcf_kg": pcf["total"] if pcf else None, "contrib_kg": 0.0}
                if pcf:
                    c = share * pcf["total"]
                    row["contrib_kg"] = c
                    covered += share
                    item_kg += c
                    for k, v in pcf["stages"].items():
                        stage_kg[k] += share * v
                    sk = qty * c * vol
                    by_supplier[a["supplier_id"]] += sk
                    by_country[s.get("country") or "Unknown"] += sk
                    sankey_links[(f"p:{p['id']}", f"i:{it['id']}")] += sk
                    sankey_links[(f"i:{it['id']}", f"s:{a['supplier_id']}")] += sk
                elif share > 0:
                    gaps.append({"product_id": p["id"], "product": p["name"], "item_id": it["id"], "item": it["name"], "supplier_id": a["supplier_id"],
                                 "supplier": s.get("name", "?"), "share_pct": share * 100, "status": row["status"],
                                 "reason": {"Not assigned": "Task not created yet", "Submitted": "Waiting for your review", "Returned": "Returned to the supplier",
                                            "Assigned": "Supplier has not started", "In progress": "Supplier is working on it"}.get(row["status"], row["status"])})
                sups.append(row)
            if not allocs_by.get(it["id"]):
                gaps.append({"product_id": p["id"], "product": p["name"], "item_id": it["id"], "item": it["name"], "supplier_id": "", "supplier": "No supplier set",
                             "share_pct": 100.0, "status": "Not assigned", "reason": "No supplier set for this item"})
            line_kg = qty * item_kg
            per_unit += line_kg
            p_extra += (line_kg / covered) if covered > 0 else 0.0
            pq += 1.0
            pq_cov += min(covered, 1.0)
            for k, v in stage_kg.items():
                by_stage[k] += qty * v * vol
            d = by_item.setdefault(it["id"], {"item_id": it["id"], "name": it["name"], "part_number": it.get("part_number", ""), "kg": 0.0})
            d["kg"] += line_kg * vol
            out_lines.append({"line_id": l["id"], "item_id": it["id"], "item": it["name"], "part_number": it.get("part_number", ""), "qty": qty,
                              "declared_unit": it.get("declared_unit", "piece"), "item_kg_per_unit": item_kg, "line_kg_per_unit": line_kg,
                              "coverage_pct": min(covered, 1.0) * 100, "suppliers": sups})
        tot = per_unit * vol
        total_kg += tot
        extrapolated_kg += p_extra * vol
        qty_all += pq
        qty_cov += pq_cov
        out_products.append({"id": p["id"], "name": p["name"], "reporting_year": p.get("reporting_year"), "volume": vol, "unit": p.get("unit", "pcs"),
                             "per_unit_kg": per_unit, "total_t": tot / 1000, "coverage_pct": (pq_cov / pq * 100) if pq else 0.0,
                             "extrapolated_t": p_extra * vol / 1000, "lines": out_lines})

    # task funnel and overdue count (all tasks of the customer)
    funnel = {s: 0 for s in STATUSES}
    overdue = 0
    for a in assigns:
        funnel[a["status"]] = funnel.get(a["status"], 0) + 1
        if a["status"] != "Approved" and a["status"] != "Submitted" and today and (a.get("due_date") or "9999") < today:
            overdue += 1

    return {
        "year": year, "scope3_t": total_kg / 1000, "extrapolated_t": extrapolated_kg / 1000,
        "coverage_pct": (qty_cov / qty_all * 100) if qty_all else 0.0,
        "products": sorted(out_products, key=lambda x: -x["total_t"]),
        "by_supplier": sorted([{"supplier_id": k, "name": sup_by.get(k, {}).get("name", "?"), "country": sup_by.get(k, {}).get("country", ""), "t": v / 1000,
                                "share": (v / total_kg) if total_kg else 0.0} for k, v in by_supplier.items()], key=lambda x: -x["t"]),
        "by_stage": [{"stage": k, "t": v / 1000, "share": (v / total_kg) if total_kg else 0.0} for k, v in sorted(by_stage.items(), key=lambda kv: -kv[1])],
        "by_country": sorted([{"country": k, "t": v / 1000} for k, v in by_country.items()], key=lambda x: -x["t"]),
        "by_item": sorted([{**d, "t": d.pop("kg") / 1000} for d in by_item.values()], key=lambda x: -x["t"]),
        "funnel": funnel, "overdue": overdue, "gaps": gaps,
        "sankey": _sankey(sankey_links, products, items_by, sup_by),
    }


def _sankey(links: dict, products: list[dict], items_by: dict, sup_by: dict) -> dict:
    names = {f"p:{p['id']}": p["name"] for p in products}
    names.update({f"i:{k}": v["name"] for k, v in items_by.items()})
    names.update({f"s:{k}": v["name"] for k, v in sup_by.items()})
    used = [(a, b, v) for (a, b), v in links.items() if v > 0]
    keys: list[str] = []
    for a, b, _ in used:
        for k in (a, b):
            if k not in keys:
                keys.append(k)
    return {"nodes": [{"name": names.get(k, k), "kind": k[0]} for k in keys],
            "links": [{"source": keys.index(a), "target": keys.index(b), "value": v / 1000} for a, b, v in used]}


def compare_suppliers(item_id: str, allocs: list[dict], assigns: list[dict], pcfs: dict[str, dict], sup_by: dict[str, dict],
                      threshold: float = OUTLIER_PCT) -> dict:
    """Same item, several suppliers: footprints side by side, median, and who is far above it."""
    rows = []
    for a in allocs:
        if a["item_id"] != item_id:
            continue
        asg = next((x for x in assigns if x["item_id"] == item_id and x["supplier_id"] == a["supplier_id"]), None)
        pcf = pcfs.get(asg["id"]) if asg else None
        rows.append({"supplier_id": a["supplier_id"], "name": sup_by.get(a["supplier_id"], {}).get("name", "?"), "share_pct": a.get("share_pct") or 0,
                     "status": asg["status"] if asg else "Not assigned", "pcf_kg": pcf["total"] if pcf else None,
                     "measured_share": pcf.get("measured_share") if pcf else None})
    vals = [r["pcf_kg"] for r in rows if r["pcf_kg"] is not None]
    med = median(vals) if len(vals) >= 2 else None
    for r in rows:
        r["vs_median_pct"] = ((r["pcf_kg"] / med - 1) * 100) if (med and r["pcf_kg"] is not None) else None
        r["outlier"] = bool(r["vs_median_pct"] is not None and r["vs_median_pct"] > threshold)
    return {"item_id": item_id, "median": med, "suppliers": rows}


def sourcing_options(rollup: dict) -> list[dict]:
    """Per item: who supplies it, at what footprint, and how much Scope 3.1 would drop if the share that sits with suppliers
    that have an APPROVED footprint went to the lowest of them. Suppliers without an approved footprint stay fixed (gap).

    units = sum over product lines of (quantity per product x yearly volume). The item's part of Scope 3.1 is
    item_kg x units, so the items add up to the roll-up total."""
    items: dict[str, dict] = {}
    for p in rollup["products"]:
        for l in p["lines"]:
            d = items.setdefault(l["item_id"], {
                "item_id": l["item_id"], "name": l["item"], "part_number": l["part_number"], "declared_unit": l["declared_unit"],
                "item_kg": l["item_kg_per_unit"], "units": 0.0,
                "suppliers": [{k: s.get(k) for k in ("supplier_id", "name", "country", "share_pct", "status", "pcf_kg", "price")} for s in l["suppliers"]]})
            d["units"] += l["qty"] * p["volume"]
    out = []
    for d in items.values():
        ok = [s for s in d["suppliers"] if s["pcf_kg"] is not None]
        movable = sum(s["share_pct"] for s in ok) / 100.0
        best = min((s["pcf_kg"] for s in ok), default=None)
        best_kg = movable * best if best is not None else d["item_kg"]
        d["current_t"] = d["item_kg"] * d["units"] / 1000
        d["potential_t"] = max(0.0, (d["item_kg"] - best_kg) * d["units"] / 1000)
        d["simulatable"] = len(ok) >= 2
        # money: only when every supplier that holds a share has a price; otherwise the cost is unknown
        d["priced"] = all(s["price"] is not None for s in d["suppliers"] if s["share_pct"] > 0)
        d["cost_per_unit"] = sum(s["share_pct"] / 100.0 * s["price"] for s in d["suppliers"] if s["price"] is not None) if d["priced"] else None
        d["current_cost"] = d["cost_per_unit"] * d["units"] if d["priced"] else None
        low = min(ok, key=lambda s: s["pcf_kg"]) if ok else None
        if d["priced"] and low is not None and low["price"] is not None:
            moved = sum(s["share_pct"] / 100.0 * ((low["price"]) - s["price"]) for s in ok)
            d["potential_cost"] = moved * d["units"]                          # extra cost per year of "all to lowest"
            d["cost_per_t"] = d["potential_cost"] / d["potential_t"] if d["potential_t"] > 1e-9 else None
        else:
            d["potential_cost"] = d["cost_per_t"] = None
        out.append(d)
    return sorted(out, key=lambda x: (-x["potential_t"], x["name"]))


def abatement_options(options: list[dict]) -> list[dict]:
    """The cost curve: one option per (item, supplier with a higher footprint than the item's lowest approved supplier).
    Moving that supplier's whole share to the lowest one saves   share x units x (pcf - pcf_low) / 1000  t   and costs
    share x units x (price_low - price)  a year. Options of one item move different shares, so they add up.
    Only suppliers with an approved footprint and a price take part. Sorted by cost per tonne, cheapest first."""
    out = []
    for it in options:
        ok = [s for s in it["suppliers"] if s["pcf_kg"] is not None]
        if len(ok) < 2:
            continue
        low = min(ok, key=lambda s: s["pcf_kg"])
        if low.get("price") is None:
            continue
        for s in ok:
            if s is low or s["share_pct"] <= 0 or s["pcf_kg"] <= low["pcf_kg"] or s.get("price") is None:
                continue
            units = s["share_pct"] / 100.0 * it["units"]
            t = units * (s["pcf_kg"] - low["pcf_kg"]) / 1000
            cost = units * (low["price"] - s["price"])
            out.append({"item_id": it["item_id"], "item": it["name"], "part_number": it["part_number"], "declared_unit": it["declared_unit"],
                        "from_id": s["supplier_id"], "from": s["name"], "to_id": low["supplier_id"], "to": low["name"],
                        "share_pct": s["share_pct"], "units": units, "t": t, "cost": cost, "cost_per_t": cost / t if t > 1e-12 else 0.0})
    return sorted(out, key=lambda o: (o["cost_per_t"], -o["t"]))


def simulate_cost(suppliers: list[dict], new_share_pct: dict[str, float]) -> float | None:
    """Purchase cost per unit of the item when the shares change; None when a supplier with a share has no price."""
    total = 0.0
    for s in suppliers:
        sh = new_share_pct.get(s["supplier_id"], s["share_pct"])
        if sh > 0 and s.get("price") is None:
            return None
        total += sh / 100.0 * (s.get("price") or 0.0)
    return total


def simulate_item(suppliers: list[dict], new_share_pct: dict[str, float]) -> float:
    """kg CO2e per unit of the item when the shares change. Only suppliers with an approved footprint count."""
    return sum(new_share_pct.get(s["supplier_id"], s["share_pct"]) / 100.0 * s["pcf_kg"] for s in suppliers if s["pcf_kg"] is not None)


def analysis_facts(products: list[dict], lines: list[dict], items: list[dict], allocs: list[dict], assigns: list[dict],
                   pcfs: dict[str, dict], suppliers: list[dict], year: int | None = None) -> list[dict]:
    """One row per product line x supplier share, with the same maths as compute_rollup, so the rows add up to Scope 3.1.

    t        = qty x share x approved footprint x yearly volume / 1000   (0 when the share is a gap)
    stage_t  = the same split by life-cycle stage
    units    = qty x share x yearly volume  (pieces of the item that come from this supplier for this product)"""
    items_by = {i["id"]: i for i in items}
    sup_by = {s["id"]: s for s in suppliers}
    asg_by = {(a["item_id"], a["supplier_id"]): a for a in assigns}
    allocs_by: dict[str, list[dict]] = defaultdict(list)
    for a in allocs:
        allocs_by[a["item_id"]].append(a)
    prod_by = {p["id"]: p for p in products}
    out = []
    for l in lines:
        p, it = prod_by.get(l["product_id"]), items_by.get(l["item_id"])
        if not p or not it or (year and int(p.get("reporting_year") or 0) != year):
            continue
        vol, qty = float(p.get("volume") or 0), float(l["qty"])
        base = {"product_id": p["id"], "product": p["name"], "year": p.get("reporting_year"), "item_id": it["id"], "item": it["name"],
                "part_number": it.get("part_number", ""), "declared_unit": it.get("declared_unit", "piece"), "qty": qty, "volume": vol}
        rows = allocs_by.get(it["id"], [])
        if not rows:
            out.append({**base, "supplier_id": "", "supplier": "No supplier set", "country": "", "share_pct": 100.0, "status": "Not assigned",
                        "pcf_kg": None, "measured_pct": None, "units": qty * vol, "t": 0.0, "stage_t": {}, "gap": True})
            continue
        for a in rows:
            share = float(a.get("share_pct") or 0) / 100.0
            s = sup_by.get(a["supplier_id"], {})
            asg = asg_by.get((it["id"], a["supplier_id"]))
            pcf = pcfs.get(asg["id"]) if asg else None
            units = qty * share * vol
            out.append({**base, "supplier_id": a["supplier_id"], "supplier": s.get("name", "?"), "country": s.get("country") or "Unknown",
                        "share_pct": share * 100, "status": asg["status"] if asg else "Not assigned",
                        "pcf_kg": pcf["total"] if pcf else None, "measured_pct": pcf.get("measured_share", 0.0) * 100 if pcf else None,
                        "units": units, "t": units * pcf["total"] / 1000 if pcf else 0.0,
                        "stage_t": {k: units * v / 1000 for k, v in pcf["stages"].items()} if pcf else {}, "gap": pcf is None and share > 0})
    return out
