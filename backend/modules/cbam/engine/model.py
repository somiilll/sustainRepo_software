"""Products + process inputs/outputs -> the fields the calculation reads (source streams, precursors, heat, electricity, CN code, activity level)."""

GOODS = ("intermediate_product", "final_product")
HEAT_KEYS = ("heat_imp_tj", "ef_heat_imp", "heat_exp_tj", "ef_heat_exp", "wg_exp_tj", "el_prod_em", "el_mwh", "ef_el")


def _num(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _wavg(rows: list[tuple[float, float]]) -> float:
    total = sum(q for q, _ in rows)
    return sum(q * e for q, e in rows) / total if total else 0.0


def derive(inst: dict, grid_ef: dict | None = None) -> dict:
    """Return the processes, source_streams and precursors built from the product and input/output data."""
    products = {p["id"]: p for p in inst.get("products", []) if p.get("id")}
    procs = inst.get("processes", [])
    producer: dict = {}
    for p in procs:
        for o in p.get("outputs", []) or []:
            if o.get("product_id") and o.get("type") in GOODS:
                producer.setdefault(o["product_id"], p["id"])
    streams, precursors, out_procs = [], [], []
    for p in procs:
        if "inputs" not in p and "outputs" not in p:
            out_procs.append(p)
            continue
        q, warns = {k: v for k, v in p.items() if k not in HEAT_KEYS}, []
        goods = [o for o in p.get("outputs", []) or [] if o.get("type") in GOODS and o.get("product_id") in products]
        if goods:
            prod = products[goods[0]["product_id"]]
            q["cn_code"], q["activity_level_t"] = prod.get("cn_code") or "", _num(goods[0].get("quantity"))
            if len({products[g["product_id"]].get("cn_code") for g in goods}) > 1:
                warns.append(f"This process has several goods outputs. Only '{prod.get('name')}' is calculated. Make one process for each good.")
        else:
            q["cn_code"], q["activity_level_t"] = "", 0.0
        el, heat_in = [], []
        for i in p.get("inputs", []) or []:
            qty, t = _num(i.get("quantity")), i.get("type")
            if t == "fuel" and i.get("fuel"):
                streams.append({"id": i["id"], "process_id": p["id"], "name": i["fuel"], "fuel": i["fuel"], "kind": "combustion", "unit": i.get("unit") or "t",
                                "ncv": i.get("ncv"), "ef": i.get("ef"), "of": 1.0, "derived": True, "months": [{"month": "annual", "qty": qty}]})
            elif t == "electricity":
                ef = i.get("ef")
                if ef in (None, "") and i.get("source", "grid") == "grid":
                    ef = (grid_ef or {}).get(inst.get("country"))
                el.append((qty, _num(ef)))
            elif t == "heat":
                heat_in.append((qty, _num(i.get("ef"))))
            elif t == "raw_material" and i.get("carbon_content") not in (None, ""):
                streams.append({"id": i["id"], "process_id": p["id"], "name": (products.get(i.get("product_id")) or {}).get("name") or i.get("name") or "Raw material", "kind": "mass_balance", "unit": i.get("unit") or "t",
                                "carbon_content": _num(i["carbon_content"]), "derived": True, "months": [{"month": "annual", "qty": qty}]})
            elif t == "intermediate_product" and i.get("product_id") in products:
                prod = products[i["product_id"]]
                row = {"id": i["id"], "process_id": p["id"], "name": prod.get("name"), "cn_code": prod.get("cn_code") or "", "mass_t": qty,
                       "basis": "default", "country": "", "derived": True}
                if prod.get("source") == "internal" and producer.get(prod["id"]) not in (None, p["id"]):
                    row["internal_from"] = producer[prod["id"]]
                elif prod.get("source") == "internal":
                    warns.append(f"'{prod.get('name')}' is marked as made in this installation, but no other process makes it. The default value is used.")
                if not row["cn_code"]:
                    warns.append(f"Product '{prod.get('name')}' has no CN code. It is counted as 0.")
                    continue
                precursors.append(row)
        q["el_mwh"], q["ef_el"] = sum(a for a, _ in el), _wavg(el)
        q["el_method"], q["el_source"] = "submetering", next((i.get("source") for i in p.get("inputs", []) if i.get("type") == "electricity"), "grid")
        q["heat_imp_tj"], q["ef_heat_imp"] = sum(a for a, _ in heat_in), _wavg(heat_in)
        heat_out = [(_num(o.get("quantity")), _num(o.get("ef"))) for o in p.get("outputs", []) or [] if o.get("type") == "heat"]
        q["heat_exp_tj"], q["ef_heat_exp"] = sum(a for a, _ in heat_out), _wavg(heat_out)
        q["wg_exp_tj"] = sum(_num(o.get("quantity")) for o in p.get("outputs", []) or [] if o.get("type") == "fuel")
        q["el_prod_em"] = sum(_num(o.get("quantity")) * _num(o.get("ef")) for o in p.get("outputs", []) or [] if o.get("type") == "electricity")
        q["model_warnings"] = warns
        out_procs.append(q)
    return {"processes": out_procs, "source_streams": streams, "precursors": precursors}
