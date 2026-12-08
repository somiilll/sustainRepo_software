"""The comparison: your company and each peer, KPI by KPI, with rank and gap for the ranked ones."""
from __future__ import annotations

import re
from statistics import median

from .catalog import BY_ID, DERIVED, EXTRACTED, JUMP, PERCENT_DERIVED, RANKED_DIRECT, derive
from .units import CANONICAL

USABLE = ("verified", "confirmed")      # "check" values wait for a person and are never ranked


def usable_canonical(values: dict[str, dict]) -> dict[str, float | None]:
    return {k: (v.get("canonical") if v.get("status") in USABLE else None) for k, v in values.items()}


def norm_fy(fy: str) -> str:
    """The app writes a financial year as 'FY 2026-2027'; older data and some inputs say 'FY 2026-27'."""
    m = re.fullmatch(r"FY (\d{4})-(\d{2}|\d{4})", (fy or "").strip())
    return f"FY {m.group(1)}-{int(m.group(1)) + 1}" if m else fy


def previous_fy(fy: str) -> str | None:
    """'FY 2024-2025' -> 'FY 2023-2024'."""
    m = re.fullmatch(r"FY (\d{4})-(\d{2}|\d{4})", fy or "")
    return f"FY {int(m.group(1)) - 1}-{int(m.group(1))}" if m else None


def change(current: float | None, previous: float | None, unit: str) -> dict | None:
    """Movement from the previous year: percentages in points, everything else in percent. None when either year is missing."""
    if current is None or previous is None:
        return None
    if unit == "%":
        return {"previous": previous, "points": round(current - previous, 2), "pct": None}
    if previous == 0:
        return {"previous": previous, "points": None, "pct": None}
    return {"previous": previous, "points": None, "pct": round((current - previous) / abs(previous) * 100, 1)}


def previous_canonical(company: dict) -> dict[str, float]:
    """Previous-year figures of a company: the report's own previous-year column where it was read and matched on the page,
    otherwise the same company's figures for the year before when they are in the system (`prior`). Nothing is estimated."""
    values = company.get("values") or {}
    out: dict[str, float] = {}
    for k, v in values.items():
        prev = (v.get("previous") or {}).get("canonical") if v.get("status") in USABLE else None
        if prev is not None:
            out[k] = prev
    for k, v in (company.get("prior") or {}).items():
        if v is not None:
            out.setdefault(k, v)
    return out


PRINTED = {"ghg_intensity": "ghg_intensity_printed", "energy_intensity": "energy_intensity_printed",
           "renewable_share": "renewable_share_printed", "water_intensity": "water_intensity_printed",
           "waste_intensity": "waste_intensity_printed", "women_share": "women_share_printed"}


def with_printed(derived: dict, inputs: dict, reference: dict | None = None) -> set[str]:
    """A ratio the report prints is used as printed; only a ratio it does not print is calculated.

    A printed ratio more than JUMP times away from the calculated one is a unit slip, so the calculated one stays.
    With no calculated value, a `reference` (the same ratio in another year) is used for the same check.
    Returns the ratios that came from print.
    """
    used = set()
    for ratio, printed in PRINTED.items():
        p, calc = inputs.get(printed), derived.get(ratio) or (reference or {}).get(ratio)
        if p is None or (calc and not 1 / JUMP <= p / calc <= JUMP) or (ratio in PERCENT_DERIVED and not 0 <= p <= 100):
            continue
        derived[ratio] = p
        used.add(ratio)
    return used


