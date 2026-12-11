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
MAX_ROWS = 14


def _rank(n: int) -> str:
    return {1: "1st", 2: "2nd", 3: "3rd"}.get(n, f"{n}th")


async def answer(org_id: str, org_name: str, question: str, today: date, now: datetime) -> dict | None:
    """A finished answer row (without the stored fields) when the question asks for a peer comparison, otherwise None."""
    if not ASKED.search(question):
        return None
    base = {"interpretation": ["Comparison with peer companies, from the peer reports saved in SustainRepo"], "notes": [f"Data as of {now.strftime('%d %b %Y, %H:%M')}."], "summary_unverified_numbers": [], "choices": [], "note": ""}

    def none(text: str, outcome: str) -> dict:
        return {**base, "found": False, "status": "not_found", "summary": text, "blocks": [], "sources": [], "internal_data": {"path": "peers", "outcome": outcome}}

    if not entitlement_access_map(await resolve_entitlement_config(org_id, migrate=True)).get("peer_benchmarking"):
        return none("Peer benchmarking is not enabled for your organisation, so there are no peer figures to compare with.", "peers_not_enabled")
    everyone = await db.list_docs("peer_companies", org_id)
    ready = [c for c in everyone if c.get("status") == "ready"]
    if not ready:
        return none("No peer reports have been added yet. Add them under Peer benchmarking and ask again.", "peers_none")
    named = [p["label"] for p in periods_mod.parse(question, today)[0] if p.get("kind") == "fy"]
    fy = cmp.norm_fy(named[0]) if named else max(c["fy"] for c in ready)
    peers = [c for c in ready if c["fy"] == fy]
    if not peers:
        have = ", ".join(sorted({f"{c['name']} ({c['fy']})" for c in ready}))
        return none(f"No peer report is saved for {fy}. Peer reports saved: {have}.", "peers_other_year")
    own_values = await get_adapter().own_kpis(org_id, fy)
    built = cmp.build([{"id": "own", "name": org_name, "fy": fy, "own": True, "status": "ready", "values": own_values}, *peers])
    rows_by = {r["id"]: r for r in built["companies"]}
    order = [r["id"] for r in built["companies"]]

    def value(cid: str, k: dict):
        r = rows_by[cid]
        if k["type"] == "derived":
            return r["derived"][k["id"]]["value"]
        v = r["values"].get(k["id"]) or {}
        return v.get("canonical") if v.get("status") in cmp.USABLE else None

    table, wins, losses = [], [], []
    for k in built["kpis"]:
        mine, theirs = value("own", k), [value(c, k) for c in order if c != "own"]
        if not k["ranked"] or mine is None or all(t is None for t in theirs) or not k.get("stats"):
            continue
        st = k["stats"]
        table.append([k["label"], k["unit"] or "", *[fmt(value(c, k), "") if value(c, k) is not None else "no value" for c in order], f"{_rank(st['own_rank'])} of {st['n']}" if st["own_rank"] else "", fmt(st["median"], "") if st["median"] is not None else ""])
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
    block = {"type": "table", "title": f"You and your peers, {fy}", "text": "", "columns": cols, "rows": table[:MAX_ROWS], "sources": [1], "unverified_numbers": []}
    return {**base, "notes": notes, "found": True, "status": "verified", "summary": text, "blocks": [block], "sources": src, "internal_data": {"path": "peers", "outcome": "peers_compared", "kpis": len(table), "peers": len(peers)}}
