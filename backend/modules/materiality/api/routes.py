"""REST API: /api/materiality/*  (auth: SustainRepo JWT; roles: admin > approver, assessor > viewer)."""
from __future__ import annotations

import asyncio
import re
import secrets
import time
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Response

from ..adapters.base import get_adapter
from ..custom_questions import topic_disclosure_id
from ..scope_service import find_scope, reportable_families
from ..core import db
from ..core.auth import User, current_user, require_role
from ..core import mailer
from ..core.config import settings
from ..engine import results as res
from ..engine import scope as scope_engine
from ..engine import scoring as sc
from ..reference import gri_catalog as gri
from ..reference import sector_rules

router = APIRouter(prefix="/api/materiality")

EDITOR = require_role("assessor")
APPROVER = require_role("approver")
ADMIN = require_role()  # admin only (require_role with no roles lets only admin through)

from ..reference import esrs_topics, iro_templates, sector_evidence, scales as scale_ref
from ..reference.topic_descriptions import describe as describe_topic

TYPES = ("traditional", "double", "financial")


# ---------------------------------------------------------------- helpers
def _default_settings(kind: str) -> dict:
    base = {"scale": 5, "modes": ["external"], "cutoff_rationale": ""}
    if kind == "financial":
        return {"scale": 5, "modes": ["manual"], "cutoff_rationale": "", **sc.DEFAULTS_FINANCIAL}
    intro = {"survey_about": "", "survey_instructions": "", "survey_contact": "", "survey_deadline": ""}
    if kind == "traditional":
        return {**base, **intro, **sc.DEFAULTS_TRADITIONAL, "criteria_weights": {c: 25.0 for c in sc.CRITERIA}, "business_mode": "manual"}
    return {**base, **intro, **sc.DEFAULTS_DOUBLE, "approach": "bottom-up", "framework": "GRI topics, ESRS-style scoring", "topic_list": "gri", "scale_defs": {}, "ask_financial": False, "value_chain": ["own operations", "upstream", "downstream"]}


MODES = ("external", "manual")  # external = stakeholders answer a survey; manual = the team enters the stakeholder scores
LEGACY_MODES = {"internal": "manual", "consultant": "manual"}


def _norm_modes(st: dict):
    m = st.get("modes")
    if isinstance(m, list) and len(m) == 1 and m[0] in LEGACY_MODES:
        st["modes"] = [LEGACY_MODES[m[0]]]


def _biz_survey(a: dict) -> bool:
    """Business-importance scores are collected by survey from business reviewers (traditional only)."""
    return a.get("type") == "traditional" and a["settings"].get("business_mode") == "survey"


def _apply_framework(st: dict, kind: str):
    if kind == "double":
        if st.get("topic_list", "gri") not in ("gri", "esrs"):
            raise HTTPException(400, "The topic list is GRI or ESRS")
        st["framework"] = f"{'ESRS' if st.get('topic_list') == 'esrs' else 'GRI'} topics, ESRS-style scoring"


def _check_modes(st: dict):
    _norm_modes(st)
    if st.get("business_mode", "manual") not in ("manual", "survey"):
        raise HTTPException(400, "Business scores are entered manually or collected by survey")
    m = st.get("modes")
    if not isinstance(m, list) or len(m) != 1 or m[0] not in MODES:
        raise HTTPException(400, "Choose how stakeholder data is entered: survey or manual entry")
    for v in (st.get("criteria_weights") or {}).values():
        if not (0 <= float(v) <= 100):
            raise HTTPException(400, "Weights are percentage points between 0 and 100")


async def _assessment(user: User, aid: str) -> dict:
    a = await db.get_doc("assessments", user.org_id, aid)
    if not a:
        raise HTTPException(404, "Assessment not found")
    _norm_modes(a["settings"])
    return a


def survey_closed(a: dict) -> bool:
    return a["status"] == "approved" or bool(a.get("survey_closed"))


async def snapshot(user: User, a: dict, label: str, kind: str, note: str = "") -> dict:
    """Immutable copy of the assessment (settings, topics, IROs, groups, scores, results) for version history."""
    d = await _load(user, a)
    return await db.insert_doc("versions", user.org_id, {"assessment_id": a["id"], "label": label, "kind": kind, "by": user.email, "note": note,
                                                         "snapshot": {"assessment": a, **d, "results": _results(a, d)}}, user.email)


def _unlocked(a: dict):
    if a["status"] == "approved":
        raise HTTPException(409, "Assessment is approved and locked. An admin must reopen it first.")


async def _load(user: User, a: dict) -> dict:
    q = {"assessment_id": a["id"]}
    topics = await db.list_docs("topics", user.org_id, q, sort="created_at")
    topics.sort(key=lambda t: t["created_at"])
    allg = await db.list_docs("groups", user.org_id, q, sort="created_at")
    for t in topics:
        t["gri_no"] = gri.std_no(t.get("family"), a.get("fy"))
    return {
        "topics": topics,
        "iros": await db.list_docs("iros", user.org_id, q, sort="created_at"),
        "groups": sorted([g for g in allg if g.get("audience") != "business"], key=lambda g: g["created_at"]),
        "bgroups": sorted([g for g in allg if g.get("audience") == "business"], key=lambda g: g["created_at"]),
        "participants": sorted([p for p in await db.list_docs("participants", user.org_id, q, sort="created_at") if p.get("audience") != "panel"], key=lambda g: g["created_at"]),
        "scores": await db.list_docs("scores", user.org_id, q),
    }


def _results(a: dict, d: dict) -> dict:
    rows = res.compute(a, d["topics"], d["iros"], d["groups"], d["scores"], d.get("bgroups"))
    return {"rows": rows, "summary": res.summary(rows)}


async def logo_for(org_id: str) -> str | None:
    """The organisation's profile logo as a data URL, or None (callers fall back to the SustainRepo logo)."""
    import base64
    import re as _re

    from r2_storage import get_r2_storage
    from shared.database.mongo import db as app_db

    org = await app_db.organizations.find_one({"id": org_id}, {"_id": 0, "logo": 1}) or {}
    m = _re.search(r"/files/([^/?#]+)", org.get("logo") or "")
    rec = m and await app_db.uploaded_files.find_one({"id": m.group(1), "organization_id": org_id}, {"_id": 0, "bucket_type": 1, "r2_key": 1})
    if not rec or not rec.get("r2_key"):
        return None
    try:
        content, content_type = await get_r2_storage().get_file(rec["bucket_type"], rec["r2_key"])
    except Exception:  # noqa: BLE001 - a missing logo must never break a page or report
        return None
    if not (content_type or "").startswith("image/") or len(content) > 1_500_000:
        return None
    return f"data:{content_type};base64,{base64.b64encode(content).decode()}"


def _logo_bytes(data_url: str | None) -> bytes | None:
    """PNG/JPEG logos can be placed in the PDF; SVG/WebP fall back to no org logo on the report."""
    import base64

    if data_url and data_url.startswith(("data:image/png", "data:image/jpeg", "data:image/jpg")):
        try:
            return base64.b64decode(data_url.split(",", 1)[1])
        except Exception:  # noqa: BLE001
            return None
    return None


async def _org_settings(org_id: str) -> dict:
    s = await db.col("settings").find_one({"org_id": org_id})
    return db.clean(s) or {"org_id": org_id, "always_on": [], "brsr_core": False}


def _material_topics(rows: list[dict], topics: list[dict]) -> list[dict]:
    by = {t["id"]: t for t in topics}
    return [{"id": r["topic_id"], "family": by[r["topic_id"]].get("family"), "families": by[r["topic_id"]].get("families"), "name": r["name"],
             "disclosures": by[r["topic_id"]].get("disclosures", []) + ([topic_disclosure_id(r["topic_id"])] if by[r["topic_id"]].get("questions") else [])}
            for r in rows if r["material"]]


async def _scope_overrides(org_id: str, fy: str) -> list[dict]:
    s = await db.col("scopes").find_one({"org_id": org_id, "fy": fy, "status": "active"})
    return list((s or {}).get("overrides") or [])


async def _scope_payload(org_id: str, sdoc: dict) -> dict:
    org = await _org_settings(org_id)
    ov = await _scope_overrides(org_id, sdoc["fy"])
    sp = scope_engine.build_scope(sdoc["material_topics"], sdoc["fy"], org.get("always_on"), org.get("brsr_core", False), ov)
    return {"approved": True, "assessment_id": sdoc["assessment_id"], "assessment_name": sdoc["assessment_name"], "type": sdoc["type"],
            "approved_at": sdoc["approved_at"], "approved_by": sdoc["approved_by"], "overrides": ov, **sp}


# ---------------------------------------------------------------- platform / dev
@router.get("/health")
async def health():
    return {"ok": True, "families": len(gri.FAMILIES)}


def _periods(org: dict) -> dict:
    """The reporting years this organisation can pick, in the same form the GHG records use ("FY 2026-2027" / "CY 2026")."""
    today = date.today()
    financial = org.get("reporting_year_type") == "financial_year"
    start = today.year if not financial or today.month >= 4 else today.year - 1
    make = (lambda y: f"FY {y}-{y + 1}") if financial else (lambda y: f"CY {y}")
    return {"type": "financial_year" if financial else "calendar_year", "label": "Financial year" if financial else "Calendar year",
            "options": [make(y) for y in range(start - 3, start + 2)], "current": make(start)}


@router.get("/me")
async def me(user: User = Depends(current_user)):
    org = await get_adapter().get_org(user.org_id)
    return {"user": user.__dict__, "org": org, "periods": _periods(org)}


@router.get("/library")
async def library(fy: str | None = None, user: User = Depends(current_user)):
    allowed = await reportable_families()
    return {"families": [{**f, "title": allowed[f["family"]]} for f in gri.library(fy) if f["family"] in allowed], "sectors": sector_rules.sectors(), "esrs_topics": esrs_topics.TOPICS,
            "scales": {"dimensions": scale_ref.DIMENSIONS, "defaults": scale_ref.DEFAULTS},
            "general": {k: {"year": v["year"], "disclosures": v["disclosures"]} for k, v in gri.GENERAL.items()}}


