"""Sector cross-check before approval, the IRO scoring panel (several experts score each IRO, the median is used) and evidence files."""
from __future__ import annotations

import base64
import re
from statistics import median

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from ..core import db
from r2_storage import get_r2_storage
from ..adapters.base import get_adapter
from ..core.auth import User, current_user
from ..engine import scoring as sc
from ..reference import scales as scale_ref
from ..reference import sector_evidence as ev
from ..reference import sector_rules
from ..reference.topic_descriptions import describe as describe_topic
from . import routes as R

router = APIRouter(prefix="/api/materiality")
public = APIRouter(prefix="/api/materiality/panel")


# ---------------------------------------------------------------- sector cross-check
def sector_check(a: dict, d: dict, r: dict) -> dict:
    """Core topics of the sector that this assessment leaves out or finds not material. Comply or explain: each one can carry a reason,
    which is printed in the report. It informs the approver; it does not block approval."""
    notes = a.get("sector_notes") or {}
    rows = {x["topic_id"]: x for x in r["rows"]}
    items = []
    for t in ev.typical(a.get("sector"), a.get("subsector")):
        fam = t["family"]
        targets = set(R.gri.remap([fam], a.get("fy"))) | {fam}
        covering = [x for x in d["topics"] if x.get("family") in targets or targets & set(x.get("families") or [])]
        if any(rows.get(x["id"], {}).get("material") for x in covering):
            continue
        scored = [rows[x["id"]] for x in covering if x["id"] in rows]
        done = bool(scored) and all(x["complete"] for x in scored)
        items.append({**t, "gri_no": R.gri.remap([fam], a.get("fy"))[0], "status": "missing" if not covering else "not_material" if done else "unscored", "topic": covering[0]["name"] if covering else None,
                      "topic_id": covering[0]["id"] if covering else None, "complete": all(x["complete"] for x in scored) if scored else False,
                      "note": (notes.get(fam) or {}).get("reason", ""), "note_by": (notes.get(fam) or {}).get("by", "")})
    label = sector_rules.sector_label(a.get("sector"))
    return {"sector": label, "items": items, "open": sum(1 for i in items if not i["note"]),
            "published": any(i["published"] for i in items) or a.get("sector") in sector_rules.SECTOR_STANDARD,
            "basis": "GRI Sector Standard" if a.get("sector") in sector_rules.SECTOR_STANDARD else ev.OWN}


@router.get("/assessments/{aid}/sector-check")
async def get_sector_check(aid: str, user: User = Depends(current_user)):
    a = await R._assessment(user, aid)
    d = await R._load(user, a)
    return sector_check(a, d, R._results(a, d))


@router.put("/assessments/{aid}/sector-check")
async def note_sector_check(aid: str, body: dict, user: User = Depends(R.EDITOR)):
    a = await R._assessment(user, aid)
    R._unlocked(a)
    fam = str(body.get("family") or "")
    if fam not in {t["family"] for t in ev.typical(a.get("sector"), a.get("subsector"))}:
        raise HTTPException(400, "Not a core topic of this assessment's sector")
    notes = dict(a.get("sector_notes") or {})
    reason = str(body.get("reason") or "").strip()[:600]
    if reason:
        notes[fam] = {"reason": reason, "by": user.email, "at": db.now()}
    else:
        notes.pop(fam, None)
    await db.update_doc("assessments", user.org_id, aid, {"sector_notes": notes}, user.email)
    d = await R._load(user, a | {"sector_notes": notes})
    return sector_check(a | {"sector_notes": notes}, d, R._results(a, d))


# ---------------------------------------------------------------- IRO scoring panel
ROLES = ("both", "impact", "financial")
DIMS = ("scale", "scope", "irremediability", "likelihood", "magnitude")


def dims_for(iro: dict) -> list[str]:
    """The inputs this IRO needs, in the order they are asked."""
    if iro["kind"] in ("risk", "opportunity"):
        return ["magnitude", "likelihood"]
    out = ["scale", "scope"]
    if iro["kind"] == "impact_neg":
        out.append("irremediability")
    if iro.get("nature") == "potential":
        out.append("likelihood")
    return out


def _in_role(iro: dict, role: str) -> bool:
    fin = iro["kind"] in ("risk", "opportunity")
    return role == "both" or (role == "financial") == fin


