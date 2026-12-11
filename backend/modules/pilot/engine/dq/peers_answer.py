"""Questions that compare the organisation with peers: code reads the saved peer reports and the organisation's own figures and words the answer itself (no AI call)."""
from __future__ import annotations

import re
from datetime import date, datetime

from ....entitlements.service import entitlement_access_map, resolve_entitlement_config
from ...adapters.base import get_adapter
from ...core import db
from ...peers import compare as cmp
from .. import periods as periods_mod
from .fmt import fmt

ASKED = re.compile(r"\b(?:peers?|competitors?|benchmark\w*|industry (?:average|median))\b", re.I)
YEARS_ASKED = re.compile(r"\b(?:which|what)\s+(?:financial\s+)?(?:years?|periods?|fys?)\b|\bcover(?:s|ed|age)?\b", re.I)
MAX_ROWS = 14


async def _coverage(org_id: str, ready: list[dict]) -> tuple[list[list[str]], dict, dict]:
    """Which financial years each side has: rows for the table, your figures by year, and the peers that have a report by year."""
    peer_by_fy: dict = {}
    for c in ready:
        peer_by_fy.setdefault(c["fy"], []).append(c["name"])
    own_fys = {r["fy"] for r in await get_adapter().ghg_records(org_id)}
    own_by_fy = {}
    for fy in sorted(own_fys | set(peer_by_fy)):
        try:
            vals = await get_adapter().own_kpis(org_id, fy)
        except Exception:
            vals = {}
        if vals:
            own_by_fy[fy] = vals
    rows = []
    for fy in sorted(set(own_by_fy) | set(peer_by_fy), reverse=True):
        mine, theirs = own_by_fy.get(fy), peer_by_fy.get(fy)
        verdict = "Can compare" if mine and theirs else "Peer report missing" if mine else "Your figures missing"
        rows.append([fy, f"{len(mine)} KPIs" if mine else "No figures", ", ".join(sorted(theirs)) if theirs else "No report", verdict])
    return rows, own_by_fy, peer_by_fy


def _coverage_block(rows: list[list[str]]) -> dict:
    return {"type": "table", "title": "Years covered by your data and the peer reports", "text": "", "columns": ["Financial year", "Your figures", "Peer reports", "Comparison"], "rows": rows, "sources": [1], "unverified_numbers": []}


def _chosen_kpi(question: str, table_kpis: list[dict]) -> dict:
    """The KPI the question names (by its label), otherwise the first one with figures on both sides."""
    flat = re.sub(r"[^a-z0-9]+", " ", question.lower())
    best, score = table_kpis[0], 0.0
    for k in table_kpis:
        words = [w for w in re.sub(r"[^a-z0-9]+", " ", k["label"].lower()).split() if len(w) > 2 and w not in ("total", "the", "and")]
        hit = sum(1 for w in words if w in flat) / len(words) if words else 0
        if hit > score and hit >= 0.6:
            best, score = k, hit
    return best


def _rank(n: int) -> str:
    return {1: "1st", 2: "2nd", 3: "3rd"}.get(n, f"{n}th")


