"""Products + process inputs/outputs -> the fields the calculation reads (source streams, precursors, heat, electricity, CN code, activity level)."""

from . import units
from .status import final_product_ids

GOODS = ("intermediate_product", "precursor_product", "final_product")
PRECURSOR_INPUTS = ("intermediate_product", "precursor_product")
FLARE_EF = 0.00393  # t CO2 per Nm3 of flared gas, the fallback factor of Guidance 3, section 4.8.5
OUTPUT_CARBON_TYPES = ("final_product", "by_product", "co_product")
ENERGY_KEYS = ("heat_imp_tj", "ef_heat_imp", "heat_exp_tj", "ef_heat_exp", "wg_imp_tj", "wg_exp_tj", "ef_wg_imp", "ef_wg_exp", "corr_wg_exp", "el_prod_em", "el_mwh", "ef_el", "other_direct_em")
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
    """CN code of the first good, and the activity level and goods list of all goods made in the process (one aggregated goods category)."""
    goods = [o for o in proc.get("outputs") or [] if o.get("type") in GOODS and o.get("product_id") in products]
    if not goods:
        energy_only = any(o.get("type") in ("electricity", "heat", "waste_gas") for o in proc.get("outputs") or [])
        return {"cn_code": "", "activity_level_t": 0.0, "energy_only": energy_only}, []
    rows = [{"product_id": g["product_id"], "name": products[g["product_id"]].get("name"), "cn_code": products[g["product_id"]].get("cn_code") or "",
             "quantity": _num(g.get("quantity"))} for g in goods]
    return {"cn_code": rows[0]["cn_code"], "activity_level_t": sum(r["quantity"] for r in rows), "goods": rows}, []


def _num_or_none(v) -> float | None:
    return None if v in (None, "") else float(v)


def _own_parameters(d: dict, method: str, unit: str) -> dict | None:
    """ncv, ef, of, carbon_content for one fuel the user gave own values for, in the activity unit. None when a unit does not fit."""
    value = {k: _num_or_none(d.get(k)) for k in ("ncv", "ef", "carbon_content")}
    of = _num_or_none(d.get("of")) or 1.0
    given = {k for k, v in value.items() if v is not None}

    def convert(key: str, table: dict, unit_key: str) -> float | None:
        return None if value[key] is None else units.per_activity_unit(value[key], table, d.get(unit_key), unit)

    if method == "mass_balance":
        cc = convert("carbon_content", units.CARBON_CONTENT, "cc_unit")
        return None if cc is None and "carbon_content" in given else {"kind": "mass_balance", "carbon_content": cc}
    if method == "ef_quantity":
        ef = convert("ef", units.EF_PER_ACTIVITY, "ef_unit")
        return None if ef is None and "ef" in given else {"kind": "combustion", "ncv": 1.0, "ef": ef, "of": of}
    ncv = convert("ncv", units.NCV, "ncv_unit")
    if ncv is None and "ncv" in given:
        return None
    ef = None if value["ef"] is None else value["ef"] * units.EF_PER_ENERGY.get(d.get("ef_unit"), 1.0)
    return {"kind": "combustion", "ncv": ncv, "ef": ef, "of": of}


def _biomass_share(fuel: str, d: dict, warns: list[str]) -> float:
    share = min(1.0, max(0.0, _num(d.get("biomass_pct")) / 100))
    if share and d.get("biomass_criteria") != "met":
        warns.append(f"Fuel '{fuel}': the biomass share is counted as fossil until you confirm the sustainability criteria are met.")
        return 0.0
    return share


def _fuel_streams(proc_id: str, i: dict, warns: list[str]) -> list[dict]:
    """One stream for each fuel chosen on a fuel input. Quantity, unit and any own parameters are in i['data'][fuel]."""
    out = []
    for fuel in i.get("fuels") or []:
        d = (i.get("data") or {}).get(fuel, {})
        unit = d.get("unit") or "t"
        params = {"kind": "combustion", "ncv": None, "ef": None, "of": 1.0}
        own = i.get("ef_source") != "ipcc_defra" or fuel in (i.get("custom_fuels") or [])
        if own:
            params = _own_parameters(d, i.get("calc_method") or "ncv_ef", unit)
            if params is None:
                warns.append(f"Fuel '{fuel}': a unit you chose does not fit the quantity unit '{unit}'. The parameter is not used.")
                params = {"kind": "mass_balance", "carbon_content": None} if i.get("calc_method") == "mass_balance" else {"kind": "combustion", "ncv": None, "ef": None, "of": 1.0}
        out.append({"id": f"{i['id']}:{fuel}", "process_id": proc_id, "name": fuel, "fuel": fuel, "unit": unit, "derived": True,
                    "biomass_fraction": _biomass_share(fuel, d, warns) if own else 0.0, "months": [{"month": "annual", "qty": _num(d.get("quantity"))}], **params})
    return out