def _complete(iro: dict, values: dict) -> bool:
    return all(values.get(k) is not None for k in dims_for(iro))


async def _panel_scores(org: str, aid: str) -> list[dict]:
    return [db.clean(x) async for x in db.col("iro_scores").find({"org_id": org, "assessment_id": aid})]


def consensus(iro: dict, scores: list[dict]) -> dict | None:
    """Median of the complete panel scores per input, with the spread (max - min). None when nobody has scored it fully."""
    full = [s for s in scores if s["iro_id"] == iro["id"] and _complete(iro, s["values"])]
    if not full:
        return None
    out = {}
    for k in dims_for(iro):
        vals = [float(s["values"][k]) for s in full]
        out[k] = {"median": round(median(vals), 1), "min": min(vals), "max": max(vals)}
    spread = max(v["max"] - v["min"] for v in out.values())
    return {"n": len(full), "dims": out, "spread": spread, "divergent": spread >= 2}


async def apply_consensus(org: str, a: dict, iro_ids: set[str] | None = None) -> None:
    """Write the panel median into each IRO (unless the team has set its own value), and keep the panel summary on the IRO."""
    scores = await _panel_scores(org, a["id"])
    for iro in await db.list_docs("iros", org, {"assessment_id": a["id"]}):
        if iro_ids is not None and iro["id"] not in iro_ids:
            continue
        c = consensus(iro, scores)
        if c is None:
            if iro.get("panel"):
                await db.update_doc("iros", org, iro["id"], {"panel": None}, "panel")
            continue
        data: dict = {"panel": c}
        if not iro.get("manual_lock"):
            data.update({k: v["median"] for k, v in c["dims"].items()})
            data["scored_by"] = f"Panel median ({c['n']} scorer{'s' if c['n'] != 1 else ''})"
        if any(iro.get(k) != v for k, v in data.items()):
            await db.update_doc("iros", org, iro["id"], data, "panel")


@router.get("/assessments/{aid}/panel")
async def get_panel(aid: str, user: User = Depends(R.EDITOR)):
    a = await R._assessment(user, aid)
    people = [p for p in await db.list_docs("participants", user.org_id, {"assessment_id": aid}) if p.get("audience") == "panel"]
    people.sort(key=lambda p: p["created_at"])
    scores = await _panel_scores(user.org_id, aid)
    iros = await db.list_docs("iros", user.org_id, {"assessment_id": aid})
    names = {p["id"]: p.get("name") or p["email"] for p in people}
    members = []
    for p in people:
        mine = [i for i in iros if _in_role(i, p.get("role", "both"))]
        done = sum(1 for i in mine if any(s["rater"] == p["id"] and s["iro_id"] == i["id"] and _complete(i, s["values"]) for s in scores))
        members.append({"id": p["id"], "name": p.get("name", ""), "email": p["email"], "role": p.get("role", "both"), "link": f"{R.settings.public_base_url}/materiality/panel/{p['token']}",
                        "submitted_at": p.get("responded_at"), "scored": done, "of": len(mine)})
    detail = {}
    for i in iros:
        rows = [{"by": names.get(s["rater"], "?"), "values": s["values"], "note": s.get("note", "")} for s in scores if s["iro_id"] == i["id"] and _complete(i, s["values"])]
        if rows:
            detail[i["id"]] = rows
    return {"members": members, "scores": detail, "locked": a["status"] == "approved"}


@router.post("/assessments/{aid}/panel")
async def add_panel_member(aid: str, body: dict, user: User = Depends(R.EDITOR)):
    a = await R._assessment(user, aid)
    R._unlocked(a)
    if a["type"] != "double":
        raise HTTPException(409, "The scoring panel belongs to double-materiality assessments")
    role = body.get("role") if body.get("role") in ROLES else "both"
    email = R._clean_email(body.get("email"))
    if email in await R._emails(user.org_id, aid, audience="panel"):
        raise HTTPException(409, "This email is already on the panel")
    p = await R._new_participant(user.org_id, aid, None, (body.get("name") or "").strip(), email, user.email, "panel")
    await db.col("participants").update_one({"org_id": user.org_id, "id": p["id"]}, {"$set": {"role": role}})
    return {"id": p["id"], "role": role}


