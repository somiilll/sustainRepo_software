"""Figures that need a calculation, worked out by code and handed to the answer as facts: target progress and change between years."""
from __future__ import annotations

import importlib
import re
from collections import defaultdict

from .appdata_more import _fact
from .appdata_ops import _n

_PERCENT = re.compile(r"^-?[\d,]*\.?\d+$")


async def target_progress_facts(org_id: str, target_ids: list[str]) -> list[dict]:
    """Progress of each target, from the same calculation as the Targets page."""
    router = importlib.import_module("modules.esg_targets.router")
    facts = []
    for tid in target_ids[:10]:
        try:
            r = await router.get_target_progress(tid, {"organization_id": org_id, "id": "repo-pilot", "role": "admin"})
        except Exception:
            continue
        t, unit = r.get("target") or {}, r.get("unit") or ""
        period = r.get("calculation_period") or {}
        if r.get("actual_value") is None:
            text = f"Progress of target '{t.get('target_name')}': no actual value is recorded yet for {t.get('kpi_name')}, so progress cannot be worked out."
        else:
            pct = r.get("progress_percentage")
            text = (f"Progress of target '{t.get('target_name')}' ({t.get('kpi_name')}): actual {_n(r['actual_value'])} {unit} against a target of {_n(r['target_value'])} {unit} ({str(r.get('goal_type')).replace('_', ' ')}), "
                    + (f"progress {pct}% (calculated by the Targets page)" if pct is not None else "a progress percentage is not available for this target (the target value or baseline does not allow one)")
                    + f"; calculated for {period.get('reporting_year_type', '')} {period.get('year', '')}; {r.get('record_count', 0)} records used"
                    + ("; the actual value is over the target" if r.get("over_target") else "") + ".")
        facts.append(_fact(f"r:calc:progress:{tid}", "SustainRepo target progress", text, "/targets", [tid], {"fy": None, "section": "targets"}))
    return facts


def period_changes(facts: list[dict]) -> list[dict]:
    """Change in GHG totals between consecutive years, for each scope, facility and category that has two or more years."""
    groups: dict[tuple, dict[str, tuple[float, dict]]] = defaultdict(dict)
    for f in facts:
        if f["id"].startswith("r:ghg:") and _PERCENT.match(str(f.get("value") or "")):
            fl = f["filters"]
            groups[(fl["scope"], fl["facility"], fl["category"])][fl["fy"]] = (float(str(f["value"]).replace(",", "")), f)
    out = []
    for (scope, fac, cat), years in sorted(groups.items()):
        ys = sorted(years)
        for a, b in zip(ys, ys[1:]):
            (va, fa), (vb, fb) = years[a], years[b]
            what = f"{scope}{', ' + cat if cat else ''}, {fac}"
            pct = f" ({(vb - va) / va * 100:+.1f}%)" if va else ""
            out.append(_fact(f"r:calc:change:{scope}|{fac}|{cat}|{a}|{b}", "SustainRepo change between years",
                             f"Change in GHG emissions, {what}, from {a} to {b}: {_n(vb - va)} tCO2e{pct}; {a} was {_n(va)} tCO2e and {b} was {_n(vb)} tCO2e (worked out by code from the two yearly totals).",
                             "/environment/ghg/logs", fa["record_ids"] + fb["record_ids"], {"fy": b, "section": "ghg"}))
    return out[:20]