def _carbon_fraction(i: dict) -> float | None:
    """tC per t of material: the % entered now, or the older fraction."""
    pct = _num_or_none(i.get("carbon_pct"))
    return pct / 100 if pct is not None else _num_or_none(i.get("carbon_content"))


def _raw_material_stream(proc_id: str, i: dict, products: dict) -> dict | None:
    """A stream for a raw material from its carbon content (mass balance) or its emission factor (tCO2/t). None until one is entered."""
    name = (products.get(i.get("product_id")) or {}).get("name") or i.get("name") or "Raw material"
    base = {"id": i["id"], "process_id": proc_id, "name": name, "unit": i.get("unit") or "t", "derived": True,
            "months": [{"month": "annual", "qty": _num(i.get("quantity"))}]}
    if i.get("rm_method") == "ef":
        ef = _num_or_none(i.get("ef"))
        return None if ef is None else {**base, "kind": "process", "ef": ef}
    carbon = _carbon_fraction(i)
    return None if carbon is None else {**base, "kind": "mass_balance", "carbon_content": carbon}


def _output_carbon_stream(proc_id: str, o: dict, products: dict) -> dict | None:
    """Carbon that leaves the process in a product, by-product or waste is not emitted, so it counts as a negative mass-balance stream.
    Carbon in an intermediate product used inside the route passes to the next process and is left out on both sides."""
    kind = o.get("type")
    if kind in PRECURSOR_INPUTS:
        leaves = o.get("outside_quantity") if o.get("use_scope") == "partial" else None
    else:
        leaves = o.get("quantity") if kind in OUTPUT_CARBON_TYPES else None
    carbon = _num_or_none(o.get("carbon_pct"))
    if not carbon or not _num(leaves):
        return None
    name = (products.get(o.get("product_id")) or {}).get("name") or o.get("name") or "Output"
    return {"id": f"{o['id']}:carbon-out", "process_id": proc_id, "name": f"{name} (carbon leaving)", "kind": "mass_balance", "unit": "t",
            "carbon_content": carbon / 100, "derived": True, "months": [{"month": "annual", "qty": -_num(leaves)}]}


def _carbon_balance_warnings(proc_id: str, streams: list[dict]) -> list[str]:
    """Carbon cannot leave in products and wastes by more than what enters the process."""
    carbon = [sum(m["qty"] for m in s["months"]) * s["carbon_content"] for s in streams if s["process_id"] == proc_id and s.get("carbon_content")]
    entering, leaving = sum(c for c in carbon if c > 0), -sum(c for c in carbon if c < 0)
    if leaving > entering * 1.0001 and leaving > 0:
        return [f"More carbon leaves in outputs ({leaving:,.1f} t C) than enters the process ({entering:,.1f} t C). Check the carbon contents and quantities."]
    return []


def _cbam_raw(i: dict) -> bool:
    """A raw material the user reports as a CBAM good (for example iron ore agglomerates): it follows the bought-precursor rules."""
    return i.get("type") == "raw_material" and i.get("rm_method") == "cbam"


def _purchased_carbon_stream(proc_id: str, i: dict, products: dict) -> dict | None:
    """Carbon that comes in with a bought precursor whose supplier gave verified data counts in the mass balance as well as its embedded emissions."""
    carbon = _num_or_none(i.get("carbon_pct"))
    if carbon is None or ("purchased" not in (i.get("sources") or []) and not _cbam_raw(i)) or i.get("data_basis") != "verified":
        return None
    name = (products.get(i.get("product_id")) or {}).get("name") or "Precursor"
    return {"id": f"{i['id']}:carbon", "process_id": proc_id, "name": f"{name} (carbon)", "kind": "mass_balance", "unit": "t", "carbon_content": carbon / 100,
            "derived": True, "months": [{"month": "annual", "qty": _num(i.get("quantity"))}]}


