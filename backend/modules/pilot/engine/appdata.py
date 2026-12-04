"""Facts from SustainRepo's own data, computed by code so the AI never adds anything up.

Each fact is a passage of kind "record": one sentence with a total, plus the ids of the
records behind it. The AI may quote the sentence; it may not calculate.
"""
from __future__ import annotations

from collections import defaultdict


def fmt(value: float) -> str:
    return f"{value:,.2f}"


def ghg_facts(records: list[dict]) -> list[dict]:
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in records:
        fy, scope, fac, cat = r["fy"], r["scope"], r["facility"], r["category"]
        for key in ((fy, "all scopes", "all facilities", ""), (fy, scope, "all facilities", ""),
                    (fy, "all scopes", fac, ""), (fy, scope, fac, ""), (fy, scope, "all facilities", cat)):
            groups[key].append(r)
    facts = []
    for (fy, scope, fac, cat), rows in sorted(groups.items()):
        total = fmt(sum(r["tco2e"] for r in rows))
        what = f"{scope}{', ' + cat if cat else ''}"
        facts.append({
            "kind": "record", "id": "r:ghg:" + "|".join((fy, scope, fac, cat)),
            "title": "SustainRepo GHG logs",
            "text": f"GHG emissions in SustainRepo, {fy}, {what}, {fac}: {total} tCO2e (sum of {len(rows)} records).",
            "value": total, "unit": "tCO2e",
            "filters": {"fy": fy, "scope": scope, "facility": fac, "category": cat},
            "record_ids": [r["id"] for r in rows],
            "link": "/environment/ghg/logs",
        })
    return facts
