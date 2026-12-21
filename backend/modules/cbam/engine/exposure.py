"""Certificates owed by a run: net embedded emissions of the goods that leave the route, taken as the quantity exported to the EU."""
GOODS = ("intermediate_product", "precursor_product", "final_product")


def leaving_quantity(out: dict, inst: dict, made: float) -> float:
    """Tonnes of a made good that leave the route. A final good, or one no process uses, leaves in full. A partly used one leaves as the quantity used outside."""
    if out.get("use_scope") == "partial" and out.get("type") != "final_product":
        return min(max(_num(out.get("outside_quantity")), 0.0), made)
    used = any(i.get("product_id") == out.get("product_id") for p in inst.get("processes", []) for i in p.get("inputs") or [])
    return made if out.get("type") == "final_product" or not used else 0.0


def _num(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def certificates_owed(inst: dict, results: dict) -> float:
    """Sum of tonnes x net (SEE - SEFA) per tonne over the goods that leave the route. A good never counts below zero."""
    total = 0.0
    for p in results.get("processes", []):
        if p.get("utility") or p.get("error"):
            continue
        outputs = next((q.get("outputs") or [] for q in inst.get("processes", []) if q["id"] == p["process_id"]), [])
        for g in p.get("goods") or []:
            out = next((o for o in outputs if o.get("product_id") == g.get("product_id") and o.get("type") in GOODS), None)
            if out and g.get("quantity", 0) > 0:
                total += leaving_quantity(out, inst, g["quantity"]) * max(g.get("net_per_t") or 0.0, 0.0)
    return total