def _supplier_rows(row: dict, i: dict, warns: list[str]) -> list[dict]:
    """One verified row per supplier, sized by its share of the quantity bought. The unallocated share uses the CBAM default value."""
    total = row["mass_t"]
    sups = [(n, s, _num(s.get("share_pct"))) for n, s in enumerate(i.get("suppliers") or []) if s.get("request_id") and _num(s.get("share_pct")) > 0]
    if not sups or not total:
        return []
    share = sum(pct for _, _, pct in sups)
    if share > 100 + 1e-9:
        sups = [(n, s, pct * 100 / share) for n, s, pct in sups]
        warns.append(f"{row['name']}: the supplier shares added up to {share:g}%. They are scaled to 100%.")
    rows = [{**row, "id": f"{row['id']}:{s.get('id') or n}", "name": f"{row['name']} - {s.get('supplier_name') or 'supplier'}", "mass_t": total * pct / 100, "basis": "verified", "supplier": s.get("supplier_name"), "origin_installation": s.get("installation_name"), "ceiling_col": "A" if s.get("has_precursors") is False else "B", "evidence": s.get("verification_report"),
             "see_direct": _num(s.get("see_direct")), "see_indirect": _num(s.get("see_indirect")), "sefa": _num(s.get("sefa"))} for n, s, pct in sups]
    share = sum(pct for _, _, pct in sups)
    if share < 100 - 1e-9:
        rest = {k: v for k, v in row.items() if k not in ("see_direct", "see_indirect", "sefa")}
        rows.append({**rest, "id": f"{row['id']}:rest", "name": f"{row['name']} - not allocated to a supplier", "mass_t": total * (100 - share) / 100, "basis": "default"})
        warns.append(f"{row['name']}: {100 - share:g}% is not allocated to a supplier. It is counted with the CBAM default value.")
    return rows


def _precursor(proc_id: str, i: dict, products: dict, producer: dict, warns: list[str], country: str = "") -> list[dict]:
    """A product used as input. One made by another process of this installation links to that process, unless the user says it is bought; any other uses the default value."""
    prod = products[i["product_id"]]
    if not prod.get("cn_code"):
        warns.append(f"Product '{prod.get('name')}' has no CN code. It is counted as 0.")
        return []
    row = {"id": i["id"], "process_id": proc_id, "name": prod.get("name"), "cn_code": prod["cn_code"], "mass_t": _num(i.get("quantity")),
           "basis": "default", "country": country or "", "derived": True, "bubble": bool(i.get("bubble"))}
    sources = i.get("sources") or []
    bought = "purchased" in sources or _cbam_raw(i)
    made_here = not sources or any(x.startswith("self") for x in sources)
    if made_here and producer.get(prod["id"]) not in (None, proc_id):
        row["internal_from"] = producer[prod["id"]]
        row["basis"] = "own"
    elif bought and i.get("data_basis") == "verified":
        row.update(basis="verified", see_direct=_num(i.get("see_direct")), see_indirect=_num(i.get("see_indirect")), sefa=_num(i.get("sefa")))
        return _supplier_rows(row, i, warns) or [row]
    return [row]


def _waste_gas(rows: list[dict], exported: bool, warns: list[str]) -> tuple[float, float, float]:
    """Energy (TJ), emission factor (tCO2/TJ) and correction factor of the waste gas on these rows, weighted by energy.
    The factors are what the user entered. A row without them adds no emissions and a warning asks for them."""
    tj = ef = corr = 0.0
    for r in rows:
        q = _num(r.get("quantity"))
        f, c = _num_or_none(r.get("ef")), _num_or_none(r.get("corr"))
        if q and (f is None or (exported and c is None)):
            warns.append(f"Waste gas: enter its emission factor{' and correction factor' if exported else ''} in Configure data. Until then it adds no emissions.")
        tj, ef, corr = tj + q, ef + q * (f or 0) * units.EF_PER_ENERGY.get(r.get("ef_unit"), 1.0), corr + q * (c or 0)
    return tj, (ef / tj if tj else 0.0), (corr / tj if tj else 0.0)