@router.delete("/panel/{pid}")
async def remove_panel_member(pid: str, user: User = Depends(R.EDITOR)):
    p = await db.get_doc("participants", user.org_id, pid)
    if not p or p.get("audience") != "panel":
        raise HTTPException(404, "Panel member not found")
    a = await R._assessment(user, p["assessment_id"])
    R._unlocked(a)
    await db.col("iro_scores").delete_many({"org_id": user.org_id, "rater": pid})
    await db.col("tokens").delete_many({"org_id": user.org_id, "participant_id": pid})
    await db.delete_doc("participants", user.org_id, pid, user.email)
    await apply_consensus(user.org_id, a)
    return {"ok": True}


@router.post("/iros/{iid}/use-panel")
async def use_panel(iid: str, user: User = Depends(R.EDITOR)):
    """Drop the team's own value and go back to the panel median."""
    i = await db.get_doc("iros", user.org_id, iid)
    if not i:
        raise HTTPException(404, "IRO not found")
    a = await R._assessment(user, i["assessment_id"])
    R._unlocked(a)
    await db.update_doc("iros", user.org_id, iid, {"manual_lock": False}, user.email)
    await apply_consensus(user.org_id, a, {iid})
    return await db.get_doc("iros", user.org_id, iid)


async def _member(token: str) -> tuple[str, dict, dict]:
    org, p, a = await R._participant(token)
    if p.get("audience") != "panel":
        raise HTTPException(404, "This scoring link is not valid")
    return org, p, a


@public.get("/{token}")
async def panel_get(token: str):
    org, p, a = await _member(token)
    role = p.get("role", "both")
    topics = sorted(await db.list_docs("topics", org, {"assessment_id": a["id"]}), key=lambda t: t["created_at"])
    iros = sorted(await db.list_docs("iros", org, {"assessment_id": a["id"]}), key=lambda i: i["created_at"])
    mine = {s["iro_id"]: s for s in await _panel_scores(org, a["id"]) if s["rater"] == p["id"]}
    out = []
    for t in topics:
        rows = [{"id": i["id"], "kind": i["kind"], "nature": i.get("nature"), "title": i.get("title") or "(untitled)", "description": i.get("description", ""),
                 "human_rights": bool(i.get("human_rights")), "locations": i.get("locations") or [i.get("location", "own operations")], "horizon": i.get("horizon"),
                 "dims": dims_for(i), "values": (mine.get(i["id"]) or {}).get("values", {}), "note": (mine.get(i["id"]) or {}).get("note", "")}
                for i in iros if i["topic_id"] == t["id"] and _in_role(i, role)]
        if rows:
            fam = t.get("family")
            out.append({"id": t["id"], "name": t["name"], "description": describe_topic(fam, t["name"]) if fam else (t.get("description") or ""), "iros": rows})
    return {"organisation": (await get_adapter().get_org(org))["name"], "assessment": a["name"], "fy": a["fy"], "participant": p.get("name") or p["email"], "role": role,
            "closed": a["status"] == "approved", "submitted_at": p.get("responded_at"), "logo": await R.logo_for(org), "scales": scale_ref.merged(a["settings"].get("scale_defs")), "topics": out}


@public.post("/{token}")
async def panel_post(token: str, body: dict):
    """body: {scores: [{iro_id, values: {scale, scope, irremediability, likelihood, magnitude}, note}], draft}"""
    org, p, a = await _member(token)
    if a["status"] == "approved":
        raise HTTPException(409, "This assessment is approved and locked")
    role = p.get("role", "both")
    iros = {i["id"]: i for i in await db.list_docs("iros", org, {"assessment_id": a["id"]})}
    touched: set[str] = set()
    for s in body.get("scores") or []:
        iro = iros.get(s.get("iro_id"))
        if not iro or not _in_role(iro, role):
            raise HTTPException(400, "Unknown item")
        vals = {}
        for k in dims_for(iro):
            v = (s.get("values") or {}).get(k)
            if v in (None, ""):
                continue
            try:
                sc._check(v, k)
            except sc.ScoreError as e:
                raise HTTPException(400, str(e))
            vals[k] = float(v)
        q = {"org_id": org, "assessment_id": a["id"], "iro_id": iro["id"], "rater": p["id"]}
        if vals:
            doc = {**q, "values": vals, "note": str(s.get("note") or "")[:500], "updated_at": db.now()}
            if await db.col("iro_scores").find_one(q):
                await db.col("iro_scores").update_one(q, {"$set": doc})
            else:
                await db.col("iro_scores").insert_one({"id": db.new_id(), **doc})
        else:
            await db.col("iro_scores").delete_many(q)
        touched.add(iro["id"])
    if touched:
        await apply_consensus(org, a, touched)
    if not body.get("draft") and touched:
        await db.col("participants").update_one({"org_id": org, "id": p["id"]}, {"$set": {"responded_at": db.now()}})
        await db.audit(org, p.get("email", "panel"), "scores", a["id"], "survey", None, {"assessment_id": a["id"], "count": len(touched), "participant": (p.get("name") or p.get("email")) + " (scoring panel)"})
    return {"saved": len(touched)}


