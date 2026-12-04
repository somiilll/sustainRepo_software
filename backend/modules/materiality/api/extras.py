"""History, snapshots (view and compare only), analysis overview and organisation logo."""
from __future__ import annotations

import base64
import re

from fastapi import APIRouter, Depends, HTTPException

from ..core import db
from ..core.auth import User, current_user
from . import routes as R

router = APIRouter(prefix="/api/materiality")

LABELS = {"modes": "Data entry type", "approach": "Approach", "aggregation": "Topic score from IROs", "severity_method": "Severity",
          "material_rule": "Material when", "x_threshold": "Business cut-off", "y_threshold": "Stakeholder cut-off", "impact_threshold": "Impact cut-off",
          "financial_threshold": "Financial cut-off", "ask_financial": "Ask stakeholders about financial effects", "value_chain": "Value chain",
          "criteria_weights": "Criteria weights", "cutoff_rationale": "Reasoning for the cut-offs"}
IGNORE = {"updated_at", "step", "survey_token", "created_at", "created_by", "survey_closed_at", "survey_closed_by", "submitted_by", "approved_at", "approved_by",
          "approval_note", "reopen_reason"}


def _val(v) -> str:
    if isinstance(v, list):
        return ", ".join(map(str, v)) or "none"
    if isinstance(v, dict):
        return ", ".join(f"{k} {x:g}%" if isinstance(x, (int, float)) else f"{k} {x}" for k, x in v.items())
    if isinstance(v, bool):
        return "yes" if v else "no"
    return str(v)


def _diff_settings(b: dict, a: dict) -> list[str]:
    out = []
    for k in sorted(set(b) | set(a)):
        if b.get(k) != a.get(k):
            out.append(f"{LABELS.get(k, k)}: {_val(b.get(k, '–'))} → {_val(a.get(k, '–'))}")
    return out


def _describe(e: dict, names: dict) -> tuple[str, str] | None:
    """(kind, human summary) for one audit row, or None to skip noise."""
    ent, act, b, a = e["entity"], e["action"], e.get("before") or {}, e.get("after") or {}
    if ent == "assessments":
        if act == "create":
            return "created", f"Created the assessment '{a.get('name')}' ({a.get('type')}, {a.get('fy')})"
        if act == "reopen":
            return "reopened", f"Reopened the approved assessment - {a.get('reason')}"
        if act == "restore":
            return "restored", f"Restored the version '{a.get('label')}'"
        parts = []
        if b.get("status") != a.get("status"):
            parts.append({"in_review": "Submitted for review", "approved": "Approved and published the reporting scope", "draft": "Returned to draft"}.get(a.get("status"), f"Status → {a.get('status')}"))
        if b.get("survey_closed") != a.get("survey_closed"):
            parts.append("Closed the survey (answers frozen)" if a.get("survey_closed") else "Reopened the survey")
        if b.get("name") != a.get("name"):
            parts.append(f"Renamed to '{a.get('name')}'")
        if (b.get("sector"), b.get("subsector")) != (a.get("sector"), a.get("subsector")):
            parts.append(f"Sector → {a.get('sector')} / {a.get('subsector')}")
        parts += _diff_settings(b.get("settings") or {}, a.get("settings") or {})
        if len(a.get("cutoff_changes") or []) > len(b.get("cutoff_changes") or []):
            parts.append(f"Reason for the cut-off change: {a['cutoff_changes'][-1].get('reason')}")
        if (a.get("sector_notes") or {}) != (b.get("sector_notes") or {}):
            parts.append("Updated the sector cross-check notes")
        if not parts:
            return None
        status_changed = b.get("status") != a.get("status")
        only_survey = not status_changed and b.get("survey_closed") != a.get("survey_closed") and len(parts) == 1
        return ("status" if status_changed else "stakeholders" if only_survey else "settings", "; ".join(parts))
    if ent == "topics":
        n = (a or b).get("name")
        if act == "create":
            return "topics", f"Added topic '{n}'"
        if act == "delete":
            return "topics", f"Removed topic '{n}'"
        if b.get("override") != a.get("override"):
            ov = a.get("override")
            return "override", (f"Override on '{n}': treated as {'material' if ov['material'] else 'not material'} - {ov['justification']}" if ov else f"Removed the override on '{n}'")
        if (b.get("fin_magnitude"), b.get("fin_likelihood"), b.get("fin_direction")) != (a.get("fin_magnitude"), a.get("fin_likelihood"), a.get("fin_direction")):
            return "scores", f"Financial scores for '{n}': magnitude {a.get('fin_magnitude', '–')}, likelihood {a.get('fin_likelihood', '–')}"
        if (b.get("td_impact"), b.get("td_financial")) != (a.get("td_impact"), a.get("td_financial")):
            return "scores", f"Topic-level scores for '{n}': impact {a.get('td_impact', '–')}, financial {a.get('td_financial', '–')}"
        return None
    if ent == "iros":
        x, t = (a or b), names.get((a or b).get("topic_id"), "a topic")
        kind = {"impact_neg": "negative impact", "impact_pos": "positive impact", "risk": "risk", "opportunity": "opportunity"}.get(x.get("kind"), "IRO")
        verb = {"create": "Added", "update": "Edited", "delete": "Removed"}[act]
        return "iros", f"{verb} {kind} under '{t}': {x.get('title') or '(untitled)'}"
    if ent == "groups":
        x = a or b
        if act == "create":
            return "stakeholders", f"Added {'business' if x.get('audience') == 'business' else 'stakeholder'} group '{x.get('name')}'"
        if act == "delete":
            return "stakeholders", f"Removed {'business' if x.get('audience') == 'business' else 'stakeholder'} group '{x.get('name')}'"
        parts = []
        if b.get("weight") != a.get("weight"):
            parts.append(f"weight {b.get('weight')}% → {a.get('weight')}%")
        if b.get("ask_financial") != a.get("ask_financial"):
            parts.append("asked about financial effects" if a.get("ask_financial") else "not asked about financial effects")
        if b.get("name") != a.get("name"):
            parts.append(f"renamed from '{b.get('name')}'")
        return ("stakeholders", f"Group '{a.get('name')}': " + ", ".join(parts)) if parts else None
    if ent == "participants":
        x = a or b
        who = x.get("name") or x.get("email")
        if act == "create":
            return "stakeholders", f"Added participant {who}"
        if act == "delete":
            return "stakeholders", f"Removed participant {who}"
        if (b.get("email"), b.get("name"), b.get("group_id")) != (a.get("email"), a.get("name"), a.get("group_id")):
            return "stakeholders", f"Edited participant {who}"
        return None  # invitation bookkeeping, response timestamps
    if ent == "scores":
        if act == "survey":
            return "survey", f"Survey response from {a.get('participant')} ({a.get('count')} answers)"
        return "scores", f"Saved {a.get('count')} scores (entered by {a.get('entered_by')})"
    return None


