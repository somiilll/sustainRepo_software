"""Executive briefing: a short written gap analysis of the comparison table.

The assistant writes only from figures the code hands it (values, ranks, medians, gaps already worked out), and every
figure in what it writes is checked against that hand-over. A figure that is not in it is reported, never silently kept.
"""
from __future__ import annotations

import hashlib

from ..engine.answer import figures

SYSTEM = """You write a short executive briefing for a sustainability lead, comparing their company with peer companies \
on KPIs taken from published BRSR reports. The briefing may be shown to a board, so it must be accurate.

You get the facts as lines: each has the company's own value, the peers' values, the peer median, the best performer, \
your company's rank, and the gap to the peer median already worked out.

Rules, each for a reason:
- Use only figures that appear in the facts. Copy them exactly as written, with their units. Do not calculate, \
convert, round or estimate anything: a figure you work out yourself cannot be checked.
- Say where the company leads and where it trails, naming the peer that does best on each. Rank by the gap given, not \
by your own sense of size.
- Do not explain causes you cannot see in the facts. If a reason is a guess, leave it out.
- The figures were already checked against the source reports. Do not question whether they are correct or on the same scale. \nWhere a company has no value for a KPI, say only that the comparison covers fewer companies.
- Peers report standalone figures and each ratio uses the company's own turnover, so say once, briefly, that a \
difference can partly reflect what is in each company's reporting boundary. Do not repeat it elsewhere.
- Suggest at most three actions, each tied to a KPI where the company trails, and phrased as something to look into, \
not a promise of what will happen.
- Plain sentences, no headings, no bullet characters, no markdown."""

SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["headline", "strengths", "gaps", "actions"],
    "properties": {
        "headline": {"type": "string"},
        "strengths": {"type": "array", "items": {"type": "string"}},
        "gaps": {"type": "array", "items": {"type": "string"}},
        "actions": {"type": "array", "items": {"type": "string"}},
    },
}


def indian(v: float) -> str:
    """12345678.9 -> '1,23,45,679', 12.34 -> '12.3': the same rounding the comparison page shows."""
    a = abs(v)
    d = 0 if a >= 1000 else 1 if a >= 10 else 2 if a >= 1 else 3
    s = f"{abs(v):.{d}f}"
    whole, _, frac = s.partition(".")
    frac = frac.rstrip("0")                  # like the page: 3.2, not 3.20
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups + [tail])
    return ("-" if v < 0 else "") + whole + ("." + frac if frac else "")


def facts(cmp: dict) -> str | None:
    """The hand-over text, or None when there is nothing to compare (no own data, or no peers)."""
    own = next((c for c in cmp["companies"] if c["own"]), None)
    peers = [c for c in cmp["companies"] if not c["own"]]
    if not own or not peers or not cmp.get("own_has_data"):
        return None
    name = {c["id"]: c["name"] for c in cmp["companies"]}
    lines = []
    for k in cmp["kpis"]:
        st = k.get("stats")
        if not k["ranked"] or not st or not st.get("own_rank"):
            continue

        def val(c: dict) -> float | None:
            if k["type"] == "derived":
                return c["derived"][k["id"]]["value"]
            v = c["values"].get(k["id"]) or {}
            return v.get("canonical") if v.get("status") in ("verified", "confirmed") else None

        own_v = val(own)
        if own_v is None:
            continue
        if st.get("gap_points") is not None:
            g = st["gap_points"]
            gap = f"{indian(abs(g))} percentage points {'better' if g > 0 else 'worse'} than the peer median" if g else "at the peer median"
        elif st.get("gap_to_median_pct") is not None:
            g = st["gap_to_median_pct"]
            gap = f"{indian(abs(g))}% {'better' if g > 0 else 'worse'} than the peer median" if g else "at the peer median"
        else:
            gap = "no gap to the peer median"
        unit = f" {k['unit']}" if k.get("unit") else ""
        others = ", ".join(f"{c['name']} {indian(v)}" for c in peers if (v := val(c)) is not None)
        best = st["best"]
        lines.append(
            f"- {k['label']} ({k['unit'] or 'number'}; {'lower' if k['better'] == 'low' else 'higher'} is better): "
            f"your company {indian(own_v)}{unit}; peers: {others or 'none'}; peer median {indian(st['median']) if st['median'] is not None else 'n/a'}; "
            f"best: {name[best['company_id']]} {indian(best['value'])}; your rank {st['own_rank']} of {st['n']}; {gap}.")
    if not lines:
        return None
    return f"Financial year: {cmp['fy']}\nPeers: {', '.join(c['name'] for c in peers)}\n\nFacts:\n" + "\n".join(lines)


def value_of(c: dict, k: dict) -> float | None:
    """A company's value for a KPI: calculated for ratios, the reviewed figure for published ones."""
    if k["type"] == "derived":
        return c["derived"][k["id"]]["value"]
    v = c["values"].get(k["id"]) or {}
    return v.get("canonical") if v.get("status") in ("verified", "confirmed") else None


def fingerprint(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def unmatched(parts: dict, handed: str) -> list[str]:
    """Figures in the briefing that are not in the facts it was given."""
    allowed = set(figures(handed))
    written = figures(" ".join([parts.get("headline", "")] + parts.get("strengths", []) + parts.get("gaps", []) + parts.get("actions", [])))
    return sorted({n for n in written if n not in allowed})