async def answer(org_id: str, org_name: str, question: str, today: date, now: datetime) -> dict | None:
    """A finished answer row (without the stored fields) when the question asks for a peer comparison, otherwise None."""
    if not ASKED.search(question):
        return None
    base = {"interpretation": ["Comparison with peer companies, from the peer reports saved in SustainRepo"], "notes": [f"Data as of {now.strftime('%d %b %Y, %H:%M')}."], "summary_unverified_numbers": [], "choices": [], "note": ""}

    def none(text: str, outcome: str, blocks: list | None = None) -> dict:
        src = [{"kind": "record", "passage_id": "dq:1", "status": "verified", "reason": "", "quote": "", "boxes": [], "support_boxes": [], "title": "Peer benchmarking", "evidence": "Peer reports and your own figures.", "link": "/peers", "filters": {}, "record_count": 0, "evidence_count": 0, "evidence_files": []}] if blocks else []
        return {**base, "found": False, "status": "not_found", "summary": text, "blocks": blocks or [], "sources": src, "internal_data": {"path": "peers", "outcome": outcome}}

    if not entitlement_access_map(await resolve_entitlement_config(org_id, migrate=True)).get("peer_benchmarking"):
        return none("Peer benchmarking is not enabled for your organisation, so there are no peer figures to compare with.", "peers_not_enabled")
    everyone = await db.list_docs("peer_companies", org_id)
    ready = [c for c in everyone if c.get("status") == "ready"]
    if not ready:
        return none("No peer reports have been added yet. Add them under Peer benchmarking and ask again.", "peers_none")
    cov_rows, own_by_fy, peer_by_fy = await _coverage(org_id, ready)
    both = sorted(set(own_by_fy) & set(peer_by_fy), reverse=True)
    cov = _coverage_block(cov_rows)
    cov_src = [{"kind": "record", "passage_id": "dq:1", "status": "verified", "reason": "", "quote": "", "boxes": [], "support_boxes": [], "title": "Peer benchmarking", "evidence": "Years with peer reports saved, and years with figures in SustainRepo.", "link": "/peers", "filters": {}, "record_count": len(ready), "evidence_count": 0, "evidence_files": []}]
    if YEARS_ASKED.search(question) and not re.search(r"\bcompar", question, re.I):
        years = f"You can compare {', '.join(both)}." if both else "No year has both your figures and a peer report, so a comparison is not possible yet."
        return {**base, "found": True, "status": "verified", "summary": f"{years} The table shows each year with figures in SustainRepo or a saved peer report.", "blocks": [cov], "sources": cov_src, "internal_data": {"path": "peers", "outcome": "peers_years", "comparable_years": both}}
    named = [p["label"] for p in periods_mod.parse(question, today)[0] if p.get("kind") == "fy"]
    if named:
        fy = cmp.norm_fy(named[0])
        if fy not in both:
            have = f" You can compare {', '.join(both)}." if both else " No year has both your figures and a peer report."
            return none(f"A comparison for {fy} is not possible: " + ("your figures are missing" if fy not in own_by_fy else "no peer report is saved for it") + f".{have}", "peers_year_not_comparable", [cov])
    elif both:
        fy = both[0]
    else:
        return none("No year has both your figures and a peer report, so there is nothing to compare yet. The table shows which years each side covers.", "peers_no_overlap", [cov])
    peers = [c for c in ready if c["fy"] == fy]
    own_values = own_by_fy[fy]
    built = cmp.build([{"id": "own", "name": org_name, "fy": fy, "own": True, "status": "ready", "values": own_values}, *peers])
    rows_by = {r["id"]: r for r in built["companies"]}
    order = [r["id"] for r in built["companies"]]

    def value(cid: str, k: dict):
        r = rows_by[cid]
        if k["type"] == "derived":
            return r["derived"][k["id"]]["value"]
        v = r["values"].get(k["id"]) or {}
        return v.get("canonical") if v.get("status") in cmp.USABLE else None

    table, wins, losses, charted = [], [], [], []
    for k in built["kpis"]:
        mine, theirs = value("own", k), [value(c, k) for c in order if c != "own"]
        if not k["ranked"] or mine is None or all(t is None for t in theirs) or not k.get("stats"):
            continue
        st = k["stats"]
        table.append([k["label"], k["unit"] or "", *[fmt(value(c, k), "") if value(c, k) is not None else "no value" for c in order], f"{_rank(st['own_rank'])} of {st['n']}" if st["own_rank"] else "", fmt(st["median"], "") if st["median"] is not None else ""])
        charted.append(k)
        if st["own_rank"] == 1:
            wins.append(k["label"])
        elif st["own_rank"] == st["n"]:
            losses.append(k["label"])
    names = [rows_by[c]["name"] for c in order]
    if not table:
        why = (f"SustainRepo has no figures of your own for {fy}" if not own_values else "the peer reports have no value for the KPIs you have")
        return none(f"There is nothing to compare for {fy}: {why}. Peer reports saved for {fy}: {', '.join(names[1:])}.", "peers_no_overlap")
    cols = ["KPI", "Unit", *[f"{n} (you)" if i == 0 else n for i, n in enumerate(names)], "Your rank", "Peer median"]
    text = (f"For {fy}, {org_name} is compared with {len(peers)} peer{'s' if len(peers) > 1 else ''} ({', '.join(names[1:])}) on {len(table)} KPIs where you and at least one peer have a value. "
            + (f"You rank first on: {', '.join(wins[:5])}. " if wins else "") + (f"You rank last on: {', '.join(losses[:5])}. " if losses else "")
            + "Peer figures come from their published reports; values still waiting for review are not used.")
    notes = [*base["notes"], f"{built['to_review']} peer values are waiting for review and are left out."] if built["to_review"] else base["notes"]
    src = [{"kind": "record", "passage_id": "dq:1", "status": "verified", "reason": "", "quote": "", "boxes": [], "support_boxes": [], "title": "Peer benchmarking", "evidence": f"Peer reports saved for {fy}: {', '.join(names[1:])}; your own figures come from the same services as the dashboards.",
            "link": "/peers", "filters": {"fy": fy}, "record_count": len(peers), "evidence_count": 0, "evidence_files": []}]
    pick = _chosen_kpi(question, charted)
    bars = [[names[i], fmt(value(c, pick), "")] for i, c in enumerate(order) if value(c, pick) is not None]
    chart = {"type": "bar", "title": f"{pick['label']}, {fy}: you and your peers", "text": "", "columns": ["Company", f"{pick['label']} ({pick['unit']})" if pick["unit"] else pick["label"]], "rows": bars, "sources": [1], "unverified_numbers": []}
    others = [k["label"] for k in charted if k is not pick][:3]
    if others:
        notes = [*notes, f"The chart shows {pick['label']}. Name another KPI to chart it, for example: {', '.join(others)}."]
    block = {"type": "table", "title": f"You and your peers, {fy}", "text": "", "columns": cols, "rows": table[:MAX_ROWS], "sources": [1], "unverified_numbers": []}
    return {**base, "notes": notes, "found": True, "status": "verified", "summary": text, "blocks": [chart, block, cov], "sources": src, "internal_data": {"path": "peers", "outcome": "peers_compared", "kpis": len(table), "peers": len(peers)}}