@router.get("/assessments/{aid}/history")
async def history(aid: str, limit: int = 300, user: User = Depends(current_user)):
    """Plain-language timeline of everything that changed in this assessment (built from the audit trail)."""
    await R._assessment(user, aid)
    topics = {t["id"]: t["name"] for t in await db.list_docs("topics", user.org_id, {"assessment_id": aid})}
    cur = db.col("audit").find({"org_id": user.org_id}).sort("at", -1)
    out: list[dict] = []
    async for e in cur:
        e = db.clean(e)
        ent, x = e["entity"], (e.get("after") or e.get("before") or {})
        mine = (e["entity_id"] == aid) if ent in ("assessments", "scores") else (x.get("assessment_id") == aid)
        if ent == "scores":
            mine = e["entity_id"] == aid
        if not mine:
            continue
        d = _describe(e, topics)
        if not d or not d[1]:
            continue
        out.append({"at": e["at"], "by": e["user"], "kind": d[0], "summary": d[1]})
        if len(out) >= min(limit, 1000):
            break
    return out


# ---------------------------------------------------------------- snapshots
def _public_snapshot(v: dict) -> dict:
    snap = v["snapshot"]
    ps = [{k: p[k] for k in ("id", "name", "email", "group_id", "responded_at")} for p in snap.get("participants", [])]  # never expose tokens
    return {"id": v["id"], "label": v["label"], "kind": v.get("kind", "approval"), "by": v["by"], "created_at": v["created_at"],
            "assessment": {k: snap["assessment"][k] for k in ("name", "type", "fy", "status", "settings", "sector", "subsector") if k in snap["assessment"]},
            "topics": snap["topics"], "groups": snap["groups"], "iros": snap["iros"], "participants": ps, "results": snap["results"]}


async def _version(user: User, aid: str, vid: str) -> dict:
    v = await db.get_doc("versions", user.org_id, vid)
    if not v or v["assessment_id"] != aid:
        raise HTTPException(404, "Version not found")
    return v


