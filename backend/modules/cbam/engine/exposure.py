"""Certificates owed by a run: net embedded emissions of the goods that leave the route, taken as the quantity exported to the EU."""
GOODS = ("intermediate_product", "precursor_product", "final_product")


def _leaves_route(out: dict, inst: dict) -> bool:
    used = any(i.get("product_id") == out.get("product_id") for p in inst.get("processes", []) for i in p.get("inputs") or [])
    return out.get("type") == "final_product" or out.get("use_scope") == "partial" or not used


def certificates_owed(inst: dict, results: dict) -> float:
    """Sum of tonnes x net (SEE - SEFA) per tonne over the goods that leave the route. A good never counts below zero."""
    total = 0.0
    for p in results.get("processes", []):
        if p.get("utility") or p.get("error"):
            continue
        outputs = next((q.get("outputs") or [] for q in inst.get("processes", []) if q["id"] == p["process_id"]), [])
        for g in p.get("goods") or []:
            if g.get("quantity", 0) > 0 and any(o.get("product_id") == g.get("product_id") and o.get("type") in GOODS and _leaves_route(o, inst) for o in outputs):
                total += g["quantity"] * max(g.get("net_per_t") or 0.0, 0.0)
    return total