def company_row(company: dict) -> dict:
    """A company with its extracted values plus derived KPIs (derived only from usable inputs)."""
    values = company.get("values") or {}
    current = usable_canonical(values)
    derived = derive(current)
    as_printed = with_printed(derived, current)
    prev = previous_canonical(company)
    prev_derived = derive(prev)
    with_printed(prev_derived, prev, derived)
    moves: dict[str, dict] = {}
    for d in DERIVED:
        c = change(derived[d["id"]], prev_derived[d["id"]], d["unit"])
        if c:
            moves[d["id"]] = c
    for e in EXTRACTED:
        c = change(current.get(e["id"]), prev.get(e["id"]), CANONICAL[e["kind"]])
        if c:
            moves[e["id"]] = c
    waiting = {d["id"]: [n for n in d["needs"] if (values.get(n) or {}).get("status") not in USABLE] for d in DERIVED}
    return {
        "id": company["id"], "name": company["name"], "fy": company["fy"], "own": bool(company.get("own")),
        "status": company.get("status", "ready"), "doc_id": company.get("doc_id"), "doc_title": company.get("doc_title"),
        "basis": company.get("basis") or "consolidated", "other_basis": bool(company.get("other_basis")) and not company.get("basis_confirmed"),
        "values": values,
        "derived": {k: {"value": v, "waiting_on": waiting[k], "as_printed": k in as_printed} for k, v in derived.items()},
        "previous_fy": previous_fy(company["fy"]), "changes": moves,
    }


def _stats(better: str, entries: list[tuple[str, float]], own_id: str | None, unit: str = "") -> dict:
    """Rank over everyone; median and mean over the peers only, so your own value never moves the benchmark."""
    vals = [v for _, v in entries]
    peers = [v for cid, v in entries if cid != own_id]
    ordered = sorted(entries, key=lambda e: e[1], reverse=(better == "high"))
    out = {"n": len(vals), "peer_n": len(peers), "median": median(peers) if peers else None,
           "mean": sum(peers) / len(peers) if peers else None,
           "best": {"company_id": ordered[0][0], "value": ordered[0][1]} if ordered else None,
           "own_rank": None, "gap_to_median_pct": None, "gap_points": None}
    own = next((v for cid, v in entries if cid == own_id), None)
    if own is not None and len(vals) >= 2:
        out["own_rank"] = [cid for cid, _ in ordered].index(own_id) + 1
        med = out["median"]
        sign = 1 if better == "low" else -1
        if unit == "%" and med is not None:
            # two percentages are compared in percentage points; "% of a %" misleads
            out["gap_points"] = round((med - own) * sign, 1)
        elif med:
            # positive = better than the peer median, whichever direction is good for this KPI
            out["gap_to_median_pct"] = round((med - own) / abs(med) * 100 * (1 if better == "low" else -1), 1)
    return out


def build(companies: list[dict]) -> dict:
    """Everything the comparison page needs."""
    rows = [company_row(c) for c in companies if c.get("status", "ready") == "ready"]
    rows.sort(key=lambda r: (not r["own"], r["name"].lower()))
    own_id = next((r["id"] for r in rows if r["own"]), None)
    kpis = []
    for d in DERIVED:
        entries = [(r["id"], r["derived"][d["id"]]["value"]) for r in rows if r["derived"][d["id"]]["value"] is not None]
        kpis.append({**d, "type": "derived", "ranked": d["better"] is not None,
                     "stats": _stats(d["better"], entries, own_id, d["unit"]) if d["better"] else None})
    for e in EXTRACTED:
        if e["id"].endswith("_printed"):
            continue
        better = RANKED_DIRECT.get(e["id"])
        entries = [(r["id"], r["values"][e["id"]]["canonical"]) for r in rows
                   if (r["values"].get(e["id"]) or {}).get("status") in USABLE and r["values"][e["id"]].get("canonical") is not None]
        kpis.append({"id": e["id"], "label": e["label"], "unit": CANONICAL[e["kind"]], "better": better, "type": "extracted",
                     "ranked": better is not None, "where": e["where"],
                     "stats": _stats(better, entries, own_id) if better else None})
    to_review = sum(1 for r in rows if not r["own"] for v in r["values"].values() if v.get("status") in ("check", "missing"))
    return {"companies": rows, "kpis": kpis, "own_id": own_id, "to_review": to_review,
            "pending": [c["name"] for c in companies if c.get("status") == "processing"]}


def kpi_label(kpi_id: str) -> str:
    return (BY_ID.get(kpi_id) or next((d for d in DERIVED if d["id"] == kpi_id), {"label": kpi_id}))["label"]
