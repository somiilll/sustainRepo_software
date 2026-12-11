"""Finds the records for a checked plan, converts their units, and calculates every figure in code."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import date

from ....kpi_engine.energy_adapter import record_energy
from ...peers import units as pu
from ..scoped import OrgDB
from . import checks
from .fmt import fmt, pretty
from .plan import ENV

CANON = {"ghg": "tCO2e", "energy": "GJ", "water": "kL", "waste": "tonnes"}
UNIT_KIND = {"energy": "energy", "water": "water", "waste": "mass"}
FINAL_EMISSION = {None, "not_required", "approved"}
FINAL_ENV = {"completed", "approved"}
SPLIT = ("Renewable energy", "Non-renewable energy")
FLOWS = {"generated": "generated", "recovered": "recovered", "disposal": "disposed"}
WASTE_FIELDS = {"generated": ("hazardous_waste_generated", "non_hazardous_waste_generated"), "recovered": ("hazardous_waste_recovered", "non_hazardous_waste_recovered"),
                "disposed": ("hazardous_waste_disposed", "non_hazardous_waste_disposed")}
LINK = {"ghg": "/ghg", "energy": "/environment/energy", "water": "/environment/water", "waste": "/environment/waste"}
OP_WORDS = {"sum": "Total", "average": "Monthly average", "difference": "Change", "percent_change": "Percentage change", "share": "Share", "intensity": "Intensity", "rank": "Ranking", "trend": "Monthly trend", "breakdown": "Breakdown"}


def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _month(rp) -> str | None:
    try:
        return f"{int(rp['year']):04d}-{int(rp['month']):02d}"
    except (KeyError, TypeError, ValueError):
        return None


def _env_value(dataset: str, r: dict) -> tuple[float | None, str | None, str]:
    """(value, unit, kind) as stored; kind separates things that must never be added together."""
    fv, sub = r.get("field_values") or {}, r.get("subcategory") or ""
    if dataset == "energy":
        return _num(fv.get("quantity")), fv.get("quantity_unit"), "energy"
    if dataset == "water":
        key = "total_quantity_of_water_recycled" if sub.lower().startswith("recycl") and "total_quantity_of_water_recycled" in fv else "quantity"
        return _num(fv.get(key)), fv.get(f"{key}_unit") or fv.get("quantity_unit"), sub or "water"
    flow = next((v for k, v in FLOWS.items() if sub.lower().startswith(k)), "waste")
    if _num(fv.get("quantity")) is not None:
        return _num(fv.get("quantity")), fv.get("quantity_unit"), flow
    parts = [(_num(fv.get(f)), fv.get(f"{f}_unit") or fv.get("quantity_unit")) for f in WASTE_FIELDS.get(flow, ())]
    parts = [p for p in parts if p[0] is not None]
    units = {u for _, u in parts}
    return (sum(v for v, _ in parts), units.pop(), flow) if parts and len(units) == 1 else (None, None, flow)


ACTIVITY_KEY = re.compile(r"^(qty|activity_value|spent_value|spend|distance)", re.I)
NOT_ACTIVITY = re.compile(r"(density|^cv|emission_factor|^ef_|gwp)", re.I)
DIMENSIONS = (("mass", "mass", "tonnes", "by weight"), ("volume", "water", "kL", "by volume"), ("energy", "energy", "MWh", "as energy"))
LITRE = {"l": "litres", "ltr": "litres", "ltrs": "litres"}


def factor(kind: str, unit: str):
    """Factor to the canonical unit of the shared units table. Plain L is read as litres."""
    return pu.unit_factor(kind, LITRE.get(unit.strip().lower(), unit))


def _activity_row(r: dict, base: dict) -> tuple[dict | None, str]:
    """The quantity a record was calculated from (litres, kg, kWh, rupees spent...) in a canonical unit. Different dimensions of one source are never added."""
    field = next(((k, v) for k, v in (r.get("dynamic_field_values") or {}).items() if ACTIVITY_KEY.match(k) and not NOT_ACTIVITY.search(k) and isinstance(v, dict) and _num(v.get("value")) is not None), None)
    if not field:
        return None, "no activity quantity"
    value, unit = float(field[1]["value"]), (field[1].get("unit") or "").strip()
    if not unit:
        return None, "no unit stored"
    code = re.search(r"(?:^|_)(inr|usd|eur|gbp|aed|jpy|cny)$", unit.lower())
    if code or unit.lower() in ("₹", "rs", "rupees"):
        cur = code.group(1).upper() if code else "INR"
        return {**base, "kind": f"spend ({cur})", "what": f"spend ({cur})", "unit": cur, "value": value}, ""
    for dim, pk, canon, words in DIMENSIONS:
        if (f := factor(pk, unit)) is not None:
            return {**base, "kind": f"quantity {words}", "what": f"quantity {words}", "unit": canon, "value": value * f / (factor("energy", "MWh") if dim == "energy" else 1)}, ""
    return None, f"unit not recognised ({unit})"


async def fetch(org_id: str, q: dict, months: set | None, whole: bool = False) -> dict:
    """Records that match the plan: rows in the canonical unit, reasons for records left out, and the count of records not yet approved."""
    db, ds = OrgDB(org_id), q["dataset"]
    frows = [f async for f in db.find("facilities", None, {"id": 1, "name": 1, "reporting_frequency": 1})]
    facs, freq = {f["id"]: f["name"] for f in frows}, {f["id"]: f.get("reporting_frequency") for f in frows}
    want_fac = [] if whole else [e["id"] for e in q["facilities"]]
    names = [] if whole else [e["name"] for e in q["sources"]]
    split = ds == "energy" and any(e["name"] in SPLIT for e in q["sources"])      # renewable and non-renewable energy, split the way the dashboards split it
    virtual = {n for n in names if n in SPLIT}
    names = [n for n in names if n not in SPLIT]
    rows, excluded, drafts = [], Counter(), 0
    if ds == "ghg":
        query: dict = {"is_deleted": {"$ne": True}}
        if months is not None:
            query["reporting_period"] = {"$in": sorted(months)}
        if want_fac:
            query["facility_id"] = {"$in": want_fac}
        if q["scopes"] and not whole:
            query["scope"] = {"$in": [s.lower().replace(" ", "") for s in q["scopes"]]}
        fuels = [e["name"] for e in q["sources"] if e["kind"] == "fuel"] if not whole else []
        cats = [e["name"] for e in q["sources"] if e["kind"] == "category"] if not whole else []
        ands = ([{"$or": [{"fuel_type": {"$in": fuels}}, {"sub_category": {"$in": fuels}}]}] if fuels else []) + ([{"category": {"$in": cats}}] if cats else [])
        if ands:
            query["$and"] = ands
        async for r in db.find("emission_records", query):
            if r.get("approval_status") not in FINAL_EMISSION:
                drafts += 1
                if not q.get("include_drafts"):
                    continue
            base = {"id": r["id"], "month": r["reporting_period"], "facility": facs.get(r.get("facility_id"), "Unknown facility"), "fid": r.get("facility_id"), "source": r.get("fuel_type") or r.get("sub_category") or r.get("category"),
                    "category": r.get("category"), "scope": f"Scope {r['scope'][-1]}" if str(r.get("scope", "")).startswith("scope") else str(r.get("scope"))}
            if q.get("measure") == "activity":
                row, why = _activity_row(r, base)
                rows.append(row) if row else excluded.update([why])
            elif _num(r.get("total_emissions")) is None:
                excluded["no emission value"] += 1
            else:
                rows.append({**base, "kind": "ghg", "value": float(r["total_emissions"])})
        return {"rows": rows, "excluded": excluded, "drafts": drafts, "facs": facs, "freq": freq}
    query = {"is_current": {"$ne": False}, "category": ENV[ds]}
    if names:
        query["subcategory"] = {"$in": names}
    async for r in db.find("environment_records", query):
        month = _month(r.get("reporting_period"))
        if months is not None and month not in months and month is not None:
            continue
        if want_fac and r.get("facility_id") not in want_fac:
            excluded["organisation-level record, no facility"] += 1 if not r.get("facility_id") else 0
            continue
        if r.get("status") not in FINAL_ENV:
            drafts += 1
            if not q.get("include_drafts"):
                continue
        if month is None:
            excluded["no month"] += 1
            continue
        if split:
            en = record_energy(r)
            if not en or not en["total"]:
                excluded["not energy used within the organisation"] += 1
                continue
            for label, v in (("Renewable energy", en["renewable"]), ("Non-renewable energy", en["total"] - en["renewable"])):
                if whole or label in virtual:
                    rows.append({"id": r["id"], "month": month, "facility": facs.get(r.get("facility_id"), "Organisation level"), "fid": r.get("facility_id"), "source": label,
                                 "category": r.get("category"), "scope": None, "kind": "energy", "value": v})
            continue
        value, unit, kind = _env_value(ds, r)
        if value is None:
            excluded["no value"] += 1
        elif not unit:
            excluded["no unit stored"] += 1
        elif (f := factor(UNIT_KIND[ds], unit)) is None:
            excluded[f"unit not recognised ({unit})"] += 1
        else:
            rows.append({"id": r["id"], "month": month, "facility": facs.get(r.get("facility_id"), "Organisation level"), "fid": r.get("facility_id"), "source": r.get("subcategory"),
                         "category": r.get("category"), "scope": None, "kind": kind, "value": value * f})
    return {"rows": rows, "excluded": excluded, "drafts": drafts, "facs": facs, "freq": freq}


def _item(name: str, label: str, value, unit: str, period: str = "", entity: str = "", why: str = "") -> dict:
    return {"name": name, "label": label, "value": value, "unit": unit, "period": period, "entity": entity, "unavailable": why}


def _total(rows: list[dict]) -> float:
    return sum(r["value"] for r in rows)


def _key(group: str, r: dict) -> str:
    return {"facility": r["facility"], "source": r["source"], "scope": r["scope"], "category": r["category"], "month": r["month"]}.get(group) or "Not stated"


def _calc(q: dict, op: str, by: dict, unit: str, what: str, sfx: str, whole_rows: list[dict], base_text: str = "") -> list[dict]:
    """The figures for one kind of quantity. `by` has the rows of each period label."""
    items, labels = [], list(by)
    if op in ("difference", "percent_change") and len(labels) == 2:
        if not by[labels[0]] or not by[labels[1]]:
            empty = [l for l in labels if not by[l]]
            why = f"there is no approved data for {' or '.join(empty)}"
            return [_item("a" + sfx, f"{what}, earlier period", _total(by[labels[0]]) if by[labels[0]] else None, unit, labels[0], why="" if by[labels[0]] else why),
                    _item("b" + sfx, f"{what}, later period", _total(by[labels[1]]) if by[labels[1]] else None, unit, labels[1], why="" if by[labels[1]] else why),
                    _item("diff" + sfx, f"Change in {what}", None, unit, f"{labels[0]} to {labels[1]}", why=why), _item("pct" + sfx, f"Percentage change in {what}", None, "%", f"{labels[0]} to {labels[1]}", why=why)]
        a, b = _total(by[labels[0]]), _total(by[labels[1]])
        items = [_item("a" + sfx, f"{what}, earlier period", a, unit, labels[0]), _item("b" + sfx, f"{what}, later period", b, unit, labels[1]), _item("diff" + sfx, f"Change in {what}", b - a, unit, f"{labels[0]} to {labels[1]}")]
        items.append(_item("pct" + sfx, f"Percentage change in {what}", (b - a) / a * 100 if a else None, "%", f"{labels[0]} to {labels[1]}", why="" if a else "the earlier period total is zero"))
        return items
    for label, rows in by.items():
        group = q["group_by"]
        if op == "share":
            part, whole = _total(rows), _total(whole_rows)
            items += [_item("part" + sfx, f"{what}, selected", part, unit, label), _item("whole" + sfx, f"{what}, share base ({base_text})", whole, unit, label),
                      _item("share" + sfx, f"Share of {what}", part / whole * 100 if whole and part <= whole * 1.000001 else None, "%", label,
                            why="" if whole and part <= whole * 1.000001 else "the total is zero" if not whole else "the selected part is larger than its base, so a share cannot be calculated")]
        elif op == "trend" and group == "month" and len(q["facilities"]) >= 2:
            for e in q["facilities"]:
                sums = defaultdict(float)
                for r in (x for x in rows if x["fid"] == e["id"]):
                    sums[r["month"]] += r["value"]
                items += [_item(f"m{i}_{e['id'][:6]}{sfx}", f"{what} — {e['name']}", v, unit, label, pretty(k)) for i, (k, v) in enumerate(sorted(sums.items()), 1)]
            items.append(_item("total" + sfx, f"Total {what}", _total(rows), unit, label))
        elif op in ("rank", "breakdown", "trend") and group != "none":
            sums = defaultdict(float)
            for r in rows:
                sums[_key(group, r)] += r["value"]
            order = sorted(sums.items(), key=(lambda kv: kv[0]) if op == "trend" else (lambda kv: -kv[1]))
            if op == "rank":
                order = order[: q["top_n"] or 5]
            pre = {"rank": "r", "trend": "m"}.get(op, "g")
            items += [_item(f"{pre}{i}{sfx}", what, v, unit, label, pretty(k)) for i, (k, v) in enumerate(order, 1)]
            items.append(_item("total" + sfx, f"Total {what}", _total(rows), unit, label))
        elif op == "average":
            n = len({r["month"] for r in rows})
            items += [_item("avg" + sfx, f"Monthly average {what}", _total(rows) / n if n else None, unit, label, why="" if n else "no months with data"), _item("avg_months" + sfx, "Months with data", n, "months", label)]
        else:
            items.append(_item("total" + sfx, f"Total {what}", _total(rows), unit, label))
    return items


def _subject(q: dict, what: str) -> str:
    """The quantity with every filter named, so the text never says 'total emissions' for 'Scope 1 at Fac2'."""
    names = ", ".join(e["name"] for e in q["sources"]) if q["dataset"] == "ghg" and q.get("measure") != "activity" else ""
    head = " ".join(x for x in (" and ".join(q["scopes"]), names, what) if x)
    return head + (f" at {' and '.join(e['name'] for e in q['facilities'])}" if q["facilities"] else "")


def _pivot(q: dict, rows: list[dict], unit: str, what: str) -> dict:
    """Two groupings in one table: rows are the first grouping, columns the second (the biggest six, the rest as Others)."""
    cells, tot = defaultdict(float), defaultdict(float)
    for r in rows:
        a, b = _key(q["group_by"], r), _key(q["group_by2"], r)
        cells[(a, b)] += r["value"]
        tot[b] += r["value"]
    top = sorted(tot) if q["group_by2"] == "month" else sorted(tot, key=lambda k: -tot[k])
    ys = top if q["group_by2"] == "month" else top[:6] + (["Others"] if len(top) > 6 else [])
    grid: dict = defaultdict(lambda: defaultdict(float))
    for (a, b), v in cells.items():
        grid[a][b if b in ys else "Others"] += v
    xs = sorted(grid) if q["group_by"] == "month" else sorted(grid, key=lambda k: -sum(grid[k].values()))
    if q["group_by"] != "month" and len(xs) > 10:
        rest = xs[10:]
        grid["Others"] = {b: sum(grid[a].get(b, 0) for a in rest) for b in ys}
        xs = [*xs[:10], "Others"]
    return {"x": q["group_by"], "y": q["group_by2"], "xs": xs, "ys": ys, "grid": {a: dict(g) for a, g in grid.items()}, "unit": unit, "what": what}


def _line(q: dict) -> str:
    who = ", ".join(e["name"] for e in q["facilities"]) or "All facilities"
    src = ", ".join(e["name"] for e in q["sources"]) or {"ghg": "All emission sources", "energy": "All energy", "water": "All water", "waste": "All waste"}[q["dataset"]]
    when = " and ".join(f"{p['label']} ({p['text']})" if p["months"] else p["label"] for p in q["periods"])
    scope = (", ".join(q["scopes"]) + " · ") if q["scopes"] else ""
    return " · ".join([src, who, scope + when, ("Quantity used · " if q.get("measure") == "activity" else "") + OP_WORDS[q["operation"]] + (f" by {q['group_by']}" if q["group_by"] not in ("none", "month") else "") + (f" and {q['group_by2']}" if q.get("group_by2", "none") != "none" else ""), q.get("display_unit") or CANON[q["dataset"]], "Approved and draft records" if q.get("include_drafts") else "Approved records"])


def _mult(frm: str, to: str) -> float | None:
    """The number that turns a value in `frm` into `to`, from the units table."""
    kind = checks.UNIT_KIND.get(frm)
    a, b = (pu.unit_factor(kind, frm), pu.unit_factor(kind, to)) if kind and kind != "percent" else (None, None)
    return a / b if a and b else None


def _convert(items: list[dict], unit: str) -> None:
    """Items in the unit the user asked for, when the units table can convert them."""
    want = checks.unit_name(unit)
    for i in items:
        m = _mult(i["unit"], want)
        if m and i["value"] is not None:
            i["value"], i["unit"] = i["value"] * m, want


async def run(org_id: str, q: dict, today: date) -> dict:
    """Records, figures, coverage and the counts of records left out, for one planned query."""
    ds, unit = q["dataset"], CANON[q["dataset"]]
    q["display_unit"] = unit
    out = {"query": q, "interpretation": _line(q), "items": [], "lines": [], "warnings": [], "verdict": "", "record_ids": [], "records": [], "no_data": False, "unavailable": ""}
    allm = None if any(p["months"] is None for p in q["periods"]) else {m for p in q["periods"] for m in p["months"]}
    got = await fetch(org_id, q, allm)
    if q["operation"] == "intensity" and q.get("measure") == "activity":
        out["unavailable"] = "An intensity is calculated for emissions only, not for a quantity."
        return out
    if q["operation"] == "intensity":
        return await _intensity(org_id, q, out, got, unit)
    rows = got["rows"]
    cover, warns, future = checks.coverage(q, rows, today)
    whole, base_text = {"rows": []}, ""
    if q["operation"] == "share":
        if q.get("share_of"):
            wq = {**q, "facilities": [e for e in q["share_of"] if e["kind"] == "facility"], "sources": [e for e in q["share_of"] if e["kind"] != "facility"], "scopes": []}
            whole, base_text = await fetch(org_id, wq, allm), ", ".join(e["name"] for e in q["share_of"])
            inside = {r["id"] for r in whole["rows"]}
            rows = [r for r in rows if r["id"] in inside]      # the selected part is counted only inside its base
            cover, warns, future = checks.coverage(q, rows, today)
        else:
            whole, base_text = await fetch(org_id, q, allm, True), f"all {ds} data of every facility and source"
    out["record_ids"] = [r["id"] for r in rows]
    out["records"] = [{"id": r["id"], "col": "emission" if ds == "ghg" else "environment", "month": r["month"], "facility": r.get("facility"), "source": r.get("source"), "value": r["value"], "unit": r.get("unit") or unit,
                       "link": (f"/ghg/scope{r['scope'][-1]}" if str(r.get("scope") or "").startswith("Scope ") else "/ghg") + f"?edit={r['id']}" if ds == "ghg" else f"{LINK[ds]}?record={r['id']}"} for r in rows][:300]
    if not rows:
        out["no_data"] = True
        out["unavailable"] = future or (f"No approved records for {' and '.join(p['label'] for p in q['periods'])}: " + await checks.gap(org_id, q, got, fetch))
    else:
        kinds = sorted({r["kind"] for r in rows})
        for i, kind in enumerate(kinds):
            kr = [r for r in rows if r["kind"] == kind]
            by = {p["label"]: [r for r in kr if p["months"] is None or r["month"] in p["months"]] for p in q["periods"]}
            what = kr[0].get("what") or (f"{ds} {kind.lower()}" if ds in ("water", "waste") else {"ghg": "emissions", "energy": "energy"}[ds])
            srcs = sorted({r["source"] for r in kr if r.get("source")})
            if ds == "ghg" and q.get("measure") == "activity" and 0 < len(srcs) <= 2:
                what = f"{' and '.join(srcs)} {what}"
            what = _subject(q, what)
            out["items"] += _calc(q, q["operation"], by, kr[0].get("unit") or unit, what, "" if len(kinds) == 1 else f"_k{i + 1}", [r for r in whole["rows"] if r["kind"] == kind], base_text)
            if len(srcs) > 1:
                out["lines"].append(f"Sources counted in the {what}: {', '.join(srcs[:-1])} and {srcs[-1]}.")
            if q["operation"] == "average":
                used = sorted({r["month"] for r in kr})
                out.setdefault("say", []).append(f"The monthly average divides the total by {len(used)} {'month' if len(used) == 1 else 'months'} with data ({', '.join(pretty(m) for m in used)}). Months without data are left out, not counted as zero.")
            if q.get("group_by2", "none") != "none" and len(kinds) == 1:
                out["pivot"] = _pivot(q, kr, unit if not kr[0].get("unit") else kr[0]["unit"], what)
            m = _mult(kr[0].get("unit") or unit, checks.unit_name(q["unit"])) if q.get("unit") else None
            out["lines"] += checks.outliers([{**r, "value": r["value"] * m} for r in kr] if m else kr, checks.unit_name(q["unit"]) if m else kr[0].get("unit") or unit)
        months = sorted({r["month"] for r in rows})
        names = [pretty(m) for m in months]
        span = ", ".join(names[:-1]) + " and " + names[-1] if len(names) > 1 and len(names) <= 6 else names[0] if len(names) == 1 else f"{names[0]} to {names[-1]} ({len(names)} months)"
        out["lines"].insert(0, f"Based on {len(rows)} {'record' if len(rows) == 1 else 'records'} for {span}.")
        if len(kinds) > 1:
            out["lines"].append("These are different kinds of quantity and cannot be converted into one unit, so they are shown separately: " + ", ".join(kinds) + ".")
        if base_text:
            out["lines"].append(f"Share base: {base_text}.")
    if q.get("unit"):
        _convert(out["items"], q["unit"])
        _convert(out["records"], q["unit"])
        p = out.get("pivot")
        m = _mult(p["unit"], checks.unit_name(q["unit"])) if p else None
        if m:
            p["grid"] = {a: {b: v * m for b, v in g.items()} for a, g in p["grid"].items()}
            p["unit"] = checks.unit_name(q["unit"])
        left = sorted({i["unit"] for i in out["items"] if i["unit"] not in ("%", "months", checks.unit_name(q["unit"]))})
        if left:
            out["lines"].append(f"Shown in {', '.join(left)}: {checks.unit_name(q['unit'])} cannot be converted for this quantity.")
    shown = sorted({i["unit"] for i in out["items"] if i["unit"] not in ("%", "months")})
    if shown:
        q["display_unit"] = ", ".join(shown)
        out["interpretation"] = _line(q)
    out["lines"] += cover
    if q["operation"] in ("difference", "percent_change") and warns:
        out["warnings"] = warns
        out["no_verdict"] = True
        for i in out["items"]:
            if i["name"].startswith(("diff", "pct")):
                i["value"], i["unavailable"] = None, "the periods are not comparable, so no change is given"
    out["gap_notes"] = checks.trend_gaps(rows, q, today)
    if q["operation"] == "trend" or (q.get("group_by") == "month" and q["operation"] == "breakdown"):
        out["warnings"] += out["gap_notes"]
    out["verdict"] = checks.verdict(q, out["items"]) if q.get("stated_value") is not None and out["items"] else (
        f"The figure you stated ({fmt(q['stated_value'], checks.unit_name(q.get('stated_unit') or ''))}) cannot be checked: no approved data was found for this question." if q.get("stated_value") is not None else "")
    withfac = {r["fid"] for r in rows if r["fid"]}
    if withfac and not q["facilities"]:
        gone = sorted(n for i, n in got["facs"].items() if i not in withfac)
        if gone:
            out["lines"].append("No data for: " + ", ".join(gone) + ".")
    if any(r["scope"] == "Scope 2" for r in rows):
        out["lines"].append("Scope 2 is shown as stored. SustainRepo does not record whether it is location-based or market-based.")
    if allm is not None:
        expected = sorted(m for m in allm if m < checks.current(today))
        for fid in sorted(withfac):
            if got["freq"].get(fid) == "monthly":
                gone = [m for m in expected if m not in {r["month"] for r in rows if r["fid"] == fid}]
                if gone:
                    out["lines"].append(f"{got['facs'][fid]} reports monthly but has no entry for: {', '.join(pretty(m) for m in gone[:4])}{' and more' if len(gone) > 4 else ''}.")
    cut = sum(got["excluded"].values())
    if cut:
        out["lines"].append(f"{cut} records excluded: " + ", ".join(f"{k} ({v})" for k, v in got["excluded"].items() if v) + ".")
    if got["drafts"]:
        out["lines"].append(f"{got['drafts']} records not yet approved are {'included' if q.get('include_drafts') else 'not included'}.")
    return out


async def _denominator(org_id: str, per: str, label: str) -> tuple[float | None, str, str]:
    """(value, unit, reason it is not available) for the same reporting year, held for the whole organisation."""
    db = OrgDB(org_id)
    if per == "turnover":
        d = await db.find_one("organization_financials", {"reporting_year": label})
        if not d or not d.get("turnover"):
            return None, "", f"no turnover is saved for {label}"
        if (d.get("currency") or "INR") != "INR":
            return None, "", f"turnover is saved in {d.get('currency')}, not rupees"
        try:
            return float(d["turnover"]) / 1e7, "₹ crore", ""
        except ValueError:
            return None, "", "the saved turnover is not a number"
    r = await db.find_one("social_records", {"category": "Employees/Worker", "subcategory": "Employee Diversity", "is_current": {"$ne": False}, "status": {"$in": sorted(FINAL_ENV)}, "reporting_period.financial_year": label})
    v = _num(((r or {}).get("field_values") or {}).get("no_of_employees"))
    return (v, "employees", "") if v else (None, "", f"no employee count is saved for {label}")


async def _intensity(org_id: str, q: dict, out: dict, got: dict, unit: str) -> dict:
    """Amount per turnover or per employee. Same reporting year, same boundary (whole organisation) and same record status on both sides, or no figure."""
    p = q["periods"][0] if len(q["periods"]) == 1 else None
    if not p or p["type"] != "fy" or not p["label"].startswith("FY "):
        out["unavailable"] = "An intensity needs exactly one financial year, because turnover and employee counts are saved for a whole financial year."
    elif q["facilities"]:
        out["unavailable"] = "Turnover and employee counts are saved for the whole organisation, so an intensity for one facility cannot be calculated."
    elif not got["rows"]:
        out["no_data"] = True
    else:
        den, dunit, why = await _denominator(org_id, q["per"], p["label"])
        if den is None or den == 0:
            out["unavailable"] = f"The intensity cannot be calculated: {why or 'the saved figure is zero'}."
        else:
            for kind in sorted({r["kind"] for r in got["rows"]}):
                total = _total([r for r in got["rows"] if r["kind"] == kind])
                tag = f" ({kind})" if q["dataset"] in ("water", "waste") else ""
                sfx = "" if tag == "" else "_" + "".join(c for c in kind.lower() if c.isalnum())
                out["items"] += [_item("amount" + sfx, f"Amount{tag}", total, unit, p["label"]), _item("per" + sfx, f"{'Turnover' if q['per'] == 'turnover' else 'Employees'}", den, dunit, p["label"]),
                                 _item("intensity" + sfx, f"Intensity{tag}", total / den, f"{unit} per {dunit.replace('₹ crore', '₹ crore turnover') if q['per'] == 'turnover' else 'employee'}", p["label"])]
            out["lines"].append("Amount: all facilities. " + ("Turnover: whole organisation, as saved in Organization Details (INR)." if q["per"] == "turnover" else "Employees: whole organisation, from the saved Employee Diversity record.") + " Same reporting year.")
    out["record_ids"] = [r["id"] for r in got["rows"]]
    cut = sum(got["excluded"].values())
    if cut:
        out["lines"].append(f"{cut} records excluded: " + ", ".join(f"{k} ({v})" for k, v in got["excluded"].items() if v) + ".")
    if got["drafts"]:
        out["lines"].append(f"{got['drafts']} records not yet approved are {'included' if q.get('include_drafts') else 'not included'}.")
    return out
