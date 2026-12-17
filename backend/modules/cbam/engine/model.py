"""Products + process inputs/outputs -> the fields the calculation reads (source streams, precursors, heat, electricity, CN code, activity level)."""

GOODS = ("intermediate_product", "precursor_product", "final_product")
PRECURSOR_INPUTS = ("intermediate_product", "precursor_product")
ENERGY_KEYS = ("heat_imp_tj", "ef_heat_imp", "heat_exp_tj", "ef_heat_exp", "wg_exp_tj", "el_prod_em", "el_mwh", "ef_el", "other_direct_em")
Pairs = list[tuple[float, float]]       # (quantity, emission factor)


def _num(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _weighted(rows: Pairs) -> float:
    total = sum(q for q, _ in rows)
    return sum(q * e for q, e in rows) / total if total else 0.0


def assign_ids(body: dict, new_id) -> None:
    """Give every product, process, input and output an id (the UI creates them, API users may not)."""
    for coll in ("processes", "products"):
        for item in body.get(coll) or []:
            item.setdefault("id", new_id())
            for row in (*item.get("inputs", []), *item.get("outputs", [])):
                row.setdefault("id", new_id())


def _goods_fields(proc: dict, products: dict) -> tuple[dict, list[str]]:
    """CN code and activity level come from the first goods output of the process."""
    goods = [o for o in proc.get("outputs") or [] if o.get("type") in GOODS and o.get("product_id") in products]
    if not goods:
        return {"cn_code": "", "activity_level_t": 0.0}, []
    first = products[goods[0]["product_id"]]
    warns = []
    if len({products[g["product_id"]].get("cn_code") for g in goods}) > 1:
        warns.append(f"This process has several goods outputs. Only '{first.get('name')}' is calculated. Make one process for each good.")
    return {"cn_code": first.get("cn_code") or "", "activity_level_t": _num(goods[0].get("quantity"))}, warns


def _fuel_streams(proc_id: str, i: dict) -> list[dict]:
    """One combustion stream for each fuel chosen on a fuel input. Quantity, unit and own NCV/EF are in i['data'][fuel]."""
    out = []
    own = i.get("ef_source") != "ipcc_defra"
    for fuel in i.get("fuels") or []:
        d = (i.get("data") or {}).get(fuel, {})
        out.append({"id": f"{i['id']}:{fuel}", "process_id": proc_id, "name": fuel, "fuel": fuel, "kind": "combustion", "unit": d.get("unit") or "t",
                    "ncv": d.get("ncv") if own else None, "ef": d.get("ef") if own else None, "of": 1.0, "derived": True, "months": [{"month": "annual", "qty": _num(d.get("quantity"))}]})
    return out


def _carbon_stream(proc_id: str, i: dict, products: dict) -> dict:
    name = (products.get(i.get("product_id")) or {}).get("name") or i.get("name") or "Raw material"
    return {"id": i["id"], "process_id": proc_id, "name": name, "kind": "mass_balance", "unit": i.get("unit") or "t",
            "carbon_content": _num(i["carbon_content"]), "derived": True, "months": [{"month": "annual", "qty": _num(i.get("quantity"))}]}


def _precursor(proc_id: str, i: dict, products: dict, producer: dict, warns: list[str]) -> dict | None:
    """A product used as input. One made by another process of this installation links to that process, unless the user says it is bought; any other uses the default value."""
    prod = products[i["product_id"]]
    if not prod.get("cn_code"):
        warns.append(f"Product '{prod.get('name')}' has no CN code. It is counted as 0.")
        return None
    row = {"id": i["id"], "process_id": proc_id, "name": prod.get("name"), "cn_code": prod["cn_code"], "mass_t": _num(i.get("quantity")),
           "basis": "default", "country": "", "derived": True}
    sources = i.get("sources") or []
    made_here = not sources or any(x.startswith("self") for x in sources)
    if made_here and producer.get(prod["id"]) not in (None, proc_id):
        row["internal_from"] = producer[prod["id"]]
    elif "purchased" in sources and i.get("data_basis") == "verified":
        row.update(basis="verified", see_direct=_num(i.get("see_direct")), see_indirect=_num(i.get("see_indirect")), sefa=_num(i.get("sefa")))
    return row


def _energy_fields(proc: dict, grid_ef: dict, country: str | None) -> dict:
    """Electricity and heat in, heat / waste gas / electricity out, as the totals the calculation reads."""
    inputs, outputs = proc.get("inputs") or [], proc.get("outputs") or []
    elec: Pairs = []
    for i in (x for x in inputs if x.get("type") == "electricity"):
        ef = None if i.get("ef_source") == "cea" else i.get("ef")
        if ef in (None, "") and (i.get("ef_source") == "cea" or i.get("source", "grid") == "grid"):
            ef = grid_ef.get(country)
        elec.append((_num(i.get("quantity")), _num(ef)))
    heat_in: Pairs = [(_num(i.get("quantity")), _num(i.get("ef"))) for i in inputs if i.get("type") == "heat"]
    heat_out: Pairs = [(_num(o.get("quantity")), _num(o.get("ef"))) for o in outputs if o.get("type") == "heat"]
    return {
        "el_mwh": sum(q for q, _ in elec), "ef_el": _weighted(elec), "el_method": "submetering",
        "el_source": next((i.get("source") for i in inputs if i.get("type") == "electricity"), "grid"),
        "heat_imp_tj": sum(q for q, _ in heat_in), "ef_heat_imp": _weighted(heat_in),
        "heat_exp_tj": sum(q for q, _ in heat_out), "ef_heat_exp": _weighted(heat_out),
        "wg_exp_tj": sum(_num(o.get("quantity")) for o in outputs if o.get("type") == "waste_gas"),
        "other_direct_em": sum(_num(o.get("quantity")) for o in outputs if o.get("type") == "process_emissions"),
        "el_prod_em": sum(_num(o.get("quantity")) * _num(o.get("ef")) for o in outputs if o.get("type") == "electricity"),
    }


def derive(inst: dict, grid_ef: dict | None = None) -> dict:
    """Return the processes, source_streams and precursors built from the product and input/output data."""
    products = {p["id"]: p for p in inst.get("products", []) if p.get("id")}
    producer = {o["product_id"]: p["id"] for p in reversed(inst.get("processes", [])) for o in p.get("outputs") or []
                if o.get("product_id") and o.get("type") in GOODS}
    streams, precursors, processes = [], [], []
    for proc in inst.get("processes", []):
        if "inputs" not in proc and "outputs" not in proc:
            processes.append(proc)
            continue
        goods, warns = _goods_fields(proc, products)
        for i in proc.get("inputs") or []:
            kind = i.get("type")
            if kind == "fuel":
                streams.extend(_fuel_streams(proc["id"], i))
            elif kind == "raw_material" and i.get("carbon_content") not in (None, ""):
                streams.append(_carbon_stream(proc["id"], i, products))
            elif kind in PRECURSOR_INPUTS and i.get("product_id") in products:
                row = _precursor(proc["id"], i, products, producer, warns)
                if row:
                    precursors.append(row)
        processes.append({**{k: v for k, v in proc.items() if k not in ENERGY_KEYS}, **goods,
                          **_energy_fields(proc, grid_ef or {}, inst.get("country")), "model_warnings": warns})
    return {"processes": processes, "source_streams": streams, "precursors": precursors}


STRUCTURE_KEYS = ("id", "type", "product_id", "fuels", "source", "sources")


def _refresh_rows(fresh: list[dict], old: list[dict]) -> list[dict]:
    """Rows as the installation now defines them, with the run's quantities kept where the row is unchanged."""
    by_id = {r["id"]: r for r in old}
    out = []
    for r in fresh:
        shape = {k: r[k] for k in STRUCTURE_KEYS if k in r}
        o = by_id.get(r["id"])
        if not o or o.get("type") != r.get("type"):
            out.append(shape)
            continue
        row = {**{k: v for k, v in o.items() if k not in STRUCTURE_KEYS}, **shape}
        if isinstance(row.get("data"), dict) and "fuels" in shape:
            row["data"] = {f: v for f, v in row["data"].items() if f in shape["fuels"]}
        out.append(row)
    return out


def refresh_structure(run: dict, inst: dict) -> dict:
    """The installation's latest products, processes and route for a run. Quantities and steel data of unchanged processes and rows are kept."""
    old = {p["id"]: p for p in run.get("processes", [])}
    procs = []
    for p in inst.get("processes", []):
        o = old.get(p["id"], {})
        procs.append({**{k: v for k, v in o.items() if k not in ("name", "inputs", "outputs")}, "id": p["id"], "name": p["name"],
                      "inputs": _refresh_rows(p.get("inputs", []), o.get("inputs", [])),
                      "outputs": _refresh_rows(p.get("outputs", []), o.get("outputs", []))})
    return {"name": inst["name"], "country": inst.get("country", ""), "facility_id": inst.get("facility_id"), "cn_codes": inst.get("cn_codes", []),
            "products": inst.get("products", []), "routes": inst.get("routes", []), "processes": procs}