@router.post("/assessments/{aid}/versions")
async def save_version(aid: str, body: dict, user: User = Depends(R.EDITOR)):
    """Save a named snapshot ('Before the board meeting')."""
    a = await R._assessment(user, aid)
    label = str(body.get("label") or "").strip() or f"Snapshot {db.now()[:16].replace('T', ' ')}"
    v = await R.snapshot(user, a, label[:120], "manual")
    return {k: v[k] for k in ("id", "label", "kind", "by", "created_at")}


@router.get("/assessments/{aid}/versions/{vid}")
async def get_version(aid: str, vid: str, user: User = Depends(current_user)):
    await R._assessment(user, aid)
    return _public_snapshot(await _version(user, aid, vid))


def _rows(results: dict) -> dict:
    return {r["name"]: r for r in results["rows"]}


def compare_results(old: dict, new: dict, old_settings: dict, new_settings: dict) -> dict:
    o, n = _rows(old), _rows(new)
    keys = ("x", "y", "impact", "financial")
    changed = []
    for name in sorted(set(o) & set(n)):
        deltas = {k: [o[name].get(k), n[name].get(k)] for k in keys if o[name].get(k) != n[name].get(k) and (o[name].get(k) is not None or n[name].get(k) is not None)}
        if deltas or o[name]["material"] != n[name]["material"]:
            changed.append({"topic": name, "scores": deltas, "material": [o[name]["material"], n[name]["material"]]})
    return {"topics_added": sorted(set(n) - set(o)), "topics_removed": sorted(set(o) - set(n)),
            "became_material": sorted(k for k in set(o) & set(n) if not o[k]["material"] and n[k]["material"]) + sorted(k for k in set(n) - set(o) if n[k]["material"]),
            "no_longer_material": sorted(k for k in set(o) & set(n) if o[k]["material"] and not n[k]["material"]) + sorted(k for k in set(o) - set(n) if o[k]["material"]),
            "changed": changed, "settings": _diff_settings(old_settings, new_settings),
            "material_count": [old["summary"]["material"], new["summary"]["material"]]}


@router.get("/assessments/{aid}/versions-compare")
async def compare(aid: str, a: str, b: str = "current", user: User = Depends(current_user)):
    """Compare two snapshots, or a snapshot with the current state (b=current)."""
    asm = await R._assessment(user, aid)
    va = await _version(user, aid, a)
    if b == "current":
        d = await R._load(user, asm)
        new_res, new_set, new_label = R._results(asm, d), asm["settings"], "Current"
    else:
        vb = await _version(user, aid, b)
        new_res, new_set, new_label = vb["snapshot"]["results"], vb["snapshot"]["assessment"]["settings"], vb["label"]
    out = compare_results(va["snapshot"]["results"], new_res, va["snapshot"]["assessment"]["settings"], new_set)
    return {"from": va["label"], "to": new_label, **out}


@router.get("/scope/history")
async def scope_history(fy: str | None = None, user: User = Depends(current_user)):
    """Every reporting scope ever published (active / superseded / withdrawn), newest first."""
    q = {"fy": fy} if fy else {}
    out = []
    for s in sorted(await db.list_docs("scopes", user.org_id, q), key=lambda x: x.get("seq", 0), reverse=True):
        out.append({"id": s["id"], "fy": s["fy"], "assessment_id": s["assessment_id"], "assessment_name": s["assessment_name"], "status": s["status"],
                    "approved_at": s["approved_at"], "approved_by": s["approved_by"], "material_topics": [t["name"] for t in s["material_topics"]]})
    return out