# ---------------------------------------------------------------- evidence files on an IRO
MAX_FILE = 5_000_000
FILE_TYPES = {"pdf": "application/pdf", "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "csv": "text/csv", "txt": "text/plain",
              "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}


@router.post("/iros/{iid}/files")
async def add_file(iid: str, body: dict, user: User = Depends(R.EDITOR)):
    """body: {name, data} where data is base64 (a data URL is accepted too). Stored with the assessment; 5 MB per file, 5 files per IRO."""
    i = await db.get_doc("iros", user.org_id, iid)
    if not i:
        raise HTTPException(404, "IRO not found")
    R._unlocked(await R._assessment(user, i["assessment_id"]))
    name = re.sub(r"[^\w .()\-]", "_", str(body.get("name") or "").strip())[:120]
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in FILE_TYPES:
        raise HTTPException(400, "Allowed file types: " + ", ".join(sorted(FILE_TYPES)))
    raw = str(body.get("data") or "")
    raw = raw.split(",", 1)[1] if raw.startswith("data:") and "," in raw else raw
    try:
        blob = base64.b64decode(raw, validate=True)
    except Exception:
        raise HTTPException(400, "The file could not be read")
    if not blob or len(blob) > MAX_FILE:
        raise HTTPException(400, "The file is empty or larger than 5 MB")
    files = list(i.get("attachments") or [])
    if len(files) >= 5:
        raise HTTPException(409, "An IRO can carry up to 5 files")
    fid = db.new_id()
    stored = await get_r2_storage().upload_file(blob, name, "esg_reporting_evidence", FILE_TYPES[ext], organization_id=user.org_id, subfolder=f"materiality/{i['assessment_id']}")
    if "key" not in stored:
        raise HTTPException(400, stored.get("error") or "The file could not be stored")
    await db.col("files").insert_one({"id": fid, "org_id": user.org_id, "assessment_id": i["assessment_id"], "iro_id": iid, "name": name, "type": FILE_TYPES[ext],
                                      "size": len(blob), "r2_key": stored["key"], "bucket_type": "esg_reporting_evidence", "by": user.email, "at": db.now()})
    files.append({"id": fid, "name": name, "size": len(blob), "by": user.email, "at": db.now()})
    return await db.update_doc("iros", user.org_id, iid, {"attachments": files}, user.email)


@router.get("/files/{fid}")
async def get_file(fid: str, user: User = Depends(current_user)):
    f = await db.col("files").find_one({"org_id": user.org_id, "id": fid})
    if not f:
        raise HTTPException(404, "File not found")
    content, _ = await get_r2_storage().get_file(f["bucket_type"], f["r2_key"])
    return Response(content, media_type=f["type"], headers={"Content-Disposition": f'attachment; filename="{f["name"]}"'})


@router.delete("/files/{fid}")
async def delete_file(fid: str, user: User = Depends(R.EDITOR)):
    f = await db.col("files").find_one({"org_id": user.org_id, "id": fid})
    if not f:
        raise HTTPException(404, "File not found")
    R._unlocked(await R._assessment(user, f["assessment_id"]))
    await get_r2_storage().delete_file(f["bucket_type"], f["r2_key"])
    await db.col("files").delete_many({"org_id": user.org_id, "id": fid})
    i = await db.get_doc("iros", user.org_id, f["iro_id"])
    if i:
        await db.update_doc("iros", user.org_id, i["id"], {"attachments": [x for x in (i.get("attachments") or []) if x["id"] != fid]}, user.email)
    return {"ok": True}
