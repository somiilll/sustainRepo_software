"""Pure scoring functions (no database). All scales are 1..5.

Traditional (classic 2-axis matrix)
    Y (stakeholder importance) = weighted mean over stakeholder groups of the group's mean score.
    X (business importance)    = weighted mean over criteria of the criterion's mean score.
    Priority: High when both axes >= their thresholds, Medium when one is, Low otherwise.

Financial materiality
    Per topic the team scores the magnitude of the financial effect (1-5) and its likelihood (1-5).
    Score = magnitude x likelihood / 5; the topic is material when the score reaches the financial cut-off (default 3.0).
    Matrix: likelihood on X, magnitude on Y. Direction (risk / opportunity) is recorded for display only.

Double materiality (GRI topics, ESRS-style scoring, simplified)
    Impact IRO:   severity = mean (or max) of scale, scope [+ irremediability for NEGATIVE impacts only].
                  actual    -> score = severity
                  potential -> score = severity * likelihood/5, except a potential negative HUMAN-RIGHTS impact,
                               where severity takes precedence over likelihood (score = severity).
    Financial IRO (risk/opportunity): score = magnitude * likelihood/5.
    Topic score per side = max (default) or mean of its IROs; top-down mode uses the scores typed at topic level.
    Material when impact >= impact threshold OR financial >= financial threshold, unless a justified override exists.
"""
from __future__ import annotations

from statistics import mean
from typing import Iterable

DEFAULTS_TRADITIONAL = {"x_threshold": 3.0, "y_threshold": 3.0, "material_rule": "both"}
DEFAULTS_DOUBLE = {"impact_threshold": 3.0, "financial_threshold": 3.0, "aggregation": "max", "severity_method": "mean"}
DEFAULTS_FINANCIAL = {"financial_threshold": 3.0}
CRITERIA = ["financial", "regulatory", "reputational", "strategic"]


class ScoreError(ValueError):
    pass


def _check(v, name: str):
    if v is None or not (1 <= float(v) <= 5):
        raise ScoreError(f"{name} must be between 1 and 5")
    return float(v)


# ---------------------------------------------------------------- traditional
def traditional_topic(stake_scores: Iterable[dict], business_scores: Iterable[dict], groups: dict[str, float],
                      criteria_weights: dict[str, float] | None = None, business_groups: dict[str, float] | None = None) -> dict:
    """stake_scores: [{group_id, value}], business_scores: [{criterion, value, group_id?}], groups: {group_id: weight}.
    Business scores may belong to business groups (functions such as Finance or Operations): each criterion is then the weighted mean
    of the groups' means (weights in %). Scores without a group (entered by the team) count as one more group with the average weight."""
    by_group: dict[str, list[float]] = {}
    for s in stake_scores:
        by_group.setdefault(s["group_id"], []).append(float(s["value"]))
    y = _weighted({g: mean(v) for g, v in by_group.items()}, groups)
    business_scores = list(business_scores)
    bw = business_groups or {}
    if any(s.get("group_id") in bw for s in business_scores):
        per: dict[str, dict[str, list[float]]] = {}
        for s in business_scores:
            per.setdefault(s["criterion"], {}).setdefault(s.get("group_id") if s.get("group_id") in bw else "_team", []).append(float(s["value"]))
        team_w = mean(bw.values()) if bw else 1.0
        by_crit = {c: _weighted({g: mean(v) for g, v in gs.items()}, {**bw, "_team": team_w}) for c, gs in per.items()}
        by_crit = {c: v for c, v in by_crit.items() if v is not None}
    else:
        by_crit = {}
        for s in business_scores:
            by_crit.setdefault(s["criterion"], []).append(float(s["value"]))
        by_crit = {c: mean(v) for c, v in by_crit.items()}
    cw = criteria_weights or {c: 1.0 for c in by_crit}
    x = _weighted(by_crit, cw)
    return {"x": x, "y": y, "stakeholder_groups": {g: round(mean(v), 2) for g, v in by_group.items()},
            "criteria": {c: round(v, 2) for c, v in by_crit.items()},
            "n_stakeholder": sum(len(v) for v in by_group.values()), "n_business": len(business_scores)}


def _weighted(values: dict[str, float], weights: dict[str, float]) -> float | None:
    if not values:
        return None
    num = den = 0.0
    for k, v in values.items():
        w = float(weights.get(k, 1.0))
        num += v * w
        den += w
    return round(num / den, 3) if den else round(mean(values.values()), 3)


