"""Finds the records for a checked plan, converts their units, and calculates every figure in code."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date

from ...peers import units as pu
from ..scoped import OrgDB
from .plan import ENV

CANON = {"ghg": "tCO2e", "energy": "GJ", "water": "kL", "waste": "tonnes"}
UNIT_KIND = {"energy": "energy", "water": "water", "waste": "mass"}
FINAL_EMISSION = {None, "not_required", "approved"}
FINAL_ENV = {"completed", "approved"}
FLOWS = {"generated": "generated", "recovered": "recovered", "disposal": "disposed"}
WASTE_FIELDS = {"generated": ("hazardous_waste_generated", "non_hazardous_waste_generated"), "recovered": ("hazardous_waste_recovered", "non_hazardous_waste_recovered"),
                "disposed": ("hazardous_waste_disposed", "non_hazardous_waste_disposed")}
LINK = {"ghg": "/environment/ghg/logs", "energy": "/environment", "water": "/environment", "waste": "/environment"}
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


async def fetch(org_id: str, q: dict, months: set | None, whole: bool = False) -> dict:
    """Records that match the plan: rows in the canonical unit, reasons for records left out, and the count of records not yet approved."""
    db, ds = OrgDB(org_id), q["dataset"]
    facs = {f["id"]: f["name"] async for f in db.find("facilities", None, {"id": 1, "name": 1})}
    want_fac = [] if whole else [e["id"] for e in q["facilities"]]
    names = [] if whole else [e["name"] for e in q["sources"]]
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
            elif _num(r.get("total_emissions")) is None:
                excluded["no emission value"] += 1
            else:
                rows.append({"id": r["id"], "month": r["reporting_period"], "facility": facs.get(r.get("facility_id"), "Unknown facility"), "fid": r.get("facility_id"),
                             "source": r.get("fuel_type") or r.get("sub_category") or r.get("category"), "category": r.get("category"),
                             "scope": f"Scope {r['scope'][-1]}" if str(r.get("scope", "")).startswith("scope") else str(r.get("scope")), "kind": "ghg", "value": float(r["total_emissions"])})
        return {"rows": rows, "excluded": excluded, "drafts": drafts, "facs": facs}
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
            continue
        if month is None:
            excluded["no month"] += 1
            continue
        value, unit, kind = _env_value(ds, r)
        if value is None:
            excluded["no value"] += 1
        elif not unit:
            excluded["no unit stored"] += 1
        elif (f := pu.unit_factor(UNIT_KIND[ds], unit)) is None:
            excluded[f"unit not recognised ({unit})"] += 1
        else:
            rows.append({"id": r["id"], "month": month, "facility": facs.get(r.get("facility_id"), "Organisation level"), "fid": r.get("facility_id"), "source": r.get("subcategory"),
                         "category": r.get("category"), "scope": None, "kind": kind, "value": value * f})
    return {"rows": rows, "excluded": excluded, "drafts": drafts, "facs": facs}


def fmt(value: float, unit: str) -> str:
    """Indian digit groups (1,23,456), fixed rounding for each unit, no exponent."""
    digits = 1 if unit == "%" else 0 if unit in ("months", "records") else 4 if 0 < abs(value) < 1 else 2
    s = f"{abs(value):.{digits}f}"
    whole, _, frac = s.partition(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        head = ",".join([head[max(i - 2, 0):i] for i in range(len(head), 0, -2)][::-1])
        whole = f"{head},{tail}"
    frac = frac.rstrip("0")
    return f"{'-' if value < 0 and (whole.strip('0,') or frac) else ''}{whole}{'.' + frac if frac else ''}{'' if unit in ('', '%') else ' '}{unit}".replace(" %", "%")


def _item(name: str, label: str, value, unit: str, period: str = "", entity: str = "", why: str = "") -> dict:
    return {"name": name, "label": label, "value": value, "unit": unit, "period": period, "entity": entity, "unavailable": why}


def _total(rows: list[dict]) -> float:
    return sum(r["value"] for r in rows)


def _key(group: str, r: dict) -> str:
    return {"facility": r["facility"], "source": r["source"], "scope": r["scope"], "category": r["category"], "month": r["month"]}.get(group) or "Not stated"


def _calc(q: dict, op: str, by: dict, unit: str, what: str, sfx: str, whole_rows: list[dict]) -> list[dict]:
    """The figures for one kind of quantity. `by` has the rows of each period label."""
    items, labels = [], list(by)
    if op in ("difference", "percent_change") and len(labels) == 2:
        a, b = _total(by[labels[0]]), _total(by[labels[1]])
        items = [_item("a" + sfx, f"{what}, earlier period", a, unit, labels[0]), _item("b" + sfx, f"{what}, later period", b, unit, labels[1]), _item("diff" + sfx, f"Change in {what}", b - a, unit, f"{labels[0]} to {labels[1]}")]
        items.append(_item("pct" + sfx, f"Percentage change in {what}", (b - a) / a * 100 if a else None, "%", f"{labels[0]} to {labels[1]}", why="" if a else "the earlier period total is zero"))
        return items
    for label, rows in by.items():
        group = q["group_by"]
        if op == "share":
            part, whole = _total(rows), _total(whole_rows)
            items += [_item("part" + sfx, f"{what}, selected", part, unit, label), _item("whole" + sfx, f"{what}, all", whole, unit, label),
                      _item("share" + sfx, f"Share of {what}", part / whole * 100 if whole else None, "%", label, why="" if whole else "the total is zero")]
        elif op in ("rank", "breakdown", "trend") and group != "none":
            sums = defaultdict(float)
            for r in rows:
                sums[_key(group, r)] += r["value"]
            order = sorted(sums.items(), key=(lambda kv: kv[0]) if op == "trend" else (lambda kv: -kv[1]))
            if op == "rank":
                order = order[: q["top_n"] or 5]
            pre = {"rank": "r", "trend": "m"}.get(op, "g")
            items += [_item(f"{pre}{i}{sfx}", what, v, unit, label, k) for i, (k, v) in enumerate(order, 1)]
            items.append(_item("total" + sfx, f"Total {what}", _total(rows), unit, label))
        elif op == "average":
            n = len({r["month"] for r in rows})
            items += [_item("avg" + sfx, f"Monthly average {what}", _total(rows) / n if n else None, unit, label, why="" if n else "no months with data"), _item("avg_months" + sfx, "Months with data", n, "months", label)]
        else:
            items.append(_item("total" + sfx, f"Total {what}", _total(rows), unit, label))
    return items


def _line(q: dict) -> str:
    who = ", ".join(e["name"] for e in q["facilities"]) or "All facilities"
    src = ", ".join(e["name"] for e in q["sources"]) or {"ghg": "All emission sources", "energy": "All energy", "water": "All water", "waste": "All waste"}[q["dataset"]]
    when = " and ".join(f"{p['label']} ({p['text']})" if p["months"] else p["label"] for p in q["periods"])
    scope = (", ".join(q["scopes"]) + " · ") if q["scopes"] else ""
    return " · ".join([src, who, scope + when, OP_WORDS[q["operation"]] + (f" by {q['group_by']}" if q["group_by"] not in ("none", "month") else ""), CANON[q["dataset"]], "Approved records"])


async def run(org_id: str, q: dict, today: date) -> dict:
    """Records, figures, coverage and the counts of records left out, for one planned query."""
    ds, unit = q["dataset"], CANON[q["dataset"]]
    out = {"query": q, "interpretation": _line(q), "items": [], "lines": [], "record_ids": [], "no_data": False, "unavailable": ""}
    if q["operation"] == "intensity":
        out["unavailable"] = "Intensity needs the same-period, same-site turnover or employee count. That calculation is not available yet."
        return out
    allm = None if any(p["months"] is None for p in q["periods"]) else {m for p in q["periods"] for m in p["months"]}
    got = await fetch(org_id, q, allm)
    whole = await fetch(org_id, q, allm, True) if q["operation"] == "share" else {"rows": []}
    rows = got["rows"]
    out["record_ids"] = [r["id"] for r in rows]
    if not rows:
        out["no_data"] = True
    else:
        kinds = sorted({r["kind"] for r in rows})
        for i, kind in enumerate(kinds):
            kr = [r for r in rows if r["kind"] == kind]
            by = {p["label"]: [r for r in kr if p["months"] is None or r["month"] in p["months"]] for p in q["periods"]}
            what = f"{ds} ({kind})" if ds in ("water", "waste") else {"ghg": "emissions", "energy": "energy"}[ds]
            out["items"] += _calc(q, q["operation"], by, unit, what, "" if len(kinds) == 1 else f"_k{i + 1}", [r for r in whole["rows"] if r["kind"] == kind])
        if len(kinds) > 1:
            out["lines"].append("These are different kinds of quantity, so they are shown separately and never added together: " + ", ".join(kinds) + ".")
    if allm is not None:
        expected = sorted(m for m in allm if m <= f"{today.year:04d}-{today.month:02d}")
        have = {r["month"] for r in rows}
        if expected:
            out["lines"].append(f"Data covers {len(have & set(expected))} of {len(expected)} months in the period.")
    withfac = {r["fid"] for r in rows if r["fid"]}
    if withfac and not q["facilities"]:
        gone = sorted(n for i, n in got["facs"].items() if i not in withfac)
        if gone:
            out["lines"].append("No data for: " + ", ".join(gone) + ".")
    cut = sum(got["excluded"].values())
    if cut:
        out["lines"].append(f"{cut} records excluded: " + ", ".join(f"{k} ({v})" for k, v in got["excluded"].items() if v) + ".")
    if got["drafts"]:
        out["lines"].append(f"{got['drafts']} records not yet approved are not included.")
    return out