def _energy_fields(proc: dict, grid_ef: dict, country: str | None, warns: list[str]) -> dict:
    """Electricity and heat in, heat / waste gas / electricity out, as the totals the calculation reads."""
    inputs, outputs = proc.get("inputs") or [], proc.get("outputs") or []
    elec: Pairs = []
    for i in (x for x in inputs if x.get("type") == "electricity"):
        ef = None if i.get("ef_source") == "cea" else _num_or_none(i.get("ef"))
        ef = None if ef is None else ef * units.EF_ELECTRICITY.get(i.get("ef_unit"), 1.0)
        if ef is None and (i.get("ef_source") == "cea" or i.get("source", "grid") == "grid"):
            ef = grid_ef.get(country)
        elec.append((_num(i.get("quantity")), _num(ef)))
    heat_in: Pairs = [(_num(i.get("quantity")), _num(i.get("ef"))) for i in inputs if i.get("type") == "heat"]
    heat_out: Pairs = [(_num(o.get("quantity")), _num(o.get("ef"))) for o in outputs if o.get("type") == "heat"]
    wg_imp, wg_exp = _waste_gas([i for i in inputs if i.get("type") == "waste_gas"], False, warns), _waste_gas([o for o in outputs if o.get("type") == "waste_gas"], True, warns)
    return {
        "el_mwh": sum(q for q, _ in elec), "ef_el": _weighted(elec), "el_method": "submetering",
        "el_source": next((i.get("source") for i in inputs if i.get("type") == "electricity"), "grid"),
        "heat_imp_tj": sum(q for q, _ in heat_in), "ef_heat_imp": _weighted(heat_in),
        "heat_exp_tj": sum(q for q, _ in heat_out), "ef_heat_exp": _weighted(heat_out),
        "wg_imp_tj": wg_imp[0], "ef_wg_imp": wg_imp[1], "wg_exp_tj": wg_exp[0], "ef_wg_exp": wg_exp[1], "corr_wg_exp": wg_exp[2],
        "other_direct_em": sum(_num(o.get("quantity")) for o in outputs if o.get("type") == "process_emissions")
        + sum(_num(i.get("quantity")) * (_num_or_none(i.get("ef")) or FLARE_EF) for i in inputs if i.get("type") == "flaring"),
        "el_prod_em": sum(_num(o.get("quantity")) * (_num_or_none(o.get("ef")) or _num(grid_ef.get(country))) for o in outputs if o.get("type") == "electricity"),
    }


def _allocation_names(i: dict, products: dict) -> list[tuple[str, str]]:
    """What an allocated input shares, as (key, label). One electricity source, one fuel, heat or one product."""
    kind = i.get("type")
    if kind == "electricity":
        return [(f"electricity:{i.get('source', 'grid')}", "Electricity (private supplier)" if i.get("source") == "private" else "Electricity (grid)")]
    if kind == "fuel":
        return [(f"fuel:{f}", f) for f in i.get("fuels") or []]
    if kind == "heat":
        return [("heat", "Heat")]
    if kind == "raw_material" or kind in PRECURSOR_INPUTS:
        return [(f"product:{i['product_id']}", (products.get(i["product_id"]) or {}).get("name") or "Product")] if i.get("product_id") else []
    return []


def _allocation_warnings(processes: list[dict], products: dict) -> dict[str, list[str]]:
    """A warning for each process that shares something allocated above, or well below, 100% across processes."""
    shares: dict = {}
    users: dict = {}
    for proc in processes:
        for i in proc.get("inputs") or []:
            if i.get("type") == "intermediate_product" and i.get("product_id"):
                users[i["product_id"]] = users.get(i["product_id"], 0) + 1
    for proc in processes:
        for i in proc.get("inputs") or []:
            if i.get("tracking") == "allocation" and users.get(i.get("product_id"), 2) > 1:
                for key, label in _allocation_names(i, products):
                    shares.setdefault(key, (label, []))[1].append((proc.get("name") or proc["id"], proc["id"], _num(i.get("allocation_pct"))))
    out: dict[str, list[str]] = {}
    for label, parts in shares.values():
        total = round(sum(p[2] for p in parts), 6)
        split = ', '.join(f'{n} {pct:g}%' for n, _, pct in parts)
        text = (f"{label} is allocated {total:g}% across {split}. The total cannot exceed 100%." if total > 100
                else f"{label} is allocated only {total:g}% across {split}. Guidance 3 expects all of it in production processes. Ignore this if the rest goes to goods outside CBAM." if 0 < total < 100 else "")
        if text:
            for _, pid, _ in parts:
                out.setdefault(pid, []).append(text)
    return out


def _bought(i: dict) -> bool:
    return "purchased" in (i.get("sources") or [])


def _made_here_output(processes: list[dict], product_id: str) -> tuple[dict, dict] | None:
    """The process and output row that make a product. A row with a quantity is preferred."""
    found = None
    for proc in reversed(processes):
        for o in proc.get("outputs") or []:
            if o.get("product_id") == product_id and o.get("type") in GOODS:
                if _num(o.get("quantity")):
                    return proc, o
                found = found or (proc, o)
    return found