# ---------------------------------------------------------------- analysis overview
@router.get("/analysis")
async def analysis(fy: str | None = None, user: User = Depends(current_user)):
    """What the Analysis landing page shows: the latest approved assessment (or the one in progress), change vs the previous
    approved one, survey participation and reporting-scope coverage."""
    rows = await db.list_docs("assessments", user.org_id)
    approved = sorted([a for a in rows if a["status"] == "approved" and (not fy or a["fy"] == fy)], key=lambda a: a.get("approved_seq", 0), reverse=True)
    current = approved[0] if approved else (sorted([a for a in rows if not fy or a["fy"] == fy], key=lambda a: a["updated_at"], reverse=True) or [None])[0]
    out: dict = {"current": None, "previous": None, "changes": None, "participation": None, "scope": None, "counts": {"assessments": len(rows), "approved": len([a for a in rows if a["status"] == "approved"])},
                 "in_progress": [{"id": a["id"], "name": a["name"], "status": a["status"], "type": a["type"], "fy": a["fy"]} for a in rows if a["status"] != "approved"],
                 "has_logo": bool(await R.logo_for(user.org_id))}
    if not current:
        return out
    R._norm_modes(current["settings"])
    d = await R._load(user, current)
    res = R._results(current, d)
    out["current"] = {"id": current["id"], "name": current["name"], "type": current["type"], "fy": current["fy"], "status": current["status"], "approved_by": current.get("approved_by"),
                      "approved_at": current.get("approved_at"), "settings": current["settings"], "summary": res["summary"], "sector": current.get("sector"), "subsector": current.get("subsector"),
                      "rows": [{k: r.get(k) for k in ("topic_id", "name", "family", "esrs_code", "theme", "x", "y", "impact", "financial", "priority", "perspective", "material", "overridden", "complete", "rank")} for r in res["rows"]]}
    prev = [a for a in approved if a["id"] != current["id"] and a.get("approved_seq", 0) < current.get("approved_seq", 0)]
    if current["status"] != "approved":
        prev = approved
    if fy:  # a specific year was asked for: compare against the latest approved assessment of any year before it
        prev = sorted([a for a in rows if a["status"] == "approved" and a["id"] != current["id"] and a["fy"] < current["fy"]], key=lambda a: a.get("approved_seq", 0), reverse=True)
    if prev:
        p = prev[0]
        pd_ = await R._load(user, p)
        pres = R._results(p, pd_)
        out["previous"] = {"id": p["id"], "name": p["name"], "fy": p["fy"], "material": pres["summary"]["material"]}
        om = {r["name"] for r in pres["rows"] if r["material"]}
        nm = {r["name"] for r in res["rows"] if r["material"]}
        out["changes"] = {"added": sorted(nm - om), "removed": sorted(om - nm), "unchanged": len(nm & om)}
    groups = {g["id"]: g["name"] for g in d["groups"]}
    stake = [x for x in d["participants"] if (x.get("audience") or "stakeholder") == "stakeholder"]
    d = {**d, "participants": stake}
    out["participation"] = {"invited": len(d["participants"]), "responded": sum(1 for x in d["participants"] if x.get("responded_at")), "mode": current["settings"]["modes"][0],
                            "survey_closed": R.survey_closed(current),
                            "by_group": [{"group": n, "invited": sum(1 for x in d["participants"] if x["group_id"] == gid), "responded": sum(1 for x in d["participants"] if x["group_id"] == gid and x.get("responded_at"))} for gid, n in groups.items()]}
    sdoc = await db.col("scopes").find_one({"org_id": user.org_id, "fy": current["fy"], "status": "active"})
    if sdoc:
        out["scope"] = (await R._scope_payload(user.org_id, db.clean(sdoc)))["counts"] | {"fy": current["fy"], "total": len((await R._scope_payload(user.org_id, db.clean(sdoc)))["items"])}
    return out


# ---------------------------------------------------------------- organisation logo
MAX_LOGO = 1_500_000
LOGO_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=\r\n]+)$")


@router.get("/org/logo")
async def get_logo(user: User = Depends(current_user)):
    return {"logo": await R.logo_for(user.org_id)}


@router.put("/org/logo")
async def put_logo(body: dict, user: User = Depends(R.ADMIN)):
    data = str(body.get("data_url") or "")
    m = LOGO_RE.match(data)
    if not m:
        raise HTTPException(400, "Upload a PNG, JPEG, WebP or SVG image")
    try:
        raw = base64.b64decode(m.group(2), validate=False)
    except Exception:  # noqa: BLE001
        raise HTTPException(400, "The image could not be read")
    if len(raw) > MAX_LOGO:
        raise HTTPException(413, "The logo is larger than 1.5 MB - please upload a smaller file")
    await db.col("settings").update_one({"org_id": user.org_id}, {"$set": {"org_id": user.org_id, "logo": data, "updated_at": db.now()}}, upsert=True)
    await db.audit(user.org_id, user.email, "settings", "org", "logo", None, {"bytes": len(raw)})
    return {"logo": data}


@router.delete("/org/logo")
async def delete_logo(user: User = Depends(R.ADMIN)):
    await db.col("settings").update_one({"org_id": user.org_id}, {"$unset": {"logo": ""}})
    return {"logo": None}