@router.get("/library/{family}")
async def library_family(family: str, fy: str | None = None, user: User = Depends(current_user)):
    f = gri.FAMILIES.get(family)
    if not f:
        raise HTTPException(404, "Unknown GRI topic")
    active = gri.active_standard(family)
    out = {**f, "versions": [active]}
    out["title"] = active.get("title") or f["title"]
    if fy:
        out["in_force"] = gri.standard_for(family, gri.fy_end(fy))["standard"]
    return out


def _suggestion_summary(sector: str | None, subsector: str | None, out: list[dict]) -> dict:
    secs = {x["key"]: x for x in sector_rules.sectors()}
    sec = secs.get(sector or "")
    sub = next((x for x in (sec or {}).get("subsectors", []) if x["key"] == subsector), None)
    count = lambda src: sum(1 for e in out if src in e["sources"])  # noqa: E731
    return {"total": len(out), "high": sum(1 for e in out if e["level"] == "high"), "medium": sum(1 for e in out if e["level"] == "medium"),
            "low": sum(1 for e in out if e["level"] == "low"), "from_sector": count("sector"), "from_subsector": count("subsector"),
            "from_signals": count("signal"), "from_baseline": count("baseline"), "sector_label": sec["label"] if sec else None,
            "subsector_label": sub["label"] if sub else None, "sector_source": sec["source"] if sec else None}


@router.get("/suggestions")
async def suggestions(sector: str | None = None, subsector: str | None = None, topic_list: str = "gri", fy: str | None = None, user: User = Depends(current_user)):
    ad = get_adapter()
    profile = await ad.get_profile(user.org_id)
    allowed = await reportable_families()
    raw = sector_rules.suggest(sector, profile, subsector)
    if topic_list == "esrs":
        out = [e for e in raw if any(t in allowed for t in gri.remap([e["family"]], fy))]
        for e in out:
            e["_legacy"] = e["family"]
    else:
        merged: dict[str, dict] = {}
        for e in raw:
            for t in gri.remap([e["family"]], fy):
                if t not in allowed:
                    continue
                m = merged.setdefault(t, {**e, "family": t, "_legacy": e["family"], "reasons": [], "sources": []})
                m["reasons"] += [r for r in e["reasons"] if r not in m["reasons"]]
                m["sources"] += [s for s in e["sources"] if s not in m["sources"]]
                if e["score"] > m["score"]:
                    m.update(score=e["score"], level=e["level"], _legacy=e["family"])
        out = sorted(merged.values(), key=lambda e: -e["score"])
    for e in out:
        f = gri.FAMILIES[e["family"] if e["family"] in gri.FAMILIES else e["_legacy"]]
        e.update(title=allowed.get(e["family"], f["title"]), theme=f["theme"], standard=f"GRI {e['family']}", esrs=f["esrs"], description=describe_topic(e["_legacy"], f["title"]))
    if topic_list == "esrs":
        out = esrs_topics.suggest(out)
    for e in out:
        x = sector_evidence.for_topic(sector, subsector, e.get("gri") or e.pop("_legacy", None) or e["family"])
        e.pop("_legacy", None)
        e.update(why=x["why"], typicality=x["typicality"], evidence_sources=x["sources"], published=x["published"])
    return {"sector": sector, "subsector": subsector, "profile": profile, "suggestions": out, "summary": _suggestion_summary(sector, subsector, out)}


# ---------------------------------------------------------------- org settings (always-on KPIs)
@router.get("/settings")
async def get_settings(user: User = Depends(current_user)):
    return {**await _org_settings(user.org_id), "brsr_core_ids": scope_engine.BRSR_CORE_PRESET}


@router.put("/settings")
async def put_settings(body: dict, user: User = Depends(ADMIN)):
    data = {"always_on": [str(x) for x in body.get("always_on", [])], "brsr_core": bool(body.get("brsr_core", False))}
    await db.col("settings").update_one({"org_id": user.org_id}, {"$set": {**data, "org_id": user.org_id, "updated_at": db.now()}}, upsert=True)
    await db.audit(user.org_id, user.email, "settings", "org", "update", None, data)
    return await _org_settings(user.org_id)


# ---------------------------------------------------------------- assessments
@router.get("/assessments")
async def list_assessments(user: User = Depends(current_user)):
    out = []
    for a in await db.list_docs("assessments", user.org_id):
        d = await _load(user, a)
        r = _results(a, d)
        parts = d["participants"]
        done = sum(1 for p in parts if p.get("responded_at"))
        out.append({**a, "summary": r["summary"], "participants": len(parts), "responded": done})
    return out



def _nice_date(v: str) -> str:
    try:
        return datetime.strptime(v, "%Y-%m-%d").strftime("%-d %B %Y")
    except ValueError:
        return v


@router.post("/assessments")
async def create_assessment(body: dict, user: User = Depends(EDITOR)):
    kind = body.get("type")
    if kind not in TYPES:
        raise HTTPException(400, "type must be 'traditional', 'double' or 'financial'")
    if not body.get("name"):
        raise HTTPException(400, "name is required")
    periods = _periods(await get_adapter().get_org(user.org_id))
    fy = body.get("fy") or periods["current"]
    if not re.fullmatch(r"FY \d{4}-\d{4}" if periods["type"] == "financial_year" else r"CY \d{4}", fy):
        raise HTTPException(400, f"The year must look like '{periods['current']}'")
    st = _default_settings(kind)
    st.update({k: v for k, v in (body.get("settings") or {}).items() if k in st})
    _check_modes(st)
    _apply_framework(st, kind)
    if not sector_rules.valid_sector(body.get("sector"), body.get("subsector")):
        raise HTTPException(400, "Choose the organisation's sector and sub-sector - topic suggestions depend on them")
    a = await db.insert_doc("assessments", user.org_id, {"name": body["name"], "type": kind, "fy": fy, "status": "draft", "settings": st, "step": 1,
                                                         "sector": body["sector"], "subsector": body.get("subsector"), "survey_token": secrets.token_urlsafe(12)}, user.email)
    src = body.get("copy_from")
    if src:
        old = await _assessment(user, src)
        if old["type"] == kind:
            d = await _load(user, old)
            gmap, tmap = {}, {}
            for g in d["groups"] + d["bgroups"]:
                n = await db.insert_doc("groups", user.org_id, {"assessment_id": a["id"], "name": g["name"], "weight": g["weight"], "audience": g.get("audience", "stakeholder")}, user.email)
                gmap[g["id"]] = n["id"]
            for t in d["topics"]:
                n = await db.insert_doc("topics", user.org_id, {k: v for k, v in t.items() if k not in ("id", "assessment_id", "org_id", "created_at", "updated_at", "created_by", "override", "td_impact", "td_financial", "fin_magnitude", "fin_likelihood", "fin_direction", "none_impact", "none_financial")} | {"assessment_id": a["id"]}, user.email)
                tmap[t["id"]] = n["id"]
            for i in d["iros"]:
                if i["topic_id"] in tmap:
                    await db.insert_doc("iros", user.org_id, {k: v for k, v in i.items() if k not in ("id", "org_id", "created_at", "updated_at", "created_by", "panel", "manual_lock", "attachments")} | {"assessment_id": a["id"], "topic_id": tmap[i["topic_id"]]}, user.email)
    return a


THRESHOLDS = ("x_threshold", "y_threshold", "impact_threshold", "financial_threshold")


def _scoring_started(d: dict) -> bool:
    """True once anything has been scored. From then on a cut-off can only be changed with a written reason (it is kept and printed in the report)."""
    return bool(d["scores"] or d["iros"] or any(t.get(k) is not None for t in d["topics"] for k in ("td_impact", "td_financial", "fin_magnitude", "fin_likelihood")))


def survey_link(a: dict) -> str:
    return f"{settings.public_base_url}/materiality/survey/a/{a['survey_token']}"


def business_link(a: dict) -> str | None:
    return f"{settings.public_base_url}/materiality/survey/a/{a['business_token']}" if a.get("business_token") else None


def personal_link(token: str) -> str:
    return f"{settings.public_base_url}/materiality/survey/{token}"


@router.get("/assessments/{aid}")
async def get_assessment(aid: str, user: User = Depends(current_user)):
    a = await _assessment(user, aid)
    if not a.get("survey_token"):  # assessments created before shared links existed
        a["survey_token"] = secrets.token_urlsafe(12)
        await db.col("assessments").update_one({"org_id": user.org_id, "id": aid}, {"$set": {"survey_token": a["survey_token"]}})
    if a["type"] == "traditional" and not a.get("business_token"):  # link for business reviewers (used when the option is switched on)
        a["business_token"] = secrets.token_urlsafe(12)
        await db.col("assessments").update_one({"org_id": user.org_id, "id": aid}, {"$set": {"business_token": a["business_token"]}})
    d = await _load(user, a)
    can_see = user.role in ("admin", "assessor")
    for p in d["participants"]:
        p["link"] = personal_link(p["token"]) if can_see else None
        if not can_see:
            p.pop("token", None)
    return {**a, **d, "results": _results(a, d), "survey_link": survey_link(a) if can_see else None,
            "business_link": business_link(a) if can_see else None, "scales": scale_ref.merged(a["settings"].get("scale_defs")),
            "cutoff_guidance": sector_evidence.cutoff_guidance(a["type"], a.get("sector")), "scoring_started": _scoring_started(d),
            "mail": {"configured": mailer.configured(), "from": mailer.sender() if can_see else None}}