def _derived_quantities(inst: dict) -> tuple[dict[str, float], dict[str, list[str]], set[str], dict[str, float]]:
    """Quantities the user does not enter for each process. A raw material or bought precursor is entered once for the run and split by allocation %.
    An intermediate product made in the route is the quantity its maker reports, split the same way when several processes use it."""
    processes, shared = inst.get("processes", []), inst.get("shared_quantities") or {}
    names = {p.get("id"): p.get("name") for p in inst.get("products", [])}
    out: dict[str, float] = {}
    warns: dict[str, list[str]] = {}
    bubbled: set[str] = set()
    placeholders: dict[str, float] = {}
    users: dict[str, list[tuple[dict, dict]]] = {}
    for proc in processes:
        for i in proc.get("inputs") or []:
            pid = i.get("product_id")
            if not pid:
                continue
            if i.get("type") == "raw_material" or (i.get("type") in PRECURSOR_INPUTS and _bought(i)):
                if i.get("tracking") == "allocation" and shared.get(pid) not in (None, ""):
                    out[i["id"]] = _num(shared[pid]) * _num(i.get("allocation_pct")) / 100
            elif i.get("type") == "intermediate_product":
                users.setdefault(pid, []).append((proc, i))
    for pid, rows in users.items():
        maker = _made_here_output(processes, pid)
        if maker is None:
            continue
        made = _num(maker[1].get("quantity"))
        if not made and maker[1].get("type") == "intermediate_product" and maker[1].get("use_scope") != "partial":
            made = placeholders[maker[1]["id"]] = 1.0
            bubbled.update(i["id"] for _, i in rows)
            warns.setdefault(maker[0]["id"], []).append(f"No quantity is entered for '{names.get(pid, 'this product')}', so all its emissions pass to the process that uses it (bubble approach). Its own SEE per tonne is not meaningful, and its SEFA is left out.")
        if maker[1].get("use_scope") == "partial":
            if not made:
                continue
            outside = _num(maker[1].get("outside_quantity"))
            if outside > made:
                warns.setdefault(maker[0]["id"], []).append(f"'{names.get(pid, 'This product')}': {outside:g} t is used outside the route, but only {made:g} t is made.")
            made = max(made - outside, 0.0)      # what the processes of the route use
        for proc, i in rows:
            if len(rows) == 1:
                out[i["id"]] = made
            elif i.get("tracking") == "allocation" and i.get("allocation_pct") not in (None, ""):
                out[i["id"]] = made * _num(i["allocation_pct"]) / 100
            else:
                warns.setdefault(proc["id"], []).append(f"'{names.get(pid, 'This product')}' is used by {len(rows)} processes. Set its allocation % in Configure data so the quantity can be split.")
    return out, warns, bubbled, placeholders


def derive(inst: dict, grid_ef: dict | None = None) -> dict:
    """Return the processes, source_streams and precursors built from the product and input/output data."""
    inst = {**inst, "processes": [{**p, **{k: [units.in_base_unit(x) for x in p[k]] for k in ("inputs", "outputs") if k in p}} for p in inst.get("processes", [])],
            "shared_quantities": units.shared_in_tonnes(inst.get("shared_quantities"), inst.get("shared_units"))}
    products = {p["id"]: p for p in inst.get("products", []) if p.get("id")}
    producer = {o["product_id"]: p["id"] for p in reversed(inst.get("processes", [])) for o in p.get("outputs") or []
                if o.get("product_id") and o.get("type") in GOODS}
    streams, precursors, processes = [], [], []
    over_allocated = _allocation_warnings(inst.get("processes", []), products)
    quantities, split_warnings, bubbled, placeholders = _derived_quantities(inst)
    route_of = {n.get("process_id"): r["benchmark_route"] for r in inst.get("routes") or [] if r.get("benchmark_route") for n in r.get("nodes") or []}
    for proc in inst.get("processes", []):
        if "inputs" not in proc and "outputs" not in proc:
            processes.append(proc)
            continue
        proc = {**proc, "inputs": [{**{k: v for k, v in i.items() if k != "bubble"}, "quantity": quantities.get(i.get("id"), "" if i.get("bubble") else i.get("quantity")), **({"bubble": True} if i.get("id") in bubbled else {})} for i in proc.get("inputs") or []]}
        goods, warns = _goods_fields({**proc, "outputs": [{**o, "quantity": placeholders.get(o.get("id"), o.get("quantity"))} for o in proc.get("outputs") or []]}, products)
        warns.extend([*over_allocated.get(proc["id"], []), *split_warnings.get(proc["id"], [])])
        for o in proc.get("outputs") or []:
            streams.extend(filter(None, [_output_carbon_stream(proc["id"], o, products)]))
        for i in proc.get("inputs") or []:
            kind = i.get("type")
            if kind == "fuel":
                streams.extend(_fuel_streams(proc["id"], i, warns))
            elif kind == "raw_material" and not _cbam_raw(i):
                streams.extend(filter(None, [_raw_material_stream(proc["id"], i, products)]))
            elif (kind in PRECURSOR_INPUTS or _cbam_raw(i)) and i.get("product_id") in products:
                precursors.extend(_precursor(proc["id"], i, products, producer, warns, inst.get("country")))
                streams.extend(filter(None, [_purchased_carbon_stream(proc["id"], i, products)]))
        warns.extend(_carbon_balance_warnings(proc["id"], streams))
        processes.append({**{k: v for k, v in proc.items() if k not in ENERGY_KEYS}, **goods, **({"route": route_of[proc["id"]]} if proc["id"] in route_of else {}),
                          **_energy_fields(proc, grid_ef or {}, inst.get("country"), warns), "model_warnings": warns})
    return {"processes": processes, "source_streams": streams, "precursors": precursors}