def traditional_priority(x: float | None, y: float | None, x_thr: float, y_thr: float) -> str | None:
    if x is None or y is None:
        return None
    hit = (x >= x_thr) + (y >= y_thr)
    return {2: "High", 1: "Medium", 0: "Low"}[hit]


def traditional_material(priority: str | None, rule: str = "both") -> bool:
    if priority is None:
        return False
    return priority == "High" if rule == "both" else priority in ("High", "Medium")


# ---------------------------------------------------------------- double
def iro_severity(iro: dict, method: str = "mean") -> float | None:
    kind = iro["kind"]
    if kind not in ("impact_pos", "impact_neg"):
        return None
    parts = [_check(iro.get("scale"), "scale"), _check(iro.get("scope"), "scope")]
    if kind == "impact_neg":
        parts.append(_check(iro.get("irremediability"), "irremediability"))
    return round(max(parts) if method == "max" else mean(parts), 3)


def iro_score(iro: dict, severity_method: str = "mean") -> dict:
    """Return {side: 'impact'|'financial', severity?, score, rule} for one IRO."""
    kind, nature = iro["kind"], iro.get("nature", "actual")
    if kind in ("impact_pos", "impact_neg"):
        sev = iro_severity(iro, severity_method)
        if nature == "actual":
            return {"side": "impact", "severity": sev, "score": round(sev, 3), "rule": "actual impact: severity only"}
        lik = _check(iro.get("likelihood"), "likelihood")
        if kind == "impact_neg" and iro.get("human_rights"):
            return {"side": "impact", "severity": sev, "score": round(sev, 3), "rule": "potential human-rights impact: severity takes precedence over likelihood"}
        return {"side": "impact", "severity": sev, "score": round(sev * lik / 5, 3), "rule": f"potential impact: severity x likelihood/5 ({sev:.2f} x {lik:g}/5)"}
    if kind in ("risk", "opportunity"):
        mag, lik = _check(iro.get("magnitude"), "magnitude"), _check(iro.get("likelihood"), "likelihood")
        return {"side": "financial", "severity": None, "score": round(mag * lik / 5, 3), "rule": f"magnitude x likelihood/5 ({mag:g} x {lik:g}/5)"}
    raise ScoreError(f"Unknown IRO kind: {kind}")


def double_topic(topic: dict, iros: list[dict], approach: str, aggregation: str = "max", severity_method: str = "mean") -> dict:
    """Topic-level impact & financial scores. bottom-up aggregates the IROs; top-down reads the topic's own scores."""
    detail: list[dict] = []
    if approach == "top-down":
        impact, fin = topic.get("td_impact"), topic.get("td_financial")
        return {"impact": _opt(impact), "financial": _opt(fin), "iros": [], "source": "top-down"}
    sides: dict[str, list[float]] = {"impact": [], "financial": []}
    for i in iros:
        try:
            r = iro_score(i, severity_method)
        except ScoreError as e:
            detail.append({"id": i.get("id"), "error": str(e)})
            continue
        sides[r["side"]].append(r["score"])
        detail.append({"id": i.get("id"), **r})
    agg = (max if aggregation == "max" else (lambda v: round(mean(v), 3)))
    return {"impact": agg(sides["impact"]) if sides["impact"] else None,
            "financial": agg(sides["financial"]) if sides["financial"] else None, "iros": detail, "source": "bottom-up"}


def _opt(v):
    return None if v in (None, "") else round(_check(v, "score"), 3)


def double_material(impact: float | None, financial: float | None, imp_thr: float, fin_thr: float) -> dict:
    i_hit = impact is not None and impact >= imp_thr
    f_hit = financial is not None and financial >= fin_thr
    perspective = "both" if i_hit and f_hit else "impact" if i_hit else "financial" if f_hit else None
    return {"material": i_hit or f_hit, "perspective": perspective}


# ---------------------------------------------------------------- single (financial)
def financial_topic(topic: dict) -> dict:
    """{likelihood, magnitude, score}: score = magnitude x likelihood / 5 (None until both are entered)."""
    mag, lik = _opt(topic.get("fin_magnitude")), _opt(topic.get("fin_likelihood"))
    score = round(mag * lik / 5, 3) if mag is not None and lik is not None else None
    return {"magnitude": mag, "likelihood": lik, "score": score, "direction": topic.get("fin_direction")}


# ---------------------------------------------------------------- shared: override handling
def apply_override(calc_material: bool, override: dict | None) -> tuple[bool, bool]:
    """Returns (final_material, overridden). An override only counts when it carries a justification."""
    if override and override.get("justification", "").strip() and override.get("material") is not None:
        return bool(override["material"]), bool(override["material"]) != calc_material
    return calc_material, False