@router.put("/assessments/{aid}")
async def update_assessment(aid: str, body: dict, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    data: dict = {}
    for k in ("name", "step"):
        if k in body:
            data[k] = body[k]
    if "sector" in body or "subsector" in body:
        sec, sub = body.get("sector", a.get("sector")), body.get("subsector", a.get("subsector"))
        if not sector_rules.valid_sector(sec, sub):
            raise HTTPException(400, "Choose a valid sector and sub-sector")
        data["sector"], data["subsector"] = sec, sub
    if "settings" in body:
        st = {**a["settings"]}
        for k, v in body["settings"].items():
            if k in _default_settings(a["type"]):
                st[k] = v
        _check_modes(st)
        if "scale_defs" in body["settings"]:
            try:
                st["scale_defs"] = scale_ref.clean(body["settings"]["scale_defs"])
            except ValueError as e:
                raise HTTPException(400, str(e))
        if st.get("topic_list") != a["settings"].get("topic_list") and a["type"] == "double":
            if await db.list_docs("topics", user.org_id, {"assessment_id": aid}):
                raise HTTPException(409, "The topic list (GRI or ESRS) can only be changed while the assessment has no topics")
        _apply_framework(st, a["type"])
        st["cutoff_rationale"] = str(st.get("cutoff_rationale") or "")[:1500]
        moved = {k: [a["settings"].get(k), st[k]] for k in THRESHOLDS if k in st and st[k] != a["settings"].get(k)}
        if moved:
            for k, (_old, new) in moved.items():
                if not isinstance(new, (int, float)) or not 1 <= new <= 5:
                    raise HTTPException(400, "A cut-off must be a number between 1 and 5")
            if _scoring_started(await _load(user, a)):
                reason = str(body.get("cutoff_reason") or "").strip()
                if not reason:
                    raise HTTPException(400, "Scoring has started, so changing a cut-off needs a written reason. It is kept in the history and printed in the report.")
                data["cutoff_changes"] = (a.get("cutoff_changes") or []) + [{"at": db.now(), "by": user.email, "changes": moved, "reason": reason[:600]}]
        data["settings"] = st
    return await db.update_doc("assessments", user.org_id, aid, data, user.email)


@router.delete("/assessments/{aid}")
async def delete_assessment(aid: str, user: User = Depends(ADMIN)):
    a = await _assessment(user, aid)
    if a["status"] == "approved":
        raise HTTPException(409, "Reopen the approved assessment before deleting it")
    for c in ("topics", "iros", "groups", "participants", "scores", "topic_suggestions", "iro_scores"):
        await db.col(c).delete_many({"org_id": user.org_id, "assessment_id": aid})
    await db.delete_doc("assessments", user.org_id, aid, user.email)
    return {"ok": True}


# ---------------------------------------------------------------- topics
def _topic_doc(aid: str, family: str | None, body: dict) -> dict:
    if body.get("esrs_code"):
        if body["esrs_code"] not in esrs_topics.BY_CODE:
            raise HTTPException(400, f"Unknown ESRS topic {body['esrs_code']}")
        return {"assessment_id": aid, **esrs_topics.topic_doc_fields(body["esrs_code"]), "source": body.get("source", "library"), "reasons": body.get("reasons", [])}
    if family:
        f = gri.FAMILIES.get(family)
        if not f:
            raise HTTPException(400, f"Unknown GRI topic family {family}")
        return {"assessment_id": aid, "family": family, "name": body.get("name") or f["title"], "theme": f["theme"], "esrs": f["esrs"],
                "standard_year": f["versions"][0]["year"], "disclosures": [], "source": body.get("source", "library"), "reasons": body.get("reasons", [])}
    if not body.get("name"):
        raise HTTPException(400, "A custom topic needs a name")
    section = body.get("section")
    if section not in CUSTOM_SECTIONS:
        raise HTTPException(400, "Choose where the topic belongs in GRI Reporting: Environment, Social or Governance")
    qs = _clean_questions(body.get("questions"))
    return {"assessment_id": aid, "family": None, "name": body["name"], "theme": CUSTOM_SECTIONS[section], "esrs": [], "description": str(body.get("description") or "").strip(),
            "section": section, "questions": qs, "disclosures": [], "narrative_only": not qs, "source": "custom", "reasons": []}


CUSTOM_SECTIONS = {"environment": "Environment", "social": "Social", "governance": "Governance"}


def _clean_questions(raw) -> list[dict]:
    out = []
    for q in raw or []:
        text = str((q or {}).get("text") or "").strip()
        if not text:
            continue
        if (q.get("type") or "text") not in ("text", "number"):
            raise HTTPException(400, "A question's answer must be text or a number")
        out.append({"id": q.get("id") or db.new_id()[:6], "text": text[:500], "type": q.get("type") or "text", "unit": str(q.get("unit") or "").strip()[:30]})
    if len(out) > 20:
        raise HTTPException(400, "A custom topic can have up to 20 questions")
    return out


async def _sync_custom_configs(org_id: str) -> None:
    """Make the questions of custom topics available in GRI Reporting (only this organization sees them)."""
    from shared.database.mongo import db as app_db
    from ..custom_questions import config_docs

    docs = [c for t in await db.list_docs("topics", org_id) if t.get("source") == "custom" for c in config_docs(org_id, t)]
    keys = [d["question_key"] for d in docs]
    for d in docs:
        await app_db.esg_question_configs.update_one({"question_key": d["question_key"]}, {"$set": d}, upsert=True)
    await app_db.esg_question_configs.delete_many({"organization_id": org_id, "custom_topic": True, "question_key": {"$nin": keys}})


@router.post("/assessments/{aid}/topics")
async def add_topic(aid: str, body: dict, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    existing = await db.list_docs("topics", user.org_id, {"assessment_id": aid})
    if body.get("family") and body["family"] not in await reportable_families():
        raise HTTPException(400, "This topic is not part of GRI Reporting")
    if body.get("family") and not body.get("name"):
        body = {**body, "name": (await reportable_families())[body["family"]]}
    if body.get("family") and any(t.get("family") == body["family"] for t in existing):
        raise HTTPException(409, "Topic already added")
    if body.get("esrs_code") and any(t.get("esrs_code") == body["esrs_code"] for t in existing):
        raise HTTPException(409, "Topic already added")
    if body.get("esrs_code") and a["settings"].get("topic_list") != "esrs":
        raise HTTPException(409, "This assessment uses the GRI topic list")
    if body.get("family") and a["settings"].get("topic_list") == "esrs":
        raise HTTPException(409, "This assessment uses the ESRS topic list: add an ESRS topic or a custom topic")
    return await db.insert_doc("topics", user.org_id, _topic_doc(aid, body.get("family"), body), user.email)


@router.post("/assessments/{aid}/topics/from-suggestions")
async def add_suggested(aid: str, body: dict, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    esrs = a["settings"].get("topic_list") == "esrs"
    have = {(t.get("esrs_code") if esrs else t.get("family")) for t in await db.list_docs("topics", user.org_id, {"assessment_id": aid})}
    allowed_families = await reportable_families()
    sug = {s["family"]: s for s in (await suggestions(a.get("sector"), a.get("subsector"), "esrs" if esrs else "gri", a["fy"], user=user))["suggestions"]}
    added = []
    for fam in body.get("families", []):
        if fam in have or fam not in (esrs_topics.BY_CODE if esrs else allowed_families):
            continue
        extra = {"source": "suggested", "reasons": sug.get(fam, {}).get("reasons", []), **({} if esrs else {"name": allowed_families[fam]})}
        added.append(await db.insert_doc("topics", user.org_id, _topic_doc(aid, None if esrs else fam, {**extra, **({"esrs_code": fam} if esrs else {})}), user.email))
    return {"added": len(added), "topics": added}


@router.put("/topics/{tid}")
async def update_topic(tid: str, body: dict, user: User = Depends(EDITOR)):
    t = await db.get_doc("topics", user.org_id, tid)
    if not t:
        raise HTTPException(404, "Topic not found")
    _unlocked(await _assessment(user, t["assessment_id"]))
    data = {k: body[k] for k in ("name", "td_impact", "td_financial", "fin_magnitude", "fin_likelihood", "fin_direction", "notes", "disclosures") if k in body}
    if t.get("source") == "custom":
        if "description" in body:
            data["description"] = str(body["description"] or "").strip()
        if "section" in body:
            if body["section"] not in CUSTOM_SECTIONS:
                raise HTTPException(400, "Choose Environment, Social or Governance")
            data.update(section=body["section"], theme=CUSTOM_SECTIONS[body["section"]])
        if "questions" in body:
            data["questions"] = _clean_questions(body["questions"])
            data["narrative_only"] = not data["questions"]
    for k in ("none_impact", "none_financial"):  # "we considered this side and found nothing significant"
        if k in body:
            data[k] = bool(body[k])
    if data.get("fin_direction") not in (None, "", "risk", "opportunity"):
        raise HTTPException(400, "direction must be risk or opportunity")
    for k in ("td_impact", "td_financial", "fin_magnitude", "fin_likelihood"):
        if data.get(k) not in (None, ""):
            try:
                sc._check(data[k], k)
            except sc.ScoreError as e:
                raise HTTPException(400, str(e))
    if "override" in body:
        ov = body["override"]
        if ov is None:
            data["override"] = None
        else:
            if not str(ov.get("justification", "")).strip():
                raise HTTPException(400, "A classification override needs a justification")
            data["override"] = {"material": bool(ov.get("material")), "justification": ov["justification"], "by": user.email, "at": db.now()}
    return await db.update_doc("topics", user.org_id, tid, data, user.email)


@router.delete("/topics/{tid}")
async def delete_topic(tid: str, user: User = Depends(EDITOR)):
    t = await db.get_doc("topics", user.org_id, tid)
    if not t:
        raise HTTPException(404, "Topic not found")
    _unlocked(await _assessment(user, t["assessment_id"]))
    await db.col("iros").delete_many({"org_id": user.org_id, "topic_id": tid})
    await db.col("scores").delete_many({"org_id": user.org_id, "topic_id": tid})
    await db.delete_doc("topics", user.org_id, tid, user.email)
    return {"ok": True}


# ---------------------------------------------------------------- IROs (double materiality)
IRO_FIELDS = ("kind", "nature", "title", "description", "human_rights", "scale", "scope", "irremediability", "likelihood", "magnitude",
              "location", "locations", "horizon", "evidence", "mitigation", "financial_effect", "scored_by")
STAGES = ("upstream", "own operations", "downstream")
HORIZONS = ("short", "medium", "long")


def _validate_iro(body: dict, st: dict) -> dict:
    kind = body.get("kind")
    if kind not in ("impact_pos", "impact_neg", "risk", "opportunity"):
        raise HTTPException(400, "kind must be impact_pos, impact_neg, risk or opportunity")
    data = {k: body[k] for k in IRO_FIELDS if k in body}
    # an IRO can arise in more than one value-chain stage; `location` (single, older records) is kept in step with the first stage
    locs = data.get("locations") if "locations" in body else ([data["location"]] if data.get("location") else None)
    if locs is not None:
        if not isinstance(locs, list) or not locs or any(x not in STAGES for x in locs):
            raise HTTPException(400, f"Choose where in the value chain it arises: one or more of {STAGES}")
        data["locations"] = [x for x in STAGES if x in locs]
        data["location"] = data["locations"][0]
    else:
        data["locations"], data["location"] = ["own operations"], "own operations"
    if data.get("horizon") not in (None, "") and data["horizon"] not in HORIZONS:
        raise HTTPException(400, f"horizon must be one of {HORIZONS}")
    data.setdefault("nature", "actual")
    if kind in ("risk", "opportunity"):
        data["nature"] = "potential"
    if kind != "impact_neg":
        data.pop("irremediability", None)
        data["human_rights"] = False
    if data["nature"] == "actual" and kind.startswith("impact"):
        data.pop("likelihood", None)
    try:
        sc.iro_score({**data}, st.get("severity_method", "mean"))
    except sc.ScoreError as e:
        raise HTTPException(400, str(e))
    return data


@router.post("/assessments/{aid}/topics/{tid}/iros")
async def add_iro(aid: str, tid: str, body: dict, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    if a["type"] != "double":
        raise HTTPException(409, "IROs belong to double-materiality assessments")
    if not await db.get_doc("topics", user.org_id, tid):
        raise HTTPException(404, "Topic not found")
    data = _validate_iro(body, a["settings"])
    data["scored_by"] = (str(data.get("scored_by") or "").strip() or user.email)[:120]
    for k in ("evidence", "mitigation", "financial_effect"):
        if k in data:
            data[k] = str(data[k] or "")[:1000]
    return await db.insert_doc("iros", user.org_id, {**data, "assessment_id": aid, "topic_id": tid}, user.email)


@router.put("/iros/{iid}")
async def update_iro(iid: str, body: dict, user: User = Depends(EDITOR)):
    i = await db.get_doc("iros", user.org_id, iid)
    if not i:
        raise HTTPException(404, "IRO not found")
    a = await _assessment(user, i["assessment_id"])
    _unlocked(a)
    data = _validate_iro({**i, **body}, a["settings"])
    changed = any(k in body and body[k] != i.get(k) for k in ("scale", "scope", "irremediability", "likelihood", "magnitude"))
    if i.get("panel") and changed:
        data["manual_lock"] = True  # the team's own value now stands; "use panel median" switches back
        if str(body.get("scored_by") or "").startswith("Panel median") or "scored_by" not in body:
            body = {**body, "scored_by": user.email}
            data["scored_by"] = user.email
    data["scored_by"] = (str(data.get("scored_by") or "").strip() or user.email)[:120]
    for k in ("evidence", "mitigation", "financial_effect"):
        if k in data:
            data[k] = str(data[k] or "")[:1000]
    return await db.update_doc("iros", user.org_id, iid, data, user.email)


@router.delete("/iros/{iid}")
async def delete_iro(iid: str, user: User = Depends(EDITOR)):
    i = await db.get_doc("iros", user.org_id, iid)
    if not i:
        raise HTTPException(404, "IRO not found")
    _unlocked(await _assessment(user, i["assessment_id"]))
    await db.delete_doc("iros", user.org_id, iid, user.email)
    return {"ok": True}


@router.get("/assessments/{aid}/topic-suggestions")
async def topic_suggestions(aid: str, user: User = Depends(EDITOR)):
    """Topics or impacts respondents say we missed. Names are shown to admins only; everyone else sees the group."""
    await _assessment(user, aid)
    people = {p["id"]: p for p in await db.list_docs("participants", user.org_id, {"assessment_id": aid})}
    gnames = {g["id"]: g["name"] for g in await db.list_docs("groups", user.org_id, {"assessment_id": aid})}
    out = []
    async for x in db.col("topic_suggestions").find({"org_id": user.org_id, "assessment_id": aid}).sort("created_at", -1):
        x = db.clean(x)
        p = people.get(x["participant_id"], {})
        out.append({"id": x["id"], "text": x["text"], "status": x["status"], "group": gnames.get(x.get("group_id"), "Business reviewers" if x.get("audience") == "business" else ""),
                    "by": (p.get("name") or p.get("email") or "") if user.role == "admin" else "", "at": x["created_at"]})
    return out


@router.post("/topic-suggestions/{sid}/accept")
async def accept_topic_suggestion(sid: str, user: User = Depends(EDITOR)):
    """Turn a respondent's suggestion into a custom topic (narrative only: map it to GRI disclosures afterwards if it needs KPIs)."""
    x = await db.col("topic_suggestions").find_one({"org_id": user.org_id, "id": sid})
    if not x:
        raise HTTPException(404, "Suggestion not found")
    a = await _assessment(user, x["assessment_id"])
    _unlocked(a)
    if not any(t["name"].lower() == x["text"].lower() for t in await db.list_docs("topics", user.org_id, {"assessment_id": a["id"]})):
        await db.insert_doc("topics", user.org_id, _topic_doc(a["id"], None, {"name": x["text"], "narrative_only": True, "theme": "Custom"}), user.email)
    await db.col("topic_suggestions").update_one({"org_id": user.org_id, "id": sid}, {"$set": {"status": "accepted"}})
    return {"ok": True}


@router.delete("/topic-suggestions/{sid}")
async def dismiss_topic_suggestion(sid: str, user: User = Depends(EDITOR)):
    x = await db.col("topic_suggestions").find_one({"org_id": user.org_id, "id": sid})
    if not x:
        raise HTTPException(404, "Suggestion not found")
    await db.col("topic_suggestions").update_one({"org_id": user.org_id, "id": sid}, {"$set": {"status": "dismissed"}})
    return {"ok": True}


@router.get("/assessments/{aid}/topics/{tid}/iro-suggestions")
async def iro_suggestions(aid: str, tid: str, user: User = Depends(current_user)):
    """Starter impacts, risks and opportunities for a topic (sector-specific first). No scores are pre-filled."""
    a = await _assessment(user, aid)
    t = await db.get_doc("topics", user.org_id, tid)
    if not t or t["assessment_id"] != aid:
        raise HTTPException(404, "Topic not found")
    fams = t.get("families") or ([t["family"]] if t.get("family") else [])
    out: list[dict] = []
    for f in (fams or [None]):
        title = gri.FAMILIES[f]["title"] if f in gri.FAMILIES else t["name"]
        for x in iro_templates.for_topic(f, title, a.get("sector")):
            if x["title"] not in {y["title"] for y in out}:
                out.append(x)
    have = {i["title"].strip().lower() for i in await db.list_docs("iros", user.org_id, {"assessment_id": aid, "topic_id": tid}) if i.get("title")}
    return [{**x, "added": x["title"].lower() in have} for x in out[:10]]


# ---------------------------------------------------------------- stakeholder groups & participants
def _equal_split(n: int) -> list[float]:
    """n percentage shares that add up to exactly 100 (e.g. 3 -> 33.4, 33.3, 33.3)."""
    if n <= 0:
        return []
    base = round(100 / n, 1)
    shares = [base] * n
    shares[0] = round(100 - base * (n - 1), 1)
    return shares


async def _equalise(org: str, aid: str, audience: str = "stakeholder"):
    gs = sorted([g for g in await db.list_docs("groups", org, {"assessment_id": aid}) if (g.get("audience") or "stakeholder") == audience], key=lambda g: g["created_at"])
    for g, w in zip(gs, _equal_split(len(gs))):
        await db.col("groups").update_one({"org_id": org, "id": g["id"]}, {"$set": {"weight": w, "updated_at": db.now()}})


def _check_weight(w) -> float:
    try:
        w = float(w)
    except (TypeError, ValueError):
        raise HTTPException(400, "weight must be a number")
    if not (0 <= w <= 100):
        raise HTTPException(400, "Weights are percentage points between 0 and 100")
    return round(w, 1)


def _ask(body: dict) -> str:
    """What a group is asked in a double-materiality survey: both parts, impact only (EHS / sustainability heads) or financial only (finance heads)."""
    if body.get("ask") in ("both", "impact", "financial"):
        return body["ask"]
    return "both" if body.get("ask_financial", True) else "impact"


@router.post("/assessments/{aid}/groups")
async def add_group(aid: str, body: dict, user: User = Depends(EDITOR)):
    _unlocked(await _assessment(user, aid))
    if not body.get("name"):
        raise HTTPException(400, "name is required")
    aud = "business" if body.get("audience") == "business" else "stakeholder"
    existing = [g for g in await db.list_docs("groups", user.org_id, {"assessment_id": aid}) if (g.get("audience") or "stakeholder") == aud]
    if any(g["name"].lower() == body["name"].strip().lower() for g in existing):
        raise HTTPException(409, "A group with this name already exists")
    was_equal = len({g["weight"] for g in existing}) <= 1
    g = await db.insert_doc("groups", user.org_id, {"assessment_id": aid, "name": body["name"].strip(), "weight": _check_weight(body.get("weight", 0)),
                                                    "ask_financial": _ask(body) != "impact", "ask": _ask(body), "audience": aud}, user.email)
    if "weight" not in body and was_equal:  # untouched weights stay an equal split of 100%
        await _equalise(user.org_id, aid, aud)
    return await db.get_doc("groups", user.org_id, g["id"])


@router.post("/assessments/{aid}/groups/equalise")
async def equalise_groups(aid: str, audience: str = "stakeholder", user: User = Depends(EDITOR)):
    _unlocked(await _assessment(user, aid))
    await _equalise(user.org_id, aid, "business" if audience == "business" else "stakeholder")
    return {"ok": True}


@router.put("/groups/{gid}")
async def update_group(gid: str, body: dict, user: User = Depends(EDITOR)):
    g = await db.get_doc("groups", user.org_id, gid)
    if not g:
        raise HTTPException(404, "Group not found")
    _unlocked(await _assessment(user, g["assessment_id"]))
    data = {k: body[k] for k in ("name", "weight") if k in body}
    if "ask" in body or "ask_financial" in body:
        data["ask"] = _ask(body)
        data["ask_financial"] = data["ask"] != "impact"
    if "weight" in data:
        data["weight"] = _check_weight(data["weight"])
    return await db.update_doc("groups", user.org_id, gid, data, user.email)


@router.delete("/groups/{gid}")
async def delete_group(gid: str, user: User = Depends(EDITOR)):
    g = await db.get_doc("groups", user.org_id, gid)
    if not g:
        raise HTTPException(404, "Group not found")
    _unlocked(await _assessment(user, g["assessment_id"]))
    await db.col("participants").delete_many({"org_id": user.org_id, "group_id": gid})
    await db.col("scores").delete_many({"org_id": user.org_id, "group_id": gid})
    await db.delete_doc("groups", user.org_id, gid, user.email)
    return {"ok": True}


EMAIL_RE = re.compile(r"^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$")


async def _new_participant(org: str, aid: str, group_id: str | None, name: str, email: str, by: str, audience: str = "stakeholder") -> dict:
    token = secrets.token_urlsafe(16)
    p = await db.insert_doc("participants", org, {"assessment_id": aid, "group_id": group_id, "audience": audience, "name": name, "email": email, "token": token,
                                                  "responded_at": None, "last_email_at": None, "last_email_status": None, "email_count": 0}, by)
    return p


async def _emails(org: str, aid: str, exclude: str | None = None, audience: str | None = None) -> set[str]:
    return {p["email"].lower() for p in await db.list_docs("participants", org, {"assessment_id": aid})
            if p["id"] != exclude and (audience is None or (p.get("audience") or "stakeholder") == audience)}


def _clean_email(v) -> str:
    e = str(v or "").strip().lower()
    if not EMAIL_RE.match(e):
        raise HTTPException(400, f"'{v}' is not a valid email address")
    return e


@router.post("/assessments/{aid}/participants")
async def add_participant(aid: str, body: dict, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    business = body.get("audience") == "business"
    if business and not _biz_survey(a):
        raise HTTPException(409, "Business reviewers are used in a traditional assessment where business scores are collected by survey")
    g = await db.get_doc("groups", user.org_id, body.get("group_id", ""))
    if not g or g["assessment_id"] != aid or (g.get("audience") == "business") != business:
        raise HTTPException(400, "Pick a business group of this assessment" if business else "Pick a stakeholder group of this assessment")
    email = _clean_email(body.get("email"))
    if email in await _emails(user.org_id, aid, audience="business" if business else "stakeholder"):
        raise HTTPException(409, "This email is already on the list")
    p = await _new_participant(user.org_id, aid, g["id"] if g else None, (body.get("name") or "").strip(), email, user.email, "business" if business else "stakeholder")
    return {**p, "link": personal_link(p["token"])}


@router.put("/participants/{pid}")
async def update_participant(pid: str, body: dict, user: User = Depends(EDITOR)):
    p = await db.get_doc("participants", user.org_id, pid)
    if not p:
        raise HTTPException(404, "Participant not found")
    _unlocked(await _assessment(user, p["assessment_id"]))
    data: dict = {}
    if "email" in body:
        data["email"] = _clean_email(body["email"])
        if data["email"] in await _emails(user.org_id, p["assessment_id"], exclude=pid, audience=p.get("audience") or "stakeholder"):
            raise HTTPException(409, "This email is already on the list")
    if "name" in body:
        data["name"] = str(body["name"]).strip()
    if "group_id" in body:
        g = await db.get_doc("groups", user.org_id, body["group_id"])
        if not g or g["assessment_id"] != p["assessment_id"] or (g.get("audience") == "business") != (p.get("audience") == "business"):
            raise HTTPException(400, "Pick a group of the right kind in this assessment")
        data["group_id"] = g["id"]
        if g["id"] != p["group_id"]:  # answers already given belong to the old group
            await db.col("scores").update_many({"org_id": user.org_id, "rater": pid}, {"$set": {"group_id": g["id"]}})
    return await db.update_doc("participants", user.org_id, pid, data, user.email)


@router.delete("/participants/{pid}")
async def delete_participant(pid: str, user: User = Depends(EDITOR)):
    p = await db.get_doc("participants", user.org_id, pid)
    if not p:
        raise HTTPException(404, "Participant not found")
    _unlocked(await _assessment(user, p["assessment_id"]))
    await db.col("scores").delete_many({"org_id": user.org_id, "rater": pid})
    await db.delete_doc("participants", user.org_id, pid, user.email)
    return {"ok": True}


@router.post("/assessments/{aid}/participants/bulk")
async def bulk_participants(aid: str, body: dict, user: User = Depends(EDITOR)):
    """Bulk add. body: {group_id?: str, rows: [{email, name?, group?}]}.
    With group_id every row joins that group; without it each row needs a `group` (created if it does not exist yet)."""
    _unlocked(await _assessment(user, aid))
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(400, "No rows to add")
    if len(rows) > 2000:
        raise HTTPException(400, "Upload at most 2000 rows at a time")
    groups = {g["name"].lower(): g for g in await db.list_docs("groups", user.org_id, {"assessment_id": aid})}
    was_equal = len({g["weight"] for g in groups.values()}) <= 1
    fixed = None
    if body.get("group_id"):
        fixed = await db.get_doc("groups", user.org_id, body["group_id"])
        if not fixed or fixed["assessment_id"] != aid:
            raise HTTPException(400, "Pick a stakeholder group of this assessment")
    seen = await _emails(user.org_id, aid)
    added, skipped, created = 0, [], []
    for i, r in enumerate(rows, 1):
        raw = str(r.get("email") or "").strip()
        email = raw.lower()
        if not EMAIL_RE.match(email):
            skipped.append({"row": i, "email": raw, "reason": "Not a valid email address"})
            continue
        if email in seen:
            skipped.append({"row": i, "email": raw, "reason": "Already on the list"})
            continue
        if fixed:
            g = fixed
        else:
            gname = str(r.get("group") or "").strip()
            if not gname:
                skipped.append({"row": i, "email": raw, "reason": "Missing stakeholder group"})
                continue
            g = groups.get(gname.lower())
            if not g:
                g = await db.insert_doc("groups", user.org_id, {"assessment_id": aid, "name": gname, "weight": 0.0, "ask_financial": True}, user.email)
                groups[gname.lower()] = g
                created.append(gname)
        await _new_participant(user.org_id, aid, g["id"], str(r.get("name") or "").strip(), email, user.email)
        seen.add(email)
        added += 1
    if created and was_equal:
        await _equalise(user.org_id, aid)
    return {"added": added, "skipped": skipped, "groups_created": created}


# ---- email invitations
def _invite_message(org_name: str, a: dict, p: dict, reminder: bool) -> tuple[str, str, str]:
    link = personal_link(p["token"])
    who = p.get("name") or "there"
    role = "as a leader of the business" if p.get("audience") == "business" else "as a stakeholder"
    subject = ("Reminder: " if reminder else "") + f"{org_name} - your input on our material sustainability topics ({a['fy']})"
    text = (f"Hello {who},\n\n{org_name} is deciding which sustainability topics matter most, and your view {role} counts. "
            f"The survey takes about 5-10 minutes.\n\nOpen your personal link:\n{link}\n\n"
            f"You can come back and change your answers until the assessment closes. Please do not forward this link.\n\nThank you,\n{org_name} Sustainability team")
    html = (f"<div style='font-family:Inter,Arial,sans-serif;max-width:560px;color:#1f2937'>"
            f"<h2 style='color:#14532d'>{org_name}: your view matters</h2><p>Hello {who},</p>"
            f"<p>{org_name} is deciding which sustainability topics matter most, and your input {role} counts. The survey takes about 5-10 minutes.</p>"
            f"<p><a href='{link}' style='background:#14532d;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;display:inline-block'>Open the survey</a></p>"
            f"<p style='font-size:13px;color:#64748b'>This is your personal link - please do not forward it. You can return and change your answers until the assessment closes.<br>{link}</p>"
            f"<p>Thank you,<br>{org_name} Sustainability team</p></div>")
    return subject, text, html


@router.get("/mail/status")
async def mail_status(user: User = Depends(EDITOR)):
    return {"configured": mailer.configured(), "from": mailer.sender() or None}


@router.post("/assessments/{aid}/invitations")
async def send_invitations(aid: str, body: dict | None = None, user: User = Depends(EDITOR)):
    """Email each participant their personal survey link. body: {participant_ids?: [..]} (default: everyone who has not responded)."""
    body = body or {}
    a = await _assessment(user, aid)
    _unlocked(a)
    if a["settings"]["modes"][0] != "external" and not _biz_survey(a):
        raise HTTPException(409, "Invitations are only used when views are collected by survey")
    if survey_closed(a):
        raise HTTPException(409, "The survey is closed - reopen it before sending invitations")
    org_name = (await get_adapter().get_org(user.org_id))["name"]
    parts = sorted([p for p in await db.list_docs("participants", user.org_id, {"assessment_id": aid}) if p.get("audience") != "panel"], key=lambda x: x["created_at"])  # the scoring panel gets its links from the team, not by survey email
    ids = set(body.get("participant_ids") or [])
    ext = a["settings"]["modes"][0] == "external"
    biz_on = _biz_survey(a)
    live = [p for p in parts if (p.get("audience") == "business" and biz_on) or (p.get("audience") != "business" and ext)]
    parts = [p for p in live if p["id"] in ids] if ids else [p for p in live if not p.get("responded_at")]
    if not parts:
        raise HTTPException(400, "Nobody to invite - everyone has already responded or the list is empty")
    results, sent, failed, logged = [], 0, 0, 0
    for p in parts:
        reminder = bool(p.get("email_count"))
        subject, text, html = _invite_message(org_name, a, p, reminder)
        if mailer.configured():
            try:
                await mailer.send(p["email"], subject, html)
                status, err = "sent", None
                sent += 1
            except Exception as e:  # noqa: BLE001 - report any SMTP/network failure per recipient
                status, err = "failed", str(e)[:300]
                failed += 1
        else:
            status, err = "not_configured", "Email is not configured on the server: logged to the outbox only"
            logged += 1
        await db.audit(user.org_id, user.email, "outbox", aid, "send", None, {"assessment_id": aid, "participant_id": p["id"], "to": p["email"],
                                                                              "subject": subject, "body": text, "status": status, "error": err})
        await db.col("participants").update_one({"org_id": user.org_id, "id": p["id"]}, {"$set": {
            "last_email_at": db.now(), "last_email_status": status, "email_count": (p.get("email_count") or 0) + (1 if status != "failed" else 0)}})
        results.append({"email": p["email"], "status": status, "error": err})
    return {"configured": mailer.configured(), "sent": sent, "failed": failed, "logged": logged, "results": results}


@router.post("/assessments/{aid}/survey/close")
async def close_survey(aid: str, user: User = Depends(EDITOR)):
    """Freeze stakeholder answers so the numbers stay stable while the team analyses them. Reversible."""
    a = await _assessment(user, aid)
    _unlocked(a)
    return await db.update_doc("assessments", user.org_id, aid, {"survey_closed": True, "survey_closed_at": db.now(), "survey_closed_by": user.email}, user.email)


@router.post("/assessments/{aid}/survey/open")
async def open_survey(aid: str, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    return await db.update_doc("assessments", user.org_id, aid, {"survey_closed": False}, user.email)


@router.get("/assessments/{aid}/outbox")
async def outbox(aid: str, user: User = Depends(EDITOR)):
    await _assessment(user, aid)
    cur = db.col("audit").find({"org_id": user.org_id, "entity": "outbox", "entity_id": aid}).sort("at", -1).limit(200)
    return [{"id": d["id"], **d["after"], "at": d["at"], "by": d["user"]} async for d in cur]


# ---------------------------------------------------------------- scores
async def upsert_score(org_id: str, aid: str, rec: dict, user: str):
    key = {"org_id": org_id, "assessment_id": aid, "topic_id": rec["topic_id"], "kind": rec["kind"], "rater": rec["rater"],
           "group_id": rec.get("group_id"), "criterion": rec.get("criterion")}
    doc = {**key, "value": float(rec["value"]), "comment": rec.get("comment", ""), "source": rec["source"], "updated_at": db.now()}
    if rec.get("entered_by"):
        doc["entered_by"] = rec["entered_by"]
    existing = await db.col("scores").find_one(key)
    if existing:
        await db.col("scores").update_one(key, {"$set": doc})
    else:
        await db.col("scores").insert_one({"id": db.new_id(), **doc, "created_at": db.now(), "created_by": user})


DBL_KINDS = ("stakeholder_impact", "stakeholder_financial")


@router.put("/assessments/{aid}/scores")
async def put_scores(aid: str, body: dict, user: User = Depends(EDITOR)):
    """body: {entered_by?: str, scores: [{topic_id, kind, value, group_id?, criterion?, comment?}]}.

    Business-importance scores are always entered in-app. Stakeholder views follow the assessment's data entry type:
    manual -> entered here by the team (`entered_by` records who/what the view came from), survey -> collected by survey only.
    """
    a = await _assessment(user, aid)
    _unlocked(a)
    mode = a["settings"]["modes"][0]
    entered_by = (str(body.get("entered_by") or "").strip() or user.email)[:200]
    topics = {t["id"] for t in await db.list_docs("topics", user.org_id, {"assessment_id": aid})}
    allg = await db.list_docs("groups", user.org_id, {"assessment_id": aid})
    groups = {g["id"] for g in allg if g.get("audience") != "business"}
    bgroups = {g["id"] for g in allg if g.get("audience") == "business"}
    n = 0
    for s_ in body.get("scores", []):
        if s_.get("topic_id") not in topics:
            raise HTTPException(400, "Unknown topic")
        kind = s_.get("kind")
        if a["type"] == "financial":
            raise HTTPException(409, "Financial materiality is scored per topic (magnitude and likelihood), not through stakeholder scores")
        ok_kinds = ("stakeholder", "business") if a["type"] == "traditional" else DBL_KINDS
        if kind not in ok_kinds:
            raise HTTPException(400, f"kind must be one of {ok_kinds}")
        if kind != "business" and mode == "external":
            raise HTTPException(409, "Stakeholder views are collected through the survey link for this assessment")
        if kind != "business" and s_.get("group_id") not in groups:
            raise HTTPException(400, "Stakeholder scores need a valid group_id")
        if kind == "business" and s_.get("criterion") not in sc.CRITERIA:
            raise HTTPException(400, f"business scores need a criterion in {sc.CRITERIA}")
        if kind == "business" and s_.get("group_id") and s_["group_id"] not in bgroups:
            raise HTTPException(400, "Unknown business group")
        if kind == "business" and a["type"] == "traditional" and _biz_survey(a) and s_.get("group_id"):
            raise HTTPException(409, "Business groups answer through the business survey for this assessment")
        try:
            sc._check(s_.get("value"), "value")
        except sc.ScoreError as e:
            raise HTTPException(400, str(e))
        rater = (f"manual:{s_['group_id']}" if s_.get("group_id") else "manual:team") if kind == "business" else f"manual:{s_.get('group_id')}"
        await upsert_score(user.org_id, aid, {**s_, "value": round(float(s_["value"]), 2), "rater": rater, "source": "manual", "entered_by": entered_by}, user.email)
        n += 1
    if n:
        await db.audit(user.org_id, user.email, "scores", aid, "save", None, {"assessment_id": aid, "count": n, "entered_by": entered_by})
    return {"saved": n}


# ---------------------------------------------------------------- results / lifecycle
@router.get("/assessments/{aid}/results")
async def results(aid: str, x_threshold: float | None = None, y_threshold: float | None = None, impact_threshold: float | None = None,
                  financial_threshold: float | None = None, user: User = Depends(current_user)):
    """Live what-if: thresholds passed as query params are applied without saving."""
    a = await _assessment(user, aid)
    for k, v in (("x_threshold", x_threshold), ("y_threshold", y_threshold), ("impact_threshold", impact_threshold), ("financial_threshold", financial_threshold)):
        if v is not None and k in a["settings"]:
            a["settings"][k] = v
    return _results(a, await _load(user, a))


@router.post("/assessments/{aid}/submit")
async def submit(aid: str, user: User = Depends(EDITOR)):
    a = await _assessment(user, aid)
    _unlocked(a)
    r = _results(a, await _load(user, a))
    if not r["rows"]:
        raise HTTPException(400, "Add topics first")
    await snapshot(user, a, f"Submitted for review {db.now()[:10]}", "submit")
    return await db.update_doc("assessments", user.org_id, aid, {"status": "in_review", "submitted_by": user.email}, user.email)


@router.post("/assessments/{aid}/approve")
async def approve(aid: str, body: dict | None = None, user: User = Depends(APPROVER)):
    a = await _assessment(user, aid)
    if a["status"] == "approved":
        raise HTTPException(409, "Already approved")
    d = await _load(user, a)
    r = _results(a, d)
    open_ = [x["name"] for x in r["rows"] if not x["complete"]]
    if not r["rows"] or open_:
        raise HTTPException(400, "Every topic needs scores (or a justified override) before approval: " + ", ".join(open_))
    gaps = [{"topic": x["name"], "sides": x["unassessed"]} for x in r["rows"] if x.get("unassessed")]
    if gaps:
        raise HTTPException(400, "Some topics have one side that was never assessed. Add an impact, risk or opportunity for it, or confirm that it was considered and nothing significant was found: " + "; ".join(f"{g['topic']} ({', '.join(map(str, g['sides']))})" for g in gaps))
    if r["summary"]["material"] == 0:
        raise HTTPException(400, "No topic is material - adjust thresholds or document an override before approving")
    mats = _material_topics(r["rows"], d["topics"])
    first = not a.get("first_published_at")
    if first:
        await db.col("assessments").update_one({"org_id": user.org_id, "id": aid}, {"$set": {"first_published_at": db.now()}})
        await db.audit(user.org_id, user.email, "assessments", aid, "first_publish", None, {"name": a["name"], "fy": a["fy"], "type": a["type"]})
    # a newer approval for the same FY supersedes the old one
    prev = await db.col("scopes").find_one({"org_id": user.org_id, "fy": a["fy"], "status": "active"})
    await db.col("scopes").update_many({"org_id": user.org_id, "fy": a["fy"], "status": "active"}, {"$set": {"status": "superseded"}})
    sdoc = await db.insert_doc("scopes", user.org_id, {"fy": a["fy"], "assessment_id": aid, "assessment_name": a["name"], "type": a["type"], "status": "active",
                                                       "material_topics": mats, "approved_at": db.now(), "approved_by": user.email, "seq": time.time_ns(),
                                                       "overrides": list((prev or {}).get("overrides") or [])}, user.email)
    await _sync_custom_configs(user.org_id)
    await db.insert_doc("versions", user.org_id, {"assessment_id": aid, "label": f"Published {db.now()[:10]}", "by": user.email,
                                                  "kind": "approval", "note": str((body or {}).get("note") or "")[:600], "snapshot": {"assessment": a, **d, "results": r}, "scope_id": sdoc["id"]}, user.email)
    updated = await db.update_doc("assessments", user.org_id, aid, {"status": "approved", "approved_by": user.email, "approved_at": db.now(), "approved_seq": time.time_ns(),
                                                                    "approval_note": (body or {}).get("note", "")}, user.email, silent=first)
    return {"assessment": updated, "scope": await _scope_payload(user.org_id, sdoc)}


@router.post("/assessments/{aid}/reopen")
async def reopen(aid: str, body: dict, user: User = Depends(ADMIN)):
    a = await _assessment(user, aid)
    if a["status"] != "approved":
        raise HTTPException(409, "Only an approved assessment can be reopened")
    if not str(body.get("reason", "")).strip():
        raise HTTPException(400, "A reason is required to reopen an approved assessment")
    await db.col("scopes").update_many({"org_id": user.org_id, "assessment_id": aid, "status": "active"}, {"$set": {"status": "withdrawn"}})
    await db.audit(user.org_id, user.email, "assessments", aid, "reopen", None, {"reason": body["reason"], "assessment_id": aid})
    return await db.update_doc("assessments", user.org_id, aid, {"status": "draft", "reopen_reason": body["reason"]}, user.email)


@router.get("/assessments/{aid}/versions")
async def versions(aid: str, user: User = Depends(current_user)):
    await _assessment(user, aid)
    vs = await db.list_docs("versions", user.org_id, {"assessment_id": aid}, sort="created_at")
    return [{k: v for k, v in x.items() if k != "snapshot"} | {"material": x["snapshot"]["results"]["summary"]["material"]} for x in vs]


# ---------------------------------------------------------------- reporting scope (what the host app consumes)
@router.get("/scope")
async def get_scope(fy: str, user: User = Depends(current_user)):
    """Disclosures SustainRepo should ask for in `fy`. approved=false means: show everything (no gating yet)."""
    s, carried = await find_scope(user.org_id, fy)
    if not s:
        return {"approved": False, "fy": fy, "items": [], "match_ids": [], "message": "Materiality not yet approved for this financial year"}
    return {**await _scope_payload(user.org_id, db.clean(s)), "fy": fy, "carried_from": s["fy"] if carried else None}


@router.post("/scope/reconfirm")
async def reconfirm_scope(body: dict, user: User = Depends(ADMIN)):
    """The material topics were reviewed and still hold for this year: the last approved scope is approved again for it."""
    fy = body.get("fy")
    s, carried = await find_scope(user.org_id, fy)
    if not s or not carried:
        raise HTTPException(409, "There is no earlier approved scope to reconfirm for this year")
    await db.insert_doc("scopes", user.org_id, {"fy": fy, "assessment_id": s["assessment_id"], "assessment_name": s["assessment_name"], "type": s["type"], "status": "active",
                                                "material_topics": s["material_topics"], "approved_at": db.now(), "approved_by": user.email, "seq": time.time_ns(),
                                                "reconfirmed_from": s["fy"], "overrides": list(s.get("overrides") or [])}, user.email)
    await db.audit(user.org_id, user.email, "scope", fy, "reconfirm", None, {"from": s["fy"]})
    return await get_scope(fy, user)


@router.get("/scope/check")
async def scope_check(fy: str, kpi_id: str, user: User = Depends(current_user)):
    s = await get_scope(fy, user)
    if not s["approved"]:
        return {"in_scope": True, "gated": False}
    item = next((i for i in s["items"] if i["id"] == kpi_id), None)
    return {"in_scope": item is not None, "gated": True, "reason": item["reason"] if item else None, "why": item["why"] if item else None}


@router.get("/scope/preview")
async def scope_preview(aid: str, user: User = Depends(current_user)):
    a = await _assessment(user, aid)
    d = await _load(user, a)
    r = _results(a, d)
    org = await _org_settings(user.org_id)
    return scope_engine.build_scope(_material_topics(r["rows"], d["topics"]), a["fy"], org.get("always_on"), org.get("brsr_core", False),
                                    await _scope_overrides(user.org_id, a["fy"]))


@router.post("/scope/overrides")
async def add_override(body: dict, user: User = Depends(ADMIN)):
    if body.get("action") not in ("include", "exclude"):
        raise HTTPException(400, "action must be include or exclude")
    if not str(body.get("reason", "")).strip():
        raise HTTPException(400, "A reason is required for every override")
    fy, did = body.get("fy"), body.get("disclosure")
    if not fy or not did:
        raise HTTPException(400, "fy and disclosure are required")
    if body["action"] == "exclude" and did in dict(scope_engine.mandatory_ids((await _org_settings(user.org_id)).get("always_on"), (await _org_settings(user.org_id)).get("brsr_core", False))):
        raise HTTPException(409, "Mandatory disclosures cannot be excluded")
    s = await db.col("scopes").find_one({"org_id": user.org_id, "fy": fy, "status": "active"})
    if not s:
        raise HTTPException(409, "Publish an assessment for this financial year before changing its reporting scope")
    ov = {"id": db.new_id(), "disclosure": did, "action": body["action"], "reason": body["reason"], "by": user.email, "created_at": db.now()}
    await db.update_doc("scopes", user.org_id, s["id"], {"overrides": [o for o in s.get("overrides") or [] if o["disclosure"] != did] + [ov]}, user.email)
    return ov


@router.delete("/scope/overrides/{oid}")
async def remove_override(oid: str, user: User = Depends(ADMIN)):
    s = await db.col("scopes").find_one({"org_id": user.org_id, "status": "active", "overrides.id": oid})
    if not s:
        raise HTTPException(404, "Override not found")
    await db.update_doc("scopes", user.org_id, s["id"], {"overrides": [o for o in s["overrides"] if o["id"] != oid]}, user.email)
    return {"ok": True}


@router.get("/audit")
async def audit_log(limit: int = 100, user: User = Depends(require_role("approver"))):
    cur = db.col("audit").find({"org_id": user.org_id}).sort("at", -1).limit(min(limit, 500))
    return [{k: v for k, v in db.clean(d).items() if k not in ("before", "after")} async for d in cur]


# ---------------------------------------------------------------- disclosure text & exports
def disclosure_text(a: dict, rows: list[dict], approver: str | None) -> dict:
    st = a["settings"]
    mats = [r["name"] for r in rows if r["material"]]
    if a["type"] == "financial":
        method = (f"A single (financial) materiality assessment was performed. For each topic the team scored the magnitude of the financial effect on the organisation "
                  f"(cash flows, performance, cost of capital) and its likelihood, each on a 1-5 scale. A topic is material when magnitude x likelihood / 5 reaches {st['financial_threshold']}.")
    elif a["type"] == "traditional":
        method = (f"Topics were rated 1-5 for importance to stakeholders (weighted mean across stakeholder groups) and importance to the business "
                  f"(financial, regulatory, reputational and strategic criteria). A topic is treated as material when {'both axes reach' if st.get('material_rule') == 'both' else 'either axis reaches'} "
                  f"the thresholds (stakeholder {st['y_threshold']}, business {st['x_threshold']}).")
    else:
        method = (f"A double-materiality assessment ({st.get('framework')}) was performed {'bottom-up from impacts, risks and opportunities (IROs)' if st['approach'] == 'bottom-up' else 'top-down at topic level'}. "
                  f"Impacts were scored on severity (scale, scope and, for negative impacts, irremediability) and likelihood for potential impacts; risks and opportunities on magnitude and likelihood. "
                  f"A topic is material when its impact score reaches {st['impact_threshold']} or its financial score reaches {st['financial_threshold']} (topic score = {st.get('aggregation')} of its IROs).")
    return {
        "gri_3_1": f"Process to determine material topics (GRI 3-1), {a['fy']}: {method} Topics were drawn from the GRI topic standards and sector profile. "
                   f"Results were {'approved by ' + approver if approver else 'not yet approved'}.",
        "gri_3_2": f"List of material topics (GRI 3-2), {a['fy']}: " + ("; ".join(mats) if mats else "none identified yet") + ".",
    }


@router.get("/assessments/{aid}/disclosure-text")
async def get_disclosure_text(aid: str, user: User = Depends(current_user)):
    a = await _assessment(user, aid)
    return disclosure_text(a, _results(a, await _load(user, a))["rows"], a.get("approved_by"))


async def _suggested_reasons(a: dict, user: User) -> dict:
    """family -> why it is relevant to this assessment's sector, sub-sector and organisation (for the report's rationale)."""
    out = sector_rules.suggest(a.get("sector"), await get_adapter().get_profile(user.org_id), a.get("subsector"))
    if a["settings"].get("topic_list") == "esrs":
        out = esrs_topics.suggest(out)
    return {e["family"]: e["reasons"] for e in out}


@router.get("/assessments/{aid}/export.xlsx")
async def export_xlsx(aid: str, user: User = Depends(current_user)):
    from ..reports.xlsx import build

    a = await _assessment(user, aid)
    d = await _load(user, a)
    r = _results(a, d)
    org = await _org_settings(user.org_id)
    sp = scope_engine.build_scope(_material_topics(r["rows"], d["topics"]), a["fy"], org.get("always_on"), org.get("brsr_core", False), await _scope_overrides(user.org_id, a["fy"]))
    return Response(build(a, d, r, sp, show_names=user.role == "admin", suggested=await _suggested_reasons(a, user)), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="materiality-{a["fy"]}.xlsx"'})


@router.get("/assessments/{aid}/export.pdf")
async def export_pdf(aid: str, user: User = Depends(current_user)):
    from ..reports.pdf import build

    a = await _assessment(user, aid)
    d = await _load(user, a)
    r = _results(a, d)
    org = await _org_settings(user.org_id)
    sp = scope_engine.build_scope(_material_topics(r["rows"], d["topics"]), a["fy"], org.get("always_on"), org.get("brsr_core", False), await _scope_overrides(user.org_id, a["fy"]))
    org_name = (await get_adapter().get_org(user.org_id))["name"]
    prev = None
    earlier = [x for x in await db.list_docs("assessments", user.org_id) if x["id"] != aid and x["status"] == "approved" and x["fy"] < a["fy"]]
    if earlier:
        p0 = max(earlier, key=lambda x: (x["fy"], x.get("approved_seq", 0)))
        pr = _results(p0, await _load(user, p0))
        prev = {"fy": p0["fy"], "name": p0["name"], "material": [x["name"] for x in pr["rows"] if x["material"]]}
    return Response(build(a, d, r, disclosure_text(a, r["rows"], a.get("approved_by")), org_name, sp, org_logo=_logo_bytes(await logo_for(user.org_id)), prev=prev, suggested=await _suggested_reasons(a, user)), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="materiality-{a["fy"]}.pdf"'})


# ---------------------------------------------------------------- public survey (no JWT)
# Two ways in: the personal link emailed to a participant (token = credential), or the assessment's ONE shared link,
# where the visitor types the email address they were invited with.
public = APIRouter(prefix="/api/materiality/survey")

QUESTIONS = {
    "traditional": [{"key": "importance", "part": "importance", "text": "How important is this topic to you as a stakeholder of the organisation?", "kind": "stakeholder"}],
    "double": [
        {"key": "impact", "part": "impact", "text": "How significant is the organisation's impact on people or the environment for this topic?", "kind": "stakeholder_impact"},
        {"key": "financial", "part": "financial", "text": "How much could this topic affect the organisation's finances, risks or opportunities?", "kind": "stakeholder_financial"},
    ],
}
BUSINESS_Q = [{"key": c, "part": "business", "criterion": c, "kind": "business", "text": t} for c, t in (
    ("financial", "How much could this topic affect the business's financial performance - costs, revenues, access to capital?"),
    ("regulatory", "How exposed is the business to laws, regulations or compliance requirements on this topic?"),
    ("reputational", "How much could this topic affect the business's reputation and the trust of customers, investors and communities?"),
    ("strategic", "How important is this topic to the business's strategy and long-term competitiveness?"))]
PARTS = {"business": {"title": "Your view for the business", "intro": "Rate how much each topic matters to the business, on four lenses."},
         "importance": {"title": "Your view", "intro": "Rate how important each topic is to you."},
         "impact": {"title": "Part 1 · Impact", "intro": "How significant is the organisation's impact on people or the environment for each topic?"},
         "financial": {"title": "Part 2 · Financial effect", "intro": "How much could each topic affect the organisation's finances - through risks or opportunities?"}}


def questions_for(a: dict, group: dict | None, audience: str = "stakeholder") -> list[dict]:
    """Impact questions go to everyone. The financial question is asked only when the assessment opts in AND the group is ticked.
    Business reviewers (traditional only) answer the four business-importance lenses instead."""
    if audience == "business":
        return BUSINESS_Q
    qs = QUESTIONS[a["type"]]
    if a["type"] == "double":
        ask = (group or {}).get("ask") or ("both" if (group or {}).get("ask_financial", True) else "impact")
        if not a["settings"].get("ask_financial"):
            ask = "impact"  # the financial part is switched off for the whole assessment
        elif ask == "financial":
            qs = [q for q in qs if q["part"] == "financial"]
            return qs
        if ask == "impact":
            qs = [q for q in qs if q["part"] != "financial"]
    return qs


async def _participant(token: str) -> tuple[str, dict, dict]:
    t = await db.col("participants").find_one({"token": token})
    if not t:
        raise HTTPException(404, "This survey link is not valid")
    org = t["org_id"]
    p = await db.get_doc("participants", org, t["id"])
    a = await db.get_doc("assessments", org, t["assessment_id"])
    if not p or not a:
        raise HTTPException(404, "This survey link is not valid")
    return org, p, a


async def _shared(stoken: str) -> tuple[dict, str]:
    """The assessment and the audience ('stakeholder' | 'business') a shared link belongs to."""
    a = db.clean(await db.col("assessments").find_one({"survey_token": stoken}))
    if a and a["settings"]["modes"][0] == "external":
        return a, "stakeholder"
    a = db.clean(await db.col("assessments").find_one({"business_token": stoken}))
    if a and _biz_survey(a):
        return a, "business"
    raise HTTPException(404, "This survey link is not valid")


@public.get("/a/{stoken}")
async def shared_info(stoken: str):
    a, aud = await _shared(stoken)
    return {"organisation": (await get_adapter().get_org(a["org_id"]))["name"], "assessment": a["name"], "fy": a["fy"], "closed": survey_closed(a),
            "logo": await logo_for(a["org_id"]), "audience": aud}


@public.post("/a/{stoken}/identify")
async def shared_identify(stoken: str, body: dict):
    a, aud = await _shared(stoken)
    email = str(body.get("email") or "").strip().lower()
    p = next((x for x in await db.list_docs("participants", a["org_id"], {"assessment_id": a["id"]})
              if x["email"].lower() == email and (x.get("audience") or "stakeholder") == aud), None)
    if not p:
        raise HTTPException(404, "This email address is not on the invitation list for this survey. Use the address the invitation was sent to.")
    return {"token": p["token"]}


def survey_intro(a: dict, org_name: str, aud: str) -> dict:
    """What the respondent reads first: about the organisation, why they are asked, how to answer. Admin text wins; defaults fill the gaps."""
    from ..reports.narrative import sector_names

    st = a["settings"]
    sec, sub, _ = sector_names(a)
    about = (st.get("survey_about") or "").strip() or (f"{org_name} operates in the {sec} sector{' (' + sub + ')' if sub else ''}." if sec != "Not specified" else f"{org_name} is running a materiality assessment.")
    n = 4 if aud == "business" else 2
    instr = (st.get("survey_instructions") or "").strip() or (
        "A materiality assessment decides which sustainability topics - such as emissions, safety or ethics - matter most to the organisation and the people it affects, "
        "so that attention and reporting focus on them. You do not need any specialist knowledge: answer from your own experience and what you know about the organisation. "
        "For each topic, read the short description and choose a score. If you cannot judge a topic, skip it. "
        "Your answers are saved as you go and you can change them until the survey closes.")
    return {"about": about, "instructions": instr, "contact": (st.get("survey_contact") or "").strip(), "deadline": _nice_date((st.get("survey_deadline") or "").strip()),
            "minutes": max(3, round(len(a.get("_topic_count", [])) * n * 0.15)) if a.get("_topic_count") else 5}


@public.get("/{token}")
async def survey_get(token: str):
    org, p, a = await _participant(token)
    if p.get("audience") == "panel":
        raise HTTPException(404, "This survey link is not valid")
    topics = sorted(await db.list_docs("topics", org, {"assessment_id": a["id"]}), key=lambda t: t["created_at"])
    aud = p.get("audience") or "stakeholder"
    g = await db.get_doc("groups", org, p["group_id"]) if p.get("group_id") else None
    qs = questions_for(a, g, aud)
    mine = [s async for s in db.col("scores").find({"org_id": org, "assessment_id": a["id"], "rater": p["id"]})]
    org_name = (await get_adapter().get_org(org))["name"]
    out = []
    for t in topics:
        vals = {q["key"]: next((s["value"] for s in mine if s["topic_id"] == t["id"] and s["kind"] == q["kind"] and s.get("criterion") == q.get("criterion")), None) for q in qs}
        cm = next((s.get("comment", "") for s in mine if s["topic_id"] == t["id"] and s.get("comment")), "")
        fam = t.get("family")
        out.append({"id": t["id"], "name": t["name"], "theme": t.get("theme"), "values": vals, "comment": cm, "gri": f"GRI {gri.std_no(fam, a.get('fy'))}" if fam and "." not in str(fam) else (f"ESRS {t['esrs_code']}" if t.get("esrs_code") else None),
                    "description": describe_topic(fam, t["name"]) if fam else (t.get("description") or t.get("notes") or "A topic specific to this organisation.")})
    mine_sug = [x["text"] async for x in db.col("topic_suggestions").find({"org_id": org, "assessment_id": a["id"], "participant_id": p["id"], "status": "new"})]
    intro = survey_intro({**a, "_topic_count": topics}, org_name, aud)
    return {"organisation": org_name, "assessment": a["name"], "fy": a["fy"], "type": a["type"], "audience": aud, "intro": intro, "suggestions": mine_sug, "participant": p.get("name") or p["email"], "group": g["name"] if g else "",
            "closed": survey_closed(a), "responded_at": p.get("responded_at"), "logo": await logo_for(org),
            "questions": [{"key": q["key"], "text": q["text"], "part": q["part"]} for q in qs],
            "parts": [{"key": k, **PARTS[k]} for k in dict.fromkeys(q["part"] for q in qs)],
            "scale": {"1": "Not significant", "5": "Extremely significant"} if a["type"] == "double" and aud != "business" else {"1": "Not important", "5": "Critically important"},
            "scale_labels": (["Not significant", "Slightly significant", "Moderately significant", "Very significant", "Extremely significant"] if a["type"] == "double" and aud != "business"
                             else ["Not important", "Slightly important", "Moderately important", "Very important", "Critically important"]), "topics": out}


@public.post("/{token}")
async def survey_post(token: str, body: dict):
    """body: {responses: [{topic_id, values: {importance | impact, financial: 1-5 or null}, comment?}]}"""
    org, p, a = await _participant(token)
    if p.get("audience") == "panel":
        raise HTTPException(404, "This survey link is not valid")
    if survey_closed(a):
        raise HTTPException(409, "This survey is closed")
    aud = p.get("audience") or "stakeholder"
    if aud == "business":
        if not _biz_survey(a):
            raise HTTPException(409, "The business survey is not enabled for this assessment")
    elif a["settings"]["modes"][0] != "external":
        raise HTTPException(409, "External survey is not enabled for this assessment")
    draft = bool(body.get("draft"))  # autosave while answering: stores the answers but does not mark the person as responded
    topics = {t["id"] for t in await db.list_docs("topics", org, {"assessment_id": a["id"]})}
    qs = questions_for(a, await db.get_doc("groups", org, p["group_id"]) if p.get("group_id") else None, aud)
    n = 0
    for r in body.get("responses", []):
        if r.get("topic_id") not in topics:
            raise HTTPException(400, "Unknown topic")
        comment = str(r.get("comment", ""))[:1000]
        for i, q in enumerate(qs):
            v = (r.get("values") or {}).get(q["key"])
            if v in (None, ""):
                continue
            try:
                sc._check(v, "value")
            except sc.ScoreError as e:
                raise HTTPException(400, str(e))
            await upsert_score(org, a["id"], {"topic_id": r["topic_id"], "kind": q["kind"], "group_id": p.get("group_id"), "criterion": q.get("criterion"), "value": round(float(v), 2),
                                              "comment": comment if i == 0 else "", "rater": p["id"], "source": "survey"}, f"survey:{p['id']}")
            n += 1
    if "suggestions" in body:  # "a topic or impact we missed": up to 5 short texts per person, replacing their earlier unreviewed ones
        raw = body.get("suggestions") or []
        texts = list(dict.fromkeys(str(x).strip()[:120] for x in raw if str(x).strip()))[:5]
        await db.col("topic_suggestions").delete_many({"org_id": org, "assessment_id": a["id"], "participant_id": p["id"], "status": "new"})
        for tx in texts:
            await db.col("topic_suggestions").insert_one({"id": db.new_id(), "org_id": org, "assessment_id": a["id"], "participant_id": p["id"], "group_id": p.get("group_id"),
                                                          "audience": aud, "text": tx, "status": "new", "created_at": db.now()})
        n += 0
    if n and not draft:
        await db.col("participants").update_one({"org_id": org, "id": p["id"]}, {"$set": {"responded_at": db.now()}})
        await db.audit(org, p.get("email", "respondent"), "scores", a["id"], "survey", None, {"assessment_id": a["id"], "count": n, "participant": p.get("name") or p.get("email")})
    return {"saved": n}