STRUCTURE_KEYS = ("id", "type", "product_id", "fuels", "custom_fuels", "source", "sources")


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


def route_scope(products: list[dict], processes: list[dict], routes: list[dict], route_id: str) -> tuple[list[dict], list[dict], list[dict]]:
    """Only the chosen production route: its processes and the products they use or make."""
    route = next((r for r in routes if r.get("id") == route_id), None)
    if route is None:
        raise ValueError("The production route of this run no longer exists in the installation")
    ids = {n.get("process_id") for n in route.get("nodes") or []}
    procs = [p for p in processes if p["id"] in ids]
    used = set(final_product_ids(route)) | {io.get("product_id") for p in procs for io in [*p.get("inputs", []), *p.get("outputs", [])]}
    return [x for x in products if x["id"] in used], procs, [route]


def drop_stale_allocation(processes: list[dict]) -> list[dict]:
    """Takes the monitoring level and allocation % off an in-route product that only one process uses. Nothing is shared, so no allocation applies."""
    users: dict = {}
    for p in processes:
        for i in p.get("inputs") or []:
            if i.get("type") == "intermediate_product" and i.get("product_id"):
                users[i["product_id"]] = users.get(i["product_id"], 0) + 1
    made = {o["product_id"]: o for p in processes for o in p.get("outputs") or [] if o.get("product_id") and o.get("type") in GOODS}

    def stale(i: dict) -> bool:
        return (i.get("type") == "intermediate_product" and users.get(i.get("product_id")) == 1 and i.get("product_id") in made
                and "purchased" not in (i.get("sources") or [])
                and ("tracking" in i or "allocation_pct" in i))

    def cleaned(i: dict) -> dict:
        return {k: v for k, v in i.items() if k not in ("tracking", "allocation_pct")} if stale(i) else i

    return [{**p, "inputs": [cleaned(i) for i in p["inputs"]]} if p.get("inputs") else p for p in processes]


def refresh_structure(run: dict, inst: dict) -> dict:
    """The installation's latest products, processes and route for a run. Quantities and steel data of unchanged processes and rows are kept."""
    old = {p["id"]: p for p in run.get("processes", [])}
    products, source, routes = inst.get("products", []), inst.get("processes", []), inst.get("routes", [])
    if run.get("route_id"):
        products, source, routes = route_scope(products, source, routes, run["route_id"])
    procs = []
    for p in source:
        o = old.get(p["id"], {})
        procs.append({**{k: v for k, v in o.items() if k not in ("name", "inputs", "outputs")}, "id": p["id"], "name": p["name"], "units": p.get("units"),
                      "inputs": _refresh_rows(p.get("inputs", []), o.get("inputs", [])),
                      "outputs": _refresh_rows(p.get("outputs", []), o.get("outputs", []))})
    return {"name": inst["name"], "country": inst.get("country", ""), "facility_id": inst.get("facility_id"), "cn_codes": inst.get("cn_codes", []),
            "products": products, "routes": routes, "processes": drop_stale_allocation(procs)}
