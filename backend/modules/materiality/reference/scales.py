"""What each 1-5 level means, so two scorers read "scale 4" the same way.

These defaults are SustainRepo's own wording (not published guidance). An organisation can edit them per assessment in Setup;
the edited text is what the IRO form shows and what the report's scoring appendix prints. Money bands for magnitude are examples:
set them to fit the organisation's size (for example as a share of annual revenue or EBITDA).
"""
from __future__ import annotations

DIMENSIONS = {
    "scale": "Scale - how grave is the impact?",
    "scope": "Scope - how widespread is it?",
    "irremediability": "Irremediability - how hard is it to undo? (negative impacts)",
    "likelihood": "Likelihood - how likely is it?",
    "magnitude": "Magnitude - how big is the financial effect?",
}

DEFAULTS: dict[str, list[str]] = {
    "scale": ["Minor: barely noticeable, no lasting harm", "Limited: some harm or disturbance, quickly fixed",
              "Significant: clear harm to health, rights or the environment", "Serious: lasting harm to many or to an important ecosystem",
              "Very grave: severe or life-threatening harm, or lasting damage to an ecosystem"],
    "scope": ["A handful of people or one small area", "One site or one local community", "Several sites or a district",
              "A region or a large group of people", "Widespread: whole country, many regions or the whole value chain"],
    "irremediability": ["Reversed at once or within days", "Reversed within a few months", "Reversible, but only with significant time and cost (about a year or more)",
                        "Very hard to reverse; only partly restorable", "Cannot be reversed or compensated"],
    "likelihood": ["Very unlikely: not expected in the next 10 years or more", "Unlikely: could happen once in 5 to 10 years", "Possible: could happen once in 2 to 5 years",
                   "Likely: expected at least once in the next 1 to 2 years", "Almost certain: already happening or expected every year"],
    "magnitude": ["Negligible: under 0.5% of annual revenue", "Small: 0.5% to 1% of annual revenue", "Moderate: 1% to 3% of annual revenue",
                  "Major: 3% to 5% of annual revenue", "Severe: over 5% of annual revenue, or threatens the continuity of a business line"],
}


def merged(custom: dict | None) -> dict[str, list[str]]:
    """Defaults with the organisation's own wording laid over them (a level left empty falls back to the default)."""
    out = {}
    for k, base in DEFAULTS.items():
        mine = (custom or {}).get(k) or []
        out[k] = [(mine[i].strip() if i < len(mine) and str(mine[i]).strip() else base[i]) for i in range(5)]
    return out


def clean(custom) -> dict[str, list[str]]:
    """Validate what the client sends: only known dimensions, 5 short strings each. Returns only levels that differ from the default."""
    if custom in (None, {}):
        return {}
    if not isinstance(custom, dict):
        raise ValueError("scale descriptions must be an object")
    out: dict[str, list[str]] = {}
    for k, v in custom.items():
        if k not in DEFAULTS:
            raise ValueError(f"Unknown scale '{k}'")
        if not isinstance(v, list) or len(v) != 5:
            raise ValueError(f"'{k}' needs 5 descriptions, one per level")
        levels = [str(x or "").strip()[:200] for x in v]
        out[k] = [lv if lv and lv != DEFAULTS[k][i] else "" for i, lv in enumerate(levels)]
        if not any(out[k]):
            out.pop(k)
    return out
