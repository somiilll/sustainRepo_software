"""Turns raw topics / IROs / scores into per-topic results for either assessment type (pure, no database)."""
from __future__ import annotations

from statistics import mean

from . import scoring as sc
from ..reference.sdg_map import sdgs_for


def compute(assessment: dict, topics: list[dict], iros: list[dict], groups: list[dict], scores: list[dict], bgroups: list[dict] | None = None) -> list[dict]:
    st = assessment["settings"]
    rows: list[dict] = []
    gweights = {g["id"]: float(g.get("weight", 1)) for g in groups}
    for t in topics:
        tid = t["id"]
        ts = [s for s in scores if s["topic_id"] == tid]
        row: dict = {"topic_id": tid, "name": t["name"], "family": t.get("family"), "esrs_code": t.get("esrs_code"), "families": t.get("families"), "sdgs": sdgs_for(t.get("families") or t.get("family")), "theme": t.get("theme"), "esrs": t.get("esrs", []),
                     "override": t.get("override")}
        if assessment["type"] == "financial":
            calc = sc.financial_topic(t)
            calc_mat = calc["score"] is not None and calc["score"] >= st["financial_threshold"]
            complete = calc["score"] is not None
            row.update(x=calc["likelihood"], y=calc["magnitude"], financial=calc["score"], direction=calc["direction"], detail=calc, rank=calc["score"] or 0)
        elif assessment["type"] == "traditional":
            calc = sc.traditional_topic([s for s in ts if s["kind"] == "stakeholder"], [s for s in ts if s["kind"] == "business"],
                                        gweights, st.get("criteria_weights"), {g["id"]: float(g.get("weight", 1)) for g in (bgroups or [])})
            pr = sc.traditional_priority(calc["x"], calc["y"], st["x_threshold"], st["y_threshold"])
            calc_mat = sc.traditional_material(pr, st.get("material_rule", "both"))
            complete = calc["x"] is not None and calc["y"] is not None
            row.update(x=calc["x"], y=calc["y"], priority=pr, detail=calc, rank=(calc["x"] or 0) + (calc["y"] or 0))
        else:
            calc = sc.double_topic(t, [i for i in iros if i["topic_id"] == tid], st["approach"], st.get("aggregation", "max"),
                                   st.get("severity_method", "mean"))
            m = sc.double_material(calc["impact"], calc["financial"], st["impact_threshold"], st["financial_threshold"])
            calc_mat = m["material"]
            complete = calc["impact"] is not None or calc["financial"] is not None
            si = [s for s in ts if s["kind"] == "stakeholder_impact"]
            sf = [s for s in ts if s["kind"] == "stakeholder_financial"]
            vi, by_i = _group_view(si, gweights)
            vf, by_f = _group_view(sf, gweights)
            # a side with no score is either "looked and found nothing" (confirmed on the topic) or "never looked" (a gap)
            gaps = [side for side in ("impact", "financial") if calc[side] is None and not t.get(f"none_{side}")]
            row.update(impact=calc["impact"], financial=calc["financial"], perspective=m["perspective"], detail=calc,
                       stakeholder_impact=vi, n_stakeholder_impact=len(si), stakeholder_financial=vf, n_stakeholder_financial=len(sf),
                       stakeholder_by_group=[{"group_id": g, "impact": by_i.get(g), "financial": by_f.get(g)} for g in dict.fromkeys(list(by_i) + list(by_f))],
                       unassessed=gaps, confirmed_none=[side for side in ("impact", "financial") if calc[side] is None and t.get(f"none_{side}")],
                       rank=max(calc["impact"] or 0, calc["financial"] or 0))
        final, overridden = sc.apply_override(calc_mat, t.get("override"))
        justified = bool(t.get("override") and t["override"].get("justification", "").strip() and t["override"].get("material") is not None)
        if justified and row.get("unassessed"):  # a written judgement on the topic covers the side that has no score
            row["unassessed"] = []
        row.update(calc_material=calc_mat, material=final, overridden=overridden, complete=complete or justified)
        rows.append(row)
    rows.sort(key=lambda r: -r["rank"])
    return rows


def _group_view(scores: list[dict], weights: dict[str, float]) -> tuple[float | None, dict[str, float]]:
    """Stakeholder view of a topic: each group's mean first, then the groups combined by their % weights - so a large group
    cannot drown out a small one. Returns (combined, {group_id: group mean})."""
    by: dict[str, list[float]] = {}
    for s in scores:
        by.setdefault(s.get("group_id") or "", []).append(float(s["value"]))
    means = {g: round(mean(v), 2) for g, v in by.items()}
    combined = sc._weighted(means, weights)
    return (round(combined, 2) if combined is not None else None), means


def summary(rows: list[dict]) -> dict:
    return {"topics": len(rows), "material": sum(1 for r in rows if r["material"]), "complete": sum(1 for r in rows if r["complete"]),
            "overridden": sum(1 for r in rows if r["overridden"])}
