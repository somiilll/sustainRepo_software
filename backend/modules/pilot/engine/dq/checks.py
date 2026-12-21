"""Checks in code on the figures of one query: period coverage, odd values, a figure the user stated, and why data is missing."""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date

from ...peers import units as pu
from .fmt import fmt, pretty

UNIT_KIND = {"tonnes": "mass", "kg": "mass", "kL": "water", "MWh": "energy", "GJ": "energy", "tCO2e": "ghg", "%": "percent"}
MAIN = {"sum": "total", "average": "avg", "difference": "diff", "percent_change": "pct", "share": "share", "intensity": "intensity"}
LITRES = {"l": "Litres", "ltr": "Litres", "ltrs": "Litres", "litre": "Litres", "litres": "Litres"}


def unit_name(unit: str) -> str:
    return LITRES.get((unit or "").strip().lower(), (unit or "").strip())


def current(today: date) -> str:
    return f"{today.year:04d}-{today.month:02d}"


def coverage(q: dict, rows: list[dict], today: date) -> tuple[list[str], list[str], str]:
    """(one line per period, warnings about incomplete periods, the reason when a period is entirely in the future)."""
    cur, have = current(today), {r["month"] for r in rows}
    lines, warns, future = [], [], ""
    for p in q["periods"]:
        months = p["months"]
        if months is None:
            continue
        done, now, later = [m for m in months if m < cur], cur in months, [m for m in months if m > cur]
        if not done and not now:
            future = f"{p['label']} is in the future: it begins in {pretty(months[0])}, so there is no data to report yet."
            lines.append(future)
            warns.append(future)
            continue
        miss = [m for m in done if m not in have]
        notes = []
        if miss and len(miss) == len(done):
            notes.append("no data in any month")
        elif miss:
            notes.append("no data for " + ", ".join(pretty(m) for m in miss[:6]) + (" and more" if len(miss) > 6 else ""))
        if now:
            notes.append(f"{pretty(cur)} is still in progress and its data is {'included' if cur in have else 'not included'}")
        if later:
            notes.append(f"{len(later)} later {'month has' if len(later) == 1 else 'months have'} not started")
        lines.append(f"{p['label']}: {len(done) - len(miss)} of {len(done)} completed months have data" + ("; " + "; ".join(notes) if notes else "") + ".")
        if notes:
            warns.append(f"{p['label']} is incomplete ({'; '.join(notes)}).")
    return lines, warns, future


def outliers(rows: list[dict], unit: str) -> list[str]:
    """Records far above the rest of the same source. They are flagged and never changed or removed."""
    groups: dict = defaultdict(list)
    for r in rows:
        groups[(r["kind"], r.get("source"))].append(r)
    out = []
    for (_, source), g in groups.items():
        vals = [r["value"] for r in g]
        total, med = sum(vals), statistics.median(vals)
        if len(g) < 4 or total <= 0:
            continue
        for r in g:
            if r["value"] > 0 and med > 0 and r["value"] > 5 * med and r["value"] / total >= 0.5:
                out.append(f"Check this value: {source or 'a record'} in {pretty(r['month'])}{' at ' + r['facility'] if r.get('facility') else ''} is {fmt(r['value'], unit)}, "
                           f"{round(r['value'] / total * 100)}% of the total for this source and {round(r['value'] / med)} times a typical record. It is included as entered.")
    return out[:3]


def verdict(q: dict, items: list[dict]) -> str:
    """Whether a figure stated in the question matches the calculated one, with the reason when it cannot be checked."""
    stated, su = q.get("stated_value"), unit_name(q.get("stated_unit") or "")
    if stated is None:
        return ""
    main = next((i for i in items if i["name"].startswith(MAIN.get(q["operation"], "total")) and i["value"] is not None), None)
    shown = fmt(stated, su)
    if not main:
        return f"The figure you stated ({shown}) cannot be checked: there is no calculated figure for this question."
    kind = UNIT_KIND.get(main["unit"])
    if su and su != main["unit"]:
        a, b = pu.unit_factor(kind, su) if kind else None, pu.unit_factor(kind, main["unit"]) if kind else None
        if not a or not b:
            return f"The figure you stated ({shown}) cannot be checked: {su} cannot be converted to {main['unit']}."
        stated = stated * a / b
    actual = main["value"]
    where = main["period"] or "this period"
    if abs(stated - actual) <= max(abs(actual) * 0.005, 0.0005):
        return f"The figure you stated ({shown}) matches SustainRepo: {fmt(actual, main['unit'])} for {where}."
    gap = actual - stated
    pct = f", {fmt(abs(gap) / abs(actual) * 100, '%')} of SustainRepo's figure" if actual else ""
    return f"The figure you stated ({shown}) does not match. SustainRepo shows {fmt(actual, main['unit'])} for {where}; the difference is {fmt(abs(gap), main['unit'])}{pct}."


async def gap(org_id: str, q: dict, got: dict, fetch) -> str:
    """What is missing when a query finds no approved records, and what exists nearby."""
    parts = []
    if got["drafts"]:
        parts.append(f"{got['drafts']} matching records exist but are not approved yet")
    left = {k: v for k, v in got["excluded"].items() if v}
    if left:
        parts.append("records exist but were left out (" + ", ".join(f"{k}: {v}" for k, v in left.items()) + ")")
    near = await fetch(org_id, {**q, "periods": []}, None)
    months = sorted({r["month"] for r in near["rows"]})
    if months:
        parts.append(f"approved data for this selection exists for {pretty(months[0])} to {pretty(months[-1])} ({len(months)} months)")
    else:
        wide = sorted({r["month"] for r in (await fetch(org_id, q, None, True))["rows"]})
        parts.append(f"nothing is approved for this facility or source in any period; other {q['dataset']} data exists for {pretty(wide[0])} to {pretty(wide[-1])}" if wide
                     else f"no approved {q['dataset']} data of this kind is saved for the organisation yet")
    return "; ".join(parts) + "."


def trend_gaps(rows: list[dict], q: dict, today: date) -> list[str]:
    """Months or facilities with no data, named as gaps: a lower total that comes from them is not a real reduction."""
    cur = current(today)
    expected = sorted(m for p in q["periods"] if p["months"] for m in p["months"] if m < cur)
    if len(expected) < 2 or not rows:
        return []
    names = {r["fid"]: r["facility"] for r in rows if r.get("fid")}
    per: dict = defaultdict(lambda: defaultdict(float))
    for r in rows:
        per[r["month"]][r.get("fid")] += r["value"]
    first = min(per)
    out, before = [], None
    for m in (m for m in expected if m >= first):
        total = sum(per[m].values()) if m in per else None
        absent = [names[f] for f in names if m in per and f not in per[m]] if names else []
        reason = f"{pretty(m)} has no data at all" if total is None else f"{pretty(m)} has no data from {', '.join(absent)}" if absent else ""
        if reason and (before is None or total is None or total < before):
            out.append(f"{reason}, so the lower figure for {pretty(m)} comes from missing data, not from a real reduction." if before is not None else f"{reason}.")
        elif reason:
            out.append(f"{reason}.")
        before = total if total is not None else before
    return out[:4]
