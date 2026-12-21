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
    """Change between consecutive years for every figure that has two or more years: GHG totals and the energy, water, waste and safety KPIs."""
    groups: dict[str, dict[str, tuple[float, dict]]] = defaultdict(dict)
    for f in facts:
        year = (f.get("filters") or {}).get("fy")
        if year and f["id"].startswith(("r:ghg:", "r:kpi:")) and _PERCENT.match(str(f.get("value") or "")):
            groups[f["id"].replace(year, "#", 1)][year] = (float(str(f["value"]).replace(",", "")), f)
    out = []
    for key, years in sorted(groups.items()):
        ys = sorted(years)
        for a, b in zip(ys, ys[1:]):
            (va, fa), (vb, fb) = years[a], years[b]
            unit = fa.get("unit") or "tCO2e"
            what = fa["text"].split(", FY")[0].split(", CY")[0]
            pct = f" ({(vb - va) / va * 100:+.1f}%)" if va and unit != "%" else ""
            out.append(_fact(f"r:calc:change:{key}|{a}|{b}", "SustainRepo change between years",
                             f"Change in {what} from {a} to {b}: {_n(vb - va)} {unit}{pct}; {a} was {_n(va)} {unit} and {b} was {_n(vb)} {unit} (worked out by code from the two yearly figures).",
                             fa["link"], fa["record_ids"] + fb["record_ids"], {"fy": b, "section": "change"}))
    return out[:30]


_UNAVAILABLE = {"intensity": "Intensity (per revenue or per employee)", "ratio": "Ratios between two figures", "top_n": "Ranking the highest or lowest items", "share": "Shares other than female and male pairs"}


def unavailable(calcs: list[str], facts: list[dict]) -> list[dict]:
    """A calculation the question needs but Repo-Pilot cannot do yet is said so in a fact, so the answer cannot leave it out silently."""
    out = [_fact(f"r:calc:unavailable:{c}", "Calculation not available", f"{_UNAVAILABLE[c]} cannot be worked out by Repo-Pilot yet. State this in the answer and give only the figures that exist.",
                 "/", [], {"fy": None, "section": "calculation"}) for c in calcs if c in _UNAVAILABLE]
    if "period_change" in calcs and not any(f["id"].startswith("r:calc:change:") for f in facts):
        out.append(_fact("r:calc:unavailable:period_change", "Calculation not available",
                         "Change between years cannot be worked out: this data exists for only one year, or the question names no second year. State this in the answer.", "/", [], {"fy": None, "section": "calculation"}))
    return out
