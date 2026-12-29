"""OCR Extraction v2 API (mounted at /api/ocr-invoice). Engine: extractor_core; storage: MongoDB + R2."""
from __future__ import annotations

from typing import Literal

import asyncio
import copy
import gzip
import io
import json
import logging
import os
import re
import shutil
import tempfile
import threading
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from app.logging import log_event

from modules.auth.dependencies import get_current_user
from r2_storage import R2Storage

from shared.database.mongo import db as mongo_db

from .row_store import RowStore, StaleRows, match_of
from . import discharge, energy_preview, factor_inputs, factor_source, partial, review_page, similar, store, worker  # noqa: F401  (also puts the engine package on sys.path via __init__)
from extractor_core import audit, facilities as fac_mod, llm, normalise, plausibility, usage  # noqa: E402
from extractor_core.config import load  # noqa: E402
from extractor_core.decider import describe  # noqa: E402
from extractor_core.decider.factors import FactorIndex, is_water_factor, slim  # noqa: E402
from extractor_core import energyrow  # noqa: E402
from extractor_core.export import approval_blockers, optional_unresolved, with_linked  # noqa: E402
from extractor_core import environment, mapping, wastepair  # noqa: E402
from extractor_core.periods import plausible_month  # noqa: E402
from extractor_core.units import to_canonical  # noqa: E402
from extractor_core.learning import answer_of, learn_from_approvals  # noqa: E402
from extractor_core.normalise import DOC_EXT, SHEET_EXT  # noqa: E402
from extractor_core import rowstate  # noqa: E402
from extractor_core.pipeline import Engine, JobCancelled  # noqa: E402
from extractor_core.validate import finish, plain, row_checks, trust as trust_of  # noqa: E402
from .edit_override import Override, apply_override, drop_non_fuel, edit_config, factor_options, prefill  # noqa: E402

logger = logging.getLogger(__name__)


def _ev(level: int, event: str, outcome: str, error_code: str | None = None, exc_info: bool = False, **ctx) -> None:
    """One structured OCR log line. Always carries job_id and org when known, so one search shows the whole story."""
    log_event(logger, level, event, action="ocr", outcome=outcome, error_code=error_code, exc_info=exc_info, context=ctx)
router = APIRouter()

DB = store.DB
MEMORY, LEDGER, AUDIT, JOBS = store.MongoMemory(), store.MongoLedger(), store.MongoAudit(), store.JobStore()
ROWS = RowStore(DB)
TRIAL_CREDITS = 1000
PROGRESS_KEYS = ("stage", "done", "total", "message", "items", "files_total", "files_done", "credits", "elapsed")
describe.STORE = store.Readings()
_r2 = None


def r2():
    global _r2
    if _r2 is None:
        _r2 = R2Storage()
    return _r2


def _bucket() -> str:
    return r2()._get_bucket("ocr_temp")


# ------------------------------------------------------------------ org helpers
def _org(user: dict) -> str:
    org = user.get("organization_id")
    if not org:
        raise HTTPException(400, "No organization assigned")
    return org


def _actor(user: dict) -> str:
    return str(user.get("full_name") or user.get("name") or user.get("email") or user.get("id") or "user")[:80]


def _facilities(org: str) -> list[dict]:
    out = []
    for f in DB.facilities.find({"organization_id": org, "is_deleted": {"$ne": True}, "is_active": {"$ne": False}}, {"_id": 0}):
        words = [w for w in re.split(r"[,;\n]", " ".join(str(f.get(k) or "") for k in ("city", "address"))) if len(w.strip()) > 3]
        out.append({"id": f["id"], "name": f.get("name") or f["id"], "aliases": [], "consumer_numbers": [], "gstins": [],
                    "address_keywords": [w.strip().lower() for w in words][:6]})
    return out


def _org_context(org: str) -> dict:
    o = DB.organizations.find_one({"id": org}, {"_id": 0, "name": 1, "industry_sector": 1, "industry": 1, "sector": 1, "general_description": 1, "process_description": 1}) or {}
    facs = [{"name": f.get("name"), "sector": f.get("sector"), "products": f.get("products_manufactured"), "machinery": f.get("machinery_used")}
            for f in DB.facilities.find({"organization_id": org, "is_deleted": {"$ne": True}, "is_active": {"$ne": False}},
                                         {"_id": 0, "name": 1, "sector": 1, "products_manufactured": 1, "machinery_used": 1}) if f.get("name")]
    return {"name": o.get("name"), "industry": o.get("industry_sector") or o.get("industry") or o.get("sector"),
            "overview": o.get("general_description"), "process": o.get("process_description"), "facilities": facs}


def _energy_rows_wanted(org: str) -> bool:
    """OCR adds its own Energy lines only for orgs that do not derive Energy from GHG records."""
    from modules.entitlements.service import normalize_entitlement_config
    cfg = normalize_entitlement_config((DB.organization_config.find_one({"organization_id": org}, {"_id": 0, "entitlements": 1}) or {}).get("entitlements"))
    energy = cfg["environment"]["energy"]
    return bool(energy.get("enabled", True)) and not energy.get("import_from_ghg", True)


def _engine(org: str, facilities: list[dict] | None = None) -> Engine:
    return Engine(MEMORY, org=org, energy_rows=_energy_rows_wanted(org), org_context=_org_context(org), facilities=facilities if facilities is not None else _facilities(org), use_ai=True, factors=factor_source.get_index, factor_inputs=factor_inputs.required_inputs,
                  discharge_defaults=discharge.defaults(org))


def _ensure_trial(org: str) -> None:
    if not LEDGER.balance(org)["granted"]:
        LEDGER.grant(org, TRIAL_CREDITS, "Trial credits")


# ------------------------------------------------------------------ job storage
def _review_counts(rows: list[dict]) -> dict:
    c: dict[str, int] = {}
    state = {r["row_id"]: (r.get("review") or {}).get("state") for r in rows}
    for r in rows:
        if r.get("derived"):
            rv = r.get("review") or {}      # an unfinished linked line of an approved main line is still a to-do
            if state.get(r.get("parent_id")) == "approved" and not rv.get("saved") and rv.get("state") != "rejected" and not (r.get("calc") or {}).get("formula_id"):
                c["input"] = c.get("input", 0) + 1
            continue
        k = (r.get("review") or {}).get("state", r.get("review_status"))
        if k not in ("approved", "rejected"):
            k = r.get("shown") or ("ready" if k == "ready" else "input")
        c[k] = c.get(k, 0) + 1
    return c


def _scope_counts(rows: list[dict]) -> dict:
    c: dict[str, int] = {}
    for r in rows:
        if r.get("derived"):
            continue
        k = (r.get("ghg") or {}).get("scope") or ("water" if "water" in r.get("modules", []) else "waste" if "waste" in r.get("modules", []) else "none")
        c[k] = c.get(k, 0) + 1
    return c


def _job_credits(j: dict) -> float | None:
    u = (j.get("usage") or {}).get("total")
    return u["credits"] if u else None


def _count_fields(rows: list[dict]) -> dict:
    return {"review": _review_counts(rows), "linked": sum(1 for r in rows if r.get("derived")), "row_count": len(rows), "scopes": _scope_counts(rows)}


def _refresh_counts(org: str, job_id: str) -> None:
    DB.ocr_ext_jobs.update_one({"job_id": job_id, "organization_id": org}, {"$set": _count_fields(ROWS.index(org, job_id))})


def _store_result(org: str, job: dict) -> None:
    """A finished extraction: rows and items to their own collections, the rest of the result to GridFS, a summary to ocr_ext_jobs."""
    rows = job.get("rows", [])
    ROWS.retire(org, job["job_id"])
    ROWS.create(org, job["job_id"], rows, job.get("items", []), job.get("decisions", {}))
    JOBS.write(org, {k: v for k, v in job.items() if k not in ("rows", "items", "decisions")})
    summary = {"status": job.get("status"), "finished": job.get("finished"), "mode": job.get("mode"), "error": job.get("error"),
               "credits": _job_credits(job), "metrics": job.get("metrics", {}), "skipped": job.get("skipped"), "documents": job.get("documents", []),
               "usage": {k: v for k, v in (job.get("usage") or {}).items() if k != "events"},
               "file_hashes": sorted({(i.get("source") or {}).get("file_hash") for i in job.get("items", [])} - {None}),
               "row_store": True, **_count_fields(rows)}
    DB.ocr_ext_jobs.update_one({"job_id": job["job_id"], "organization_id": org}, {"$set": summary})


def _save_job(org: str, job: dict) -> None:
    """Write only the rows and items that changed since `_read_job`."""
    try:
        ROWS.save(org, job["job_id"], job)
    except StaleRows as e:
        raise HTTPException(409, "Someone else changed this line a moment ago. Reload the page and try again.") from e
    _refresh_counts(org, job["job_id"])


def _summary(org: str, job_id: str) -> dict:
    d = DB.ocr_ext_jobs.find_one({"job_id": job_id, "organization_id": org}, {"_id": 0})
    if not d:
        raise HTTPException(404, "No such job")
    return d


def _move_to_row_store(org: str, job_id: str) -> None:
    """Jobs extracted before rows had their own collection are copied there on first use; the old file is kept."""
    old = JOBS.read(org, job_id)
    if not old or "rows" not in old:
        raise HTTPException(404, "This extraction has no saved result")
    ROWS.create(org, job_id, old["rows"], old.get("items", []), old.get("decisions", {}))
    DB.ocr_ext_jobs.update_one({"job_id": job_id, "organization_id": org}, {"$set": {"row_store": True}})


def _ensure_rows(org: str, job_id: str) -> None:
    if not _summary(org, job_id).get("row_store"):
        _move_to_row_store(org, job_id)


def _items_of(org: str, job_id: str, row_ids: list[str]) -> list[str]:
    _ensure_rows(org, job_id)
    return ROWS.item_ids(org, job_id, row_id={"$in": list(row_ids)})


def _read_job(org: str, job_id: str, item_ids: list[str] | None = None, row_id: str | None = None) -> dict:
    """Rows, items and decisions of a job: all of it, the given items, or the item a row belongs to."""
    if row_id is not None:
        item_ids = _items_of(org, job_id, [row_id])
    else:
        _ensure_rows(org, job_id)
    j = {"job_id": job_id, **ROWS.load(org, job_id, item_ids)}
    by_id = {r["row_id"]: r for r in j.get("rows", [])}
    for r in j.get("rows", []):
        energyrow.ensure_options(r, by_id.get(r.get("parent_id")))
        if r.get("basis") and r.get("decision") and r.get("calc") and r.get("period"):
            for v in r["basis"].values():
                v["notes"] = plain(v.get("tags") or [])
            r["trust"] = trust_of(r)
    ROWS.remember(j)
    return j


# ------------------------------------------------------------------ queue runner
def _record_spent(eng, org: str, job_id: str) -> None:
    events = [usage.from_llm_call(c) for c in getattr(eng, "metrics", {}).get("llm_calls", [])] + \
             [usage.from_classifier_call(c) for c in eng.classifier.calls]
    if events:
        LEDGER.record(org, job_id, events)


def _runner(job: dict, cancel: threading.Event, set_credits) -> dict:
    job_id, org, mode, names, created = job["job_id"], job["organization_id"], job["mode"], job["names"], job["created"]
    summary = DB.ocr_ext_jobs.find_one({"job_id": job_id, "organization_id": org}, {"_id": 0}) or {}
    choices = summary.get("facility_choices") or {}
    tmp = Path(tempfile.mkdtemp(prefix="ocrx_"))
    last, state = [0.0], {"stage": "queued"}
    partial.clear(org, job_id)      # an earlier attempt's preview lines

    def progress(p):
        changed = p.get("stage") != state.get("stage")
        state.update(p)
        if changed or time.time() - last[0] > 1:
            last[0] = time.time()
            QUEUE.set_progress(job_id, state)

    def show_part(lines, decisions):
        try:
            partial.save(org, job_id, lines, decisions, load().taxonomy)
        except Exception:  # noqa: BLE001 - a preview that cannot be written never fails the job
            logger.exception("Could not save the preview lines of job %s", job_id)

    eng = None
    t0 = time.time()
    stage = "download"
    _ev(logging.INFO, "ocr.job.started", "started", job_id=job_id, org=org, mode=mode, files=names, queued_s=round(t0 - created, 1))
    try:
        files = []
        for name, key in zip(names, job["paths"]):
            dest = tmp / name
            r2().client.download_file(_bucket(), key, str(dest))
            files.append(dest)
        _ev(logging.INFO, "ocr.job.downloaded", "succeeded", job_id=job_id, org=org, sizes_mb={f.name: round(f.stat().st_size / 1048576, 2) for f in files},
            seconds=round(time.time() - t0, 1))
        stage = "setup"
        eng = _engine(org)
        remaining = LEDGER.balance(org)["remaining"]
        if remaining <= 0:
            _ev(logging.WARNING, "ocr.job.no_credits", "failed", "OCR_NO_CREDITS", job_id=job_id, org=org)
            return {"status": "failed", "error": "No credits left. Add credits on the Credits & usage page, then retry.", "credits": 0}
        stage = "extract"
        res = eng.run(files, mode=mode, progress=progress, job_id=job_id, budget=remaining, cancel=cancel, facility_choices=choices,
                      checkpoint=store.Checkpoint(org, job_id), on_part=show_part)
        res.update(status="done", created=created, names=names, finished=time.time(), facility_choices=choices)
        for r in res["rows"]:
            r["review"] = {"state": r["review_status"]}
        stage = "save"
        LEDGER.record(org, job_id, res["usage"]["events"])
        _store_result(org, res)
        store.Checkpoint(org, job_id).clear()
        partial.clear(org, job_id)
        _ev(logging.INFO, "ocr.job.finished", "succeeded", job_id=job_id, org=org, rows=len(res["rows"]), credits=res["usage"]["total"]["credits"],
            seconds=round(time.time() - t0, 1))
        return {"status": "done", "credits": res["usage"]["total"]["credits"]}
    except JobCancelled:
        _ev(logging.INFO, "ocr.job.cancelled", "cancelled", job_id=job_id, org=org, stage=stage, seconds=round(time.time() - t0, 1))
        if eng:
            _record_spent(eng, org, job_id)
        return {"status": "cancelled", "error": "Cancelled. Credits already used stay on the usage page."}
    except Exception as e:  # noqa: BLE001
        _ev(logging.ERROR, "ocr.job.failed", "failed", f"OCR_JOB_FAILED_{stage.upper()}", exc_info=True, job_id=job_id, org=org, stage=stage, files=names,
            error=f"{type(e).__name__}: {e}"[:300], seconds=round(time.time() - t0, 1))
        if eng:
            _record_spent(eng, org, job_id)
        return {"status": "failed", "error": f"{type(e).__name__}: {e} (failed during {stage}). Items already classified are kept: Retry does not charge them again."}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


_timing = load().policy.get("timing", {})
QUEUE = store.MongoJobQueue(_runner, heavy_slots=_timing.get("heavy_slots", 3), light_slots=_timing.get("light_slots", 2),
                            per_org=_timing.get("jobs_per_org", 2))


def start_queue() -> None:
    """Called once at web server startup: jobs run in a separate worker process."""
    store.ensure_indexes()
    worker.supervise()


def run_queue() -> None:
    """Called by the worker process."""
    for j in QUEUE.recover():
        if (j.get("credits") or 0) > 0 and not LEDGER.has_job(j["organization_id"], j["job_id"]):
            c = j["credits"]
            LEDGER.record(j["organization_id"], j["job_id"], [{"step": "extract", "provider": "interrupted", "model": "unknown", "calls": 1, "ok": True,
                                                   "input_tokens": 0, "output_tokens": 0, "seconds": 0, "cost_usd": round(c * 0.001, 6),
                                                   "cost_basis": "reported", "estimated": True, "credits": c}])
    QUEUE.start()


# ------------------------------------------------------------------ upload
def _page_count(path: Path) -> int:
    try:
        if path.suffix.lower() == ".pdf":
            import fitz
            with fitz.open(path) as d:
                return min(len(d), load().policy["limits"]["max_pages"])
    except Exception:  # noqa: BLE001
        pass
    return 1


def _est_file(path: Path, mode: str) -> tuple[float, int]:
    t = load().policy.get("timing", {})
    if normalise.file_kind(path) == "sheet":
        return t.get("sec_per_sheet", 4), 0
    pages = _page_count(path)
    return pages * t.get("sec_per_page_think" if mode == "think" else "sec_per_page_fast", 10), pages


def _est_seconds(files: list[dict], mode: str) -> tuple[int, int]:
    """Files are stored with their 'fast' estimate; 'think' reads documents more slowly."""
    t = load().policy.get("timing", {})
    slower = t.get("sec_per_page_think", 25) / t.get("sec_per_page_fast", 10) if mode == "think" else 1
    secs = [f["seconds"] * (slower if f["kind"] != "sheet" else 1) for f in files]
    return (round(4 + max(max(secs), sum(secs) / 4)) if secs else 0), sum(f["pages"] for f in files)


def _clean_choices(raw: str, files: list[str], facs: list[dict]) -> dict:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        raise HTTPException(400, "Facility choices are not valid JSON")
    ids = {f["id"] for f in facs}
    out: dict = {}
    for name, c in (data or {}).items():
        if name not in files or not isinstance(c, dict):
            continue
        one: dict = {}
        if c.get("default"):
            one["default"] = c["default"]
        if isinstance(c.get("map"), dict):
            one["map"] = dict(c["map"])
        if isinstance(c.get("sheets"), dict):
            one["sheets"] = dict(c["sheets"])
        used = [v for v in ([one.get("default")] + list(one.get("map", {}).values()) + list(one.get("sheets", {}).values())) if v]
        bad = [v for v in used if v not in ids]
        if bad:
            raise HTTPException(400, f"Unknown facility: {bad[0]}")
        out[name] = one
    return out


def _find_earlier(org: str, hashes: set[str], choices: dict) -> dict | None:
    if not hashes:
        return None
    best = None
    for d in DB.ocr_ext_jobs.find({"organization_id": org, "status": "done"}, {"_id": 0, "job_id": 1, "created": 1, "file_hashes": 1, "facility_choices": 1}):
        if set(d.get("file_hashes") or []) == hashes and (d.get("facility_choices") or {}) == choices and (best is None or d["created"] > best["created"]):
            best = {"job_id": d["job_id"], "created": d["created"]}
    return best


def _logged(event: str, info: dict, work):
    """Runs an upload step and records why it failed, if it did."""
    try:
        return work()
    except HTTPException as e:
        _ev(logging.WARNING, f"{event}.rejected", "failed", f"OCR_UPLOAD_{e.status_code}", status=e.status_code, detail=str(e.detail)[:300], **info)
        raise
    except Exception as e:  # noqa: BLE001
        _ev(logging.ERROR, f"{event}.error", "failed", "OCR_UPLOAD_ERROR", exc_info=True, error=f"{type(e).__name__}: {e}"[:300], **info)
        raise


@router.post("/uploads")
def upload_file(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    """One file per request, so a large batch never becomes one large request."""
    org = _org(user)
    info = {"org": org, "files": [{"name": Path(file.filename or "file").name, "mb": round((file.size or 0) / 1048576, 2)}]}
    out = _logged("ocr.file", info, lambda: _store_upload(file, org))
    _ev(logging.INFO, "ocr.file.stored", "succeeded", upload_id=out["upload_id"], **info)
    return out


def _store_upload(f: UploadFile, org: str) -> dict:
    lim = load().policy["limits"]
    name = Path(f.filename or "file").name
    ext = Path(name).suffix.lower()
    if ext not in (SHEET_EXT | DOC_EXT):
        raise HTTPException(415, f"'{name}' is not a supported file type ({ext or 'no extension'}). Use PDF, image, Excel or CSV.")
    _ensure_trial(org)
    if LEDGER.balance(org)["remaining"] <= 0:
        raise HTTPException(402, "No credits left. Add credits on the Credits & usage page to run another extraction.")
    _drop_stale_uploads(org)
    upload_id = uuid.uuid4().hex[:12]
    tmp = Path(tempfile.mkdtemp(prefix="ocrx_up_"))
    try:
        dest = tmp / name
        with dest.open("wb") as out:
            shutil.copyfileobj(f.file, out)
        if dest.stat().st_size > lim.get("max_file_mb", 25) * 1024 * 1024:
            raise HTTPException(413, f"'{name}' is larger than {lim.get('max_file_mb', 25)} MB. Split it or compress it.")
        seconds, pages = _est_file(dest, "fast")
        entry = {"organization_id": org, "upload_id": upload_id, "name": name, "key": f"ocr/{org}/{time.strftime('%Y-%m-%d', time.gmtime())}/{upload_id}/{name}",
                 "hash": normalise.file_hash(dest), "kind": normalise.file_kind(dest), "seconds": seconds, "pages": pages, "created": time.time()}
        r2().client.upload_file(str(dest), _bucket(), entry["key"])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    DB.ocr_ext_uploads.insert_one(entry)
    return {"upload_id": upload_id, "name": name}


def _drop_stale_uploads(org: str) -> None:
    """Files uploaded more than a day ago that never became a job are removed from temporary storage."""
    stale = {"organization_id": org, "used_by": None, "deleted_at": None, "created": {"$lt": time.time() - 86400}}
    for d in DB.ocr_ext_uploads.find(stale, {"_id": 0, "upload_id": 1, "key": 1}).limit(20):
        try:
            r2().client.delete_object(Bucket=_bucket(), Key=d["key"])
        except Exception:  # noqa: BLE001
            logger.warning("Could not delete %s from storage", d["key"])
            continue
        DB.ocr_ext_uploads.update_one({"organization_id": org, "upload_id": d["upload_id"]}, {"$set": {"deleted_at": time.time()}})


@router.post("/jobs")
def create_job(uploads: str = Form(...), mode: str = Form("fast"), force: bool = Form(False), facilities: str = Form(""),
               user: dict = Depends(get_current_user)):
    org = _org(user)
    info = {"org": org, "mode": mode}
    out = _logged("ocr.upload", info, lambda: _create_job(uploads, mode, force, facilities, org, user))
    _ev(logging.INFO, "ocr.upload.accepted", "succeeded", job_id=out.get("job_id"), reused=bool(out.get("reused")), **info)
    return out


def _staged(org: str, uploads: str) -> list[dict]:
    """The uploaded files of this request, in the order given."""
    try:
        ids = [str(i) for i in json.loads(uploads)]
    except (json.JSONDecodeError, TypeError) as e:
        raise HTTPException(400, "The list of uploaded files is not valid") from e
    most = load().policy["limits"].get("max_files", 30)
    if not ids or len(ids) > most:
        raise HTTPException(413, f"Upload between 1 and {most} files at a time.")
    found = {d["upload_id"]: d for d in DB.ocr_ext_uploads.find({"organization_id": org, "upload_id": {"$in": ids}, "used_by": None, "deleted_at": None}, {"_id": 0})}
    if len(found) != len(set(ids)):
        raise HTTPException(404, "An uploaded file is no longer available. Choose the files again.")
    return [found[i] for i in ids]


def _create_job(uploads: str, mode: str, force: bool, facilities: str, org: str, user: dict):
    if mode not in ("fast", "think"):
        raise HTTPException(400, "mode must be fast or think")
    files = _staged(org, uploads)
    names = [f["name"] for f in files]
    if len(set(names)) != len(names):
        twice = next(n for n in names if names.count(n) > 1)
        raise HTTPException(400, f"Two files are named '{twice}'. Rename one and upload again.")
    if LEDGER.balance(org)["remaining"] <= 0:
        raise HTTPException(402, "No credits left. Add credits on the Credits & usage page to run another extraction.")
    choices = _clean_choices(facilities, names, _facilities(org))
    hashes = {f["hash"] for f in files}
    if not force and (earlier := _find_earlier(org, hashes, choices)):
        return {"reused": True, **earlier}
    for c in choices.values():
        for raw_name, fid in (c.get("map") or {}).items():
            MEMORY.save_facility_alias(org, raw_name, fid)
    est, pages = _est_seconds(files, mode)
    lane = "light" if all(f["kind"] == "sheet" for f in files) else "heavy"
    job_id, keys, now = uuid.uuid4().hex[:10], [f["key"] for f in files], time.time()
    DB.ocr_ext_jobs.insert_one({"job_id": job_id, "organization_id": org, "status": "queued", "created": now, "mode": mode, "names": names, "file_keys": keys,
                                "facility_choices": choices, "file_hashes": sorted(hashes), "created_by": _actor(user), "created_by_id": user.get("id")})
    DB.ocr_ext_uploads.update_many({"organization_id": org, "upload_id": {"$in": [f["upload_id"] for f in files]}}, {"$set": {"used_by": job_id}})
    QUEUE.submit(job_id, org, mode, lane, names, keys, pages=pages, est_seconds=est, created=now)
    return {"job_id": job_id, "est_seconds": est, **QUEUE.wait_info(job_id)}


@router.get("/jobs/{job_id}/partial")
def partial_lines(job_id: str, page: int = 0, user: dict = Depends(get_current_user)):
    """Read-only lines of a job that is still running."""
    org = _org(user)
    _summary(org, job_id)
    return partial.page(org, job_id, max(0, page))


@router.get("/limits")
def limits(user: dict = Depends(get_current_user)):
    """What an upload may contain, for a quick check when an upload fails."""
    lim = load().policy["limits"]
    return {"max_files": lim.get("max_files", 30), "max_file_mb": lim.get("max_file_mb", 25), "max_pages": lim.get("max_pages"),
            "extensions": sorted(SHEET_EXT | DOC_EXT), "credits_remaining": LEDGER.balance(_org(user))["remaining"]}


def _sheet_estimate(files: list[dict], org: str) -> dict:
    """Upper estimate of time and credits for the spreadsheet lines, shown before the job starts."""
    policy = load().policy
    limit, timing = policy["limits"]["max_excel_rows"], policy["timing"]
    for f in files:
        if (rows := sum(t["rows"] for t in f.get("tables", []) if t.get("first_row"))) > limit:
            raise HTTPException(413, f"'{f['file']}' has {rows:,} rows. The limit is {limit:,} rows - split the file.")
    tables = [t for f in files for t in f.get("tables", []) if t.get("first_row")]
    items = sum(t["items"] for t in tables)
    return {"lines": sum(t["rows"] for t in tables), "items": items, "seconds": round(items * timing["sec_per_item"]),
            "credits": round(items * timing["credits_per_item"]), "credits_remaining": LEDGER.balance(org)["remaining"]}


@router.post("/preview")
def preview(files: list[UploadFile] = File(...), user: dict = Depends(get_current_user)):
    org = _org(user)
    t0 = time.time()
    _ev(logging.INFO, "ocr.preview.received", "started", org=org, files=[{"name": Path(f.filename or "file").name, "mb": round((f.size or 0) / 1048576, 2)} for f in files])
    facs = _facilities(org)
    tmp = Path(tempfile.mkdtemp(prefix="ocrx_pv_"))
    out = []
    try:
        for f in files:
            name = Path(f.filename or "file").name
            dest = tmp / name
            with dest.open("wb") as o:
                shutil.copyfileobj(f.file, o)
            entry = {"file": name, "kind": normalise.file_kind(dest)}
            if entry["kind"] == "sheet":
                try:
                    entry.update(fac_mod.peek_sheet(dest, facs, alias_of=lambda n: MEMORY.get_facility_alias(org, n)))
                except Exception as e:  # noqa: BLE001
                    _ev(logging.ERROR, "ocr.preview.sheet_failed", "failed", "OCR_PREVIEW_SHEET_FAILED", exc_info=True, org=org, file=name, error=f"{type(e).__name__}: {e}"[:300])
                    entry.update(tables=[], sheets=[], note=f"Could not read the sheet headers: {e}")
            out.append(entry)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    _ev(logging.INFO, "ocr.preview.done", "succeeded", org=org, files=len(out), seconds=round(time.time() - t0, 2))
    return {"files": out, "facilities": [{"id": f["id"], "name": f["name"]} for f in facs], "estimate": _sheet_estimate(out, org)}


# ------------------------------------------------------------------ jobs
@router.get("/jobs")
def list_jobs(user: dict = Depends(get_current_user)):
    org = _org(user)
    out = []
    for q in QUEUE.all(org=org, states=("queued", "running", "failed", "cancelled", "interrupted")):
        base = {"job_id": q["job_id"], "created": q["created"], "mode": q["mode"], "names": q["names"], "est_seconds": q["est_seconds"],
                "attempts": q["attempts"], "lane": q["lane"]}
        if q["status"] == "running":
            p = q.get("progress") or {}
            out.append({**base, "status": "running", "cancelling": q["cancel_requested"], "progress": {k: p.get(k) for k in PROGRESS_KEYS}})
        elif q["status"] == "queued":
            out.append({**base, "status": "queued", **QUEUE.wait_info(q["job_id"])})
        else:
            out.append({**base, "status": q["status"], "error": q["error"], "credits": q["credits"]})
    for j in DB.ocr_ext_jobs.find({"organization_id": org, "status": "done"}, {"_id": 0}).sort("created", -1).limit(50):
        out.append({"job_id": j["job_id"], "status": "done", "created": j.get("created"), "mode": j.get("mode"), "names": j.get("names", []),
                    "error": j.get("error"), "metrics": j.get("metrics", {}), "review": j.get("review", {}), "linked": j.get("linked", 0),
                    "credits": j.get("credits"), "scopes": j.get("scopes", {}),
                    "documents": [{"file": d["file"], "kind": d["kind"], "status": d["status"], "rows": d.get("rows", 0), "pages": d.get("pages")}
                                  for d in j.get("documents", [])]})
    return out


@router.get("/jobs/{job_id}")
def get_job(job_id: str, user: dict = Depends(get_current_user)):
    org = _org(user)
    s = _summary(org, job_id)
    q = QUEUE.get(job_id)
    if q and q["organization_id"] == org and q["status"] != "done":
        p = q.get("progress") or {}
        return {"job_id": job_id, "status": q["status"], "error": q["error"], "names": q["names"], "created": q["created"],
                "progress": {k: p.get(k) for k in PROGRESS_KEYS}, **QUEUE.wait_info(job_id)}
    return {k: s.get(k) for k in ("job_id", "status", "error", "mode", "created", "finished", "names", "documents", "skipped", "metrics",
                                  "review", "linked", "row_count", "credits", "usage")}


@router.get("/jobs/{job_id}/source-rows")
def get_source_rows(job_id: str, user: dict = Depends(get_current_user)):
    """Spreadsheet rows that were deliberately not turned into records (column titles, summary rows, all-zero rows), with the reason."""
    org = _org(user)
    _summary(org, job_id)
    return (JOBS.read(org, job_id) or {}).get("source_rows", [])


@router.get("/jobs/{job_id}/energy-preview")
async def energy_preview_route(job_id: str, user: dict = Depends(get_current_user)):
    org = _org(user)
    from modules.entitlements.service import ghg_energy_import_enabled
    if not await ghg_energy_import_enabled(org):
        return {}
    job = await asyncio.to_thread(_read_job, org, job_id)
    return await energy_preview.build(mongo_db, org, job.get("rows", []), (job.get("rows") and {r["row_id"]: (r.get("review") or {}).get("factor") for r in job["rows"]}) or {})


def _row_view(rows: list[dict]) -> list[dict]:
    """What the review table needs: alternative factors carry only their id and name (they are half of every row otherwise)."""
    out = []
    for r in rows:
        alts = (r.get("decision") or {}).get("alternatives")
        if alts:
            alts = [{**a, "factor": {"id": a["factor"]["id"], "name": a["factor"]["name"]}} if a.get("factor") else a for a in alts]
            r = {**r, "decision": {**r["decision"], "alternatives": alts}}
        out.append(r)
    return out


def _zipped_json(request: Request, data) -> Response:
    body = json.dumps(data, default=str).encode("utf-8")
    if "gzip" not in request.headers.get("accept-encoding", ""):
        return Response(body, media_type="application/json")
    return Response(gzip.compress(body, 5), media_type="application/json", headers={"Content-Encoding": "gzip"})


async def _energy_of(org: str, rows: list[dict]) -> dict:
    """Energy each line will add, when the organisation imports Energy from GHG records."""
    from modules.entitlements.service import ghg_energy_import_enabled
    if not await ghg_energy_import_enabled(org):
        return {}
    return await energy_preview.build(mongo_db, org, rows, {r["row_id"]: (r.get("review") or {}).get("factor") for r in rows})


class ReviewFilter(BaseModel):
    job_ids: list[str] = []
    status: str = "pending"
    scope: str = "all"
    q: str = ""
    files: list[str] = []      # chosen uploaded files as "job_id:file name"; empty means all
    page: int = Field(0, ge=0)
    per: int = Field(50, ge=1, le=200)


def _select_lines(org: str, f: ReviewFilter) -> dict:
    """Counts and matching main lines over the finished extractions, newest first."""
    query = {"organization_id": org, "status": "done", **({"job_id": {"$in": f.job_ids}} if f.job_ids else {})}
    indexes = []
    for job in DB.ocr_ext_jobs.find(query, {"_id": 0, "job_id": 1, "row_store": 1}).sort("created", -1):
        if not job.get("row_store"):
            try:
                _move_to_row_store(org, job["job_id"])
            except HTTPException:
                continue                        # an extraction without a saved result has no lines to show
        ROWS.add_missing_sheets(org, job["job_id"])
        indexes.append((job["job_id"], ROWS.index(org, job["job_id"])))
    return review_page.select(indexes, f.status, f.scope, f.q, f.files)


def _page_lines(org: str, matches: list[tuple[str, str, str]]) -> list[dict]:
    """The full rows of the given main lines, each followed by its linked lines, grouped by job."""
    groups = []
    for job_id, lines in review_page.by_job(matches).items():
        wanted = {row_id for row_id, _ in lines}
        rows = _read_job(org, job_id, sorted({item_id for _, item_id in lines}))["rows"]
        groups.append({"job_id": job_id, "rows": [r for r in rows if r["row_id"] in wanted or r.get("parent_id") in wanted]})
    return groups


class DischargeRequest(BaseModel):
    job_ids: list[str]
    facility_id: str = ""
    destination: str = ""
    row_ids: list[str] = []      # empty: every open line of the facility with this stream
    stream: Literal["discharge", "withdrawal"] = "discharge"


@router.post("/discharge/apply")
def discharge_apply(req: DischargeRequest, user: dict = Depends(get_current_user)):
    org = _org(user)
    if req.destination not in discharge.ASKED[req.stream][3]:
        raise HTTPException(400, "Choose a place from the list")
    updated = 0
    for job_id in req.job_ids:
        job = _read_job(org, job_id)
        if changed := discharge.apply(job, req.facility_id, req.destination, req.row_ids, req.stream):
            _save_job(org, job)
            AUDIT.record(org, job_id, "edited", _actor(user), note=f"Water {req.stream} place '{req.destination}' set on {changed} lines")
            updated += changed
    if updated and not req.row_ids and req.stream == "discharge":      # a facility has one outfall but many sources
        discharge.remember(org, req.facility_id, req.destination)
    return {"updated": updated}


@router.post("/review/page")
async def review_lines(f: ReviewFilter, request: Request, user: dict = Depends(get_current_user)):
    org = _org(user)
    found = await asyncio.to_thread(_select_lines, org, f)
    matches = found.pop("matches")
    pages = max(1, -(-len(matches) // f.per))
    page = min(f.page, pages - 1)
    groups = await asyncio.to_thread(_page_lines, org, matches[page * f.per:(page + 1) * f.per])
    for group in groups:
        group["energy"] = await _energy_of(org, group["rows"])
        group["rows"] = _row_view(group["rows"])
    return _zipped_json(request, {**found, "total": len(matches), "page": page, "pages": pages, "groups": groups})


@router.post("/review/ids")
async def review_line_ids(f: ReviewFilter, user: dict = Depends(get_current_user)):
    """Every main line that passes the filters, on all pages, for actions on the whole result."""
    found = await asyncio.to_thread(_select_lines, _org(user), f)
    return {"jobs": {job_id: [row_id for row_id, _ in lines] for job_id, lines in review_page.by_job(found["matches"]).items()}}


class RowsQuery(BaseModel):
    row_ids: list[str]


@router.post("/jobs/{job_id}/rows/query")
async def query_rows(job_id: str, q: RowsQuery, request: Request, user: dict = Depends(get_current_user)):
    """The given lines with the other lines of their items, for a line that is not on the visible page."""
    org = _org(user)
    item_ids = await asyncio.to_thread(_items_of, org, job_id, q.row_ids)
    rows = (await asyncio.to_thread(_read_job, org, job_id, item_ids))["rows"]
    return _zipped_json(request, {"rows": _row_view(rows)})


@router.get("/jobs/{job_id}/rows")
def get_rows(job_id: str, request: Request, user: dict = Depends(get_current_user)):
    return _zipped_json(request, _row_view(_read_job(_org(user), job_id).get("rows", [])))


def _remove_job(org: str, job_id: str) -> None:
    s = _summary(org, job_id)
    QUEUE.remove(job_id)
    JOBS.delete(job_id)
    ROWS.delete(org, job_id)
    store.Checkpoint(org, job_id).clear()
    partial.clear(org, job_id)
    DB.ocr_ext_jobs.delete_one({"job_id": job_id, "organization_id": org})
    DB.ocr_ext_deleted.update_one({"job_id": job_id, "organization_id": org}, {"$set": {"names": s.get("names", []), "rows": s.get("row_count", 0), "pages": sum(d.get("pages") or 0 for d in s.get("documents", [])),
                                                                           "mode": s.get("mode"), "extract_credits": (s.get("usage") or {}).get("by_step", {}).get("extract", {}).get("credits", 0),
                                                                           "deleted_at": time.time()}}, upsert=True)
    for key in filter(None, s.get("file_keys", [])):
        try:
            r2().client.delete_object(Bucket=_bucket(), Key=key)
        except Exception:  # noqa: BLE001
            logger.warning("Could not delete %s from storage", key)


@router.delete("/jobs/{job_id}")
def delete_job(job_id: str, user: dict = Depends(get_current_user)):
    _remove_job(_org(user), job_id)
    return {"ok": True}


class DiscardRequest(BaseModel):
    row_ids: list[str] | None = None


@router.post("/jobs/{job_id}/discard-rejected")
def discard_rejected(job_id: str, body: DiscardRequest, user: dict = Depends(get_current_user)):
    """Permanently delete rejected lines. An extraction with nothing left to review (every remaining line saved) is removed with its file."""
    org = _org(user)
    _ensure_rows(org, job_id)
    job = _read_job(org, job_id, ROWS.item_ids(org, job_id, **{"index.review.state": "rejected", "index.review.saved": False}))
    pick = set(body.row_ids) if body.row_ids else None
    gone = {r["row_id"] for r in job["rows"] if (r.get("review") or {}).get("state") == "rejected" and not (r.get("review") or {}).get("saved") and (pick is None or r["row_id"] in pick)}
    gone |= {r["row_id"] for r in job["rows"] if r.get("parent_id") in gone}
    job["rows"] = [r for r in job["rows"] if r["row_id"] not in gone]
    empty = [i["item_id"] for i in job["items"] if i["item_id"] not in {r["item_id"] for r in job["rows"]}]
    _save_job(org, job)
    ROWS.purge(org, job_id, list(gone), empty)
    if not ROWS.count(org, job_id, **{"index.review.saved": False}):
        _remove_job(org, job_id)
        return {"deleted": len(gone), "job_removed": True}
    _cleanup_files(org, job_id, drop_empty=True)
    return {"deleted": len(gone), "job_removed": False}


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str, user: dict = Depends(get_current_user)):
    _summary(_org(user), job_id)
    state = QUEUE.cancel(job_id)
    if state is None:
        raise HTTPException(404, "No such job")
    return {"status": state}


@router.post("/jobs/{job_id}/retry")
def retry_job(job_id: str, user: dict = Depends(get_current_user)):
    _summary(_org(user), job_id)
    if not QUEUE.retry(job_id):
        raise HTTPException(409, "Only a failed, cancelled or interrupted job can be retried")
    return {"status": "queued", **QUEUE.wait_info(job_id)}


# ------------------------------------------------------------------ review actions
class EnvironmentEdit(BaseModel):
    kind: str
    stream: str | None = None
    source: str | None = None
    destination: str | None = None
    treatment: str | None = None
    water_stress: str | None = None
    tds: str | None = None
    sent_to_other_org: str | None = None
    category: str | None = None
    outcome: str | None = None
    recovery: str | None = None
    disposal: str | None = None
    location: str | None = None
    values: dict | None = None      # water: the fields of Environment > Water
    records: dict | None = None     # waste: {subcategory: the fields of Environment > Waste}


def _environment_of(e: EnvironmentEdit) -> dict | None:
    env = environment.clean(e.model_dump(exclude_none=True))
    if env and env.get("values"):
        if not env.get("stream"):
            raise HTTPException(400, "Choose the water subcategory")
        try:
            env["values"] = env_save.checked_values(env["stream"], env["values"])
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        env = env_save.described(env)
    elif env and env.get("records"):
        try:
            env["records"] = env_save.checked_records(env["records"])
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        env = env_save.described_waste(env)
    return env


def _apply_env_total(item: dict, row: dict | None, env: dict) -> bool:
    """The water or waste form's total is the line's quantity. True when that changed the quantity."""
    water = env["kind"] == "water"
    total = (env_save.total_litres(env) if env.get("values") else None) if water else env_save.total_kg(env)
    if total is None:
        return False
    current, unit, *_ = to_canonical((row or item).get("quantity"), (row or item).get("unit"))
    if water:
        current = current * 1000 if unit == "m3" and current is not None else current
    if unit in (("L", "m3") if water else ("kg",)) and current is not None and abs(current - total) <= 0.001:
        return False
    item["quantity"], item["unit"] = total, "L" if water else "kg"
    return True


@router.get("/jobs/{job_id}/rows/{row_id}/water-fields")
def water_fields(job_id: str, row_id: str, stream: str, user: dict = Depends(get_current_user)):
    """Starting values of the water form for one subcategory: what was saved, else filled from the line."""
    job = _read_job(_org(user), job_id, row_id=row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id and not r.get("derived")), None)
    if row is None or stream not in environment.OPTIONS["water"]["stream"]:
        raise HTTPException(404, "No such water line")
    env = row.get("env") or {}
    if env.get("stream") == stream and env.get("values"):
        return {"values": env["values"]}
    facts = {**(env if env.get("kind") == "water" else {}), "kind": "water", "stream": stream}
    return {"values": env_save.prefill(facts, row.get("quantity"), row.get("unit"))}


@router.get("/jobs/{job_id}/rows/{row_id}/waste-fields")
def waste_fields(job_id: str, row_id: str, user: dict = Depends(get_current_user)):
    """The waste forms of a line: what was saved, else filled from the line, plus a starting point for the other subcategories."""
    job = _read_job(_org(user), job_id, row_id=row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id and (r.get("env") or {}).get("kind") == "waste"), None)
    if row is None:
        raise HTTPException(404, "No such waste line")
    env = row["env"]
    suggested = env_save.prefill_waste(env, row.get("quantity"), row.get("unit"))
    records = env.get("records") or {name: suggested[name] for name in env_save.planned(env) if name in suggested}
    return {"records": records, "suggested": suggested}


class ItemEdit(BaseModel):
    activity_id: str | None = None
    use_context: str | None = None
    quantity: float | None = None
    unit: str | None = None
    amount: float | None = None
    facility_id: str | None = None
    reporting_period: str | None = None
    energy_source: str | None = None
    override: Override | None = None
    factor_id: str | None = None
    environment: EnvironmentEdit | None = None      # water or waste record details
    remember: bool = True
    scope: str = "vendor"


@router.patch("/jobs/{job_id}/rows/{row_id}/linked")
def edit_linked_row(job_id: str, row_id: str, e: ItemEdit, user: dict = Depends(get_current_user)):
    """Edit one linked ("added automatically") line on its own: the main line and the other linked lines are left exactly as they are."""
    org = _org(user)
    job = _read_job(org, job_id, row_id=row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id and r.get("derived")), None)
    if row is None:
        raise HTTPException(404, "No such linked line")
    if (row.get("review") or {}).get("saved"):
        raise HTTPException(409, "This line is already saved to GHG records. Change the emission record there instead.")
    item = copy.deepcopy(next(i for i in job["items"] if i["item_id"] == row["item_id"]))
    before = audit.snapshot(row)
    if e.facility_id:
        fac = next((f for f in _facilities(org) if f["id"] == e.facility_id), None)
        if not fac:
            raise HTTPException(400, "Unknown facility")
        row["facility"] = {"id": fac["id"], "name": fac["name"], "method": "set by reviewer", "confidence": 0.99}
        item["facility_hint"] = fac["name"]
    if e.reporting_period:
        if not plausible_month(e.reporting_period):
            raise HTTPException(400, "Period must be YYYY-MM")
        row["reporting_period"] = e.reporting_period
        item["period_hint"], item["period_start"], item["period_end"], item["date"] = e.reporting_period, None, None, None
    if row.get("companion") == "energy" and (e.quantity is not None or e.unit or e.energy_source):
        try:
            energyrow.set_value(row, e.quantity, e.unit, e.energy_source)
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        row["checks"] = row_checks(row, item)
        finish(row, item)
    elif e.override:
        apply_override(row, item, e.override, False, org)
        if e.remember and row.get("companion") == "c3_wtt":
            wtt_item = next(i for i in job["items"] if i["item_id"] == row["item_id"])
            DB.ocr_ext_factor_choices.update_one({"organization_id": org, "key": FactorIndex.wtt_key(wtt_item)},
                                                 {"$set": {"collection": e.override.factor_collection, "factor_id": e.override.factor_id}}, upsert=True)
    elif e.quantity is not None or e.unit is not None or e.amount is not None:
        raise HTTPException(400, "Choose the emission factor together with the quantity and unit for this linked line")
    else:
        row["checks"] = row_checks(row, item)
        finish(row, item)
    row["review"] = {**(row.get("review") or {}), "state": row["review_status"], "edited": True}
    row["shown"] = rowstate.shown(row)
    _save_job(org, job)
    AUDIT.record(org, job_id, "edited", _actor(user), item_id=row["item_id"], row_id=row_id, label=row.get("extracted_item"),
                 changes=audit.diff(before, audit.snapshot(row)), note="Linked line edited on its own")
    return row


@router.patch("/jobs/{job_id}/items/{item_id}")
def edit_item(job_id: str, item_id: str, e: ItemEdit, user: dict = Depends(get_current_user)):
    org = _org(user)
    job = _read_job(org, job_id, [item_id])
    item = next((i for i in job["items"] if i["item_id"] == item_id), None)
    if item is None:
        raise HTTPException(404, "No such item")
    tax = load().taxonomy
    if any(_is_written(r) for r in job["rows"] if r["item_id"] == item_id):
        raise HTTPException(409, "This line is already saved to GHG records. Change the emission record there instead.")
    old = similar.main_row([r for r in job["rows"] if r["item_id"] == item_id])
    dec = dict(job["decisions"].get(item["group_key"], {})) if not old else dict(old["decision"])
    for k in ("quantity", "unit", "amount"):
        v = getattr(e, k)
        if v is not None:
            item[k] = v
    if e.amount is not None:          # the reviewer's amount is the full amount: no share of extras, nothing left to doubt
        item["spend_amount"], item["spend_note"], item["spend_warning"] = e.amount, None, None
    if e.reporting_period:
        if not plausible_month(e.reporting_period):
            raise HTTPException(400, "Period must be YYYY-MM")
        item["period_hint"], item["period_start"], item["period_end"], item["date"] = e.reporting_period, None, None, None
    facs = _facilities(org)
    fac = None
    if e.facility_id:
        fac = next((f for f in facs if f["id"] == e.facility_id), None)
        if not fac:
            raise HTTPException(400, "Unknown facility")
        item["facility_hint"], item["consumer_number"], item["buyer_gstin"] = fac["name"], None, None
    water, resized = None, False
    if e.environment:
        item["env"] = _environment_of(e.environment)
        water = item["env"] if (item["env"] or {}).get("kind") == "water" else None
        if item["env"]:
            resized = _apply_env_total(item, old, item["env"])
    elif (e.quantity is not None or e.unit is not None) and item.get("env"):
        for key in ("values", "records"):      # the quantity changed: the water or waste form is filled from the line again
            item["env"].pop(key, None)
    changed_class = bool(e.activity_id) or bool(e.use_context) or bool(e.factor_id)
    if e.factor_id:
        entry = factor_source.get_index().entry_by_id(e.factor_id)
        if not entry:
            raise HTTPException(400, "Unknown emission factor")
        dec = {"activity_id": None, "factor_match": slim(entry), "confidence": 0.99, "source": "user", "context": {}, "alternatives": [],
               "reason": "Emission factor chosen by reviewer", "question": None}
    elif e.activity_id:
        if e.activity_id not in tax.activities:
            raise HTTPException(400, "Unknown activity")
        ctx = dict(dec.get("context") or {}) if e.activity_id == dec.get("activity_id") else {}
        if e.use_context:
            ctx["use_context"] = e.use_context
        dec = {"activity_id": e.activity_id, "confidence": 0.99, "source": "user", "context": ctx,
               "context_confidence": {k: 0.99 for k in ctx}, "reason": "Set by reviewer", "alternatives": [], "question": None}
    elif e.use_context:
        dec = {**dec, "context": {**(dec.get("context") or {}), "use_context": e.use_context},
               "context_confidence": {**(dec.get("context_confidence") or {}), "use_context": 0.99}, "question": None, "level": "certain", "tags": ["confirmed_by_you"],
               "confidence": max(dec.get("confidence", 0), 0.95), "source": "user", "reason": "Use confirmed by reviewer"}
    if water:      # saving the water form confirms the line
        dec, changed_class = environment.water_decision(water, by_person=True), True
    eng = _engine(org, facs)
    override = e.override
    keeps_choice = old and (old.get("companion") == wastepair.GHG or (e.environment and not water))
    if not override and keeps_choice and not (e.activity_id or e.factor_id):      # a waste or facility change keeps the chosen emission factor
        override = similar.override_for(old, {**old, "quantity": item.get("quantity"), "unit": item.get("unit")} if resized else old)
    new_rows = similar.rebuild_rows(eng, org, item, dec, override, fac, e.remember)
    if not e.remember:
        for r in new_rows:
            r["review"]["no_learn"] = True
    remember = e.remember and changed_class and (dec.get("activity_id") or dec.get("factor_match"))
    learned = dec if remember else {"factor_match": {"id": e.override.factor_id}} if e.override and e.remember else None
    if learned:
        eng.classifier.remember(item, learned, source="user", scope="all" if e.scope == "all" else "vendor", confirmed_by=_actor(user))
    job["rows"] = new_rows
    _save_job(org, job)
    parent = similar.main_row(new_rows)
    note = ("Classification confirmed and remembered for " + ("this wording from any vendor" if e.scope == "all" else "this vendor")) if remember \
        else "Classification confirmed" if changed_class else None
    AUDIT.record(org, job_id, "edited", _actor(user), item_id=item_id, row_id=(parent or {}).get("row_id"), label=(parent or {}).get("extracted_item"),
                 changes=audit.diff(audit.snapshot(old), audit.snapshot(parent)), note=note)
    return new_rows


def _factor_of(value: str) -> dict | None:
    return factor_source.get_index().entry_by_id(value[7:]) if value.startswith("factor:") else None


@router.post("/jobs/{job_id}/items/{item_id}/publish-mapping")
def publish_mapping(job_id: str, item_id: str, user: dict = Depends(get_current_user)):
    """A platform expert shares a confirmed product -> factor mapping with all organisations, as a suggestion only."""
    if user.get("role") != "super_admin":
        raise HTTPException(403, "Only a platform expert can publish a global mapping")
    job = _read_job(_org(user), job_id, [item_id])
    row = similar.main_row(job.get("rows", []))
    if not row or not similar.is_confirmed(row):
        raise HTTPException(400, "Confirm this line before publishing it")
    item = job["items"][0]
    value, _ = answer_of(row)
    family, factor = mapping.family_of(item), _factor_of(value or "")
    if not family or not factor:
        raise HTTPException(400, "A global mapping needs a recognised product and an emission factor")
    saved = mapping.anonymised(mapping.record(item, factor, _actor(user)))
    MEMORY.save_decision(mapping.GLOBAL_ORG, f"f:{family}", value, {}, "user", saved)
    return {"published": True, "product": saved["product_identity"], "factor": factor["name"]}


SIMILAR_SHOWN = 100


def _similar(org: str, job_id: str, item_id: str) -> tuple[dict, dict, dict[str, list[dict]]]:
    """(the confirmed main row, {item_id: item}, {item_id: rows}) of the open lines of the same product."""
    _ensure_rows(org, job_id)
    ROWS.add_missing_matches(org, job_id)
    source = similar.main_row(_read_job(org, job_id, [item_id])["rows"])
    key = match_of(source) if source and similar.is_confirmed(source) else None
    others = ROWS.item_ids(org, job_id, **{"index.match": key, "index.derived": False, "index.review.saved": False}) if key else []
    others = [i for i in others if i != item_id]
    job = _read_job(org, job_id, others) if others else {"rows": [], "items": []}
    rows: dict[str, list[dict]] = {}
    for r in job["rows"]:
        rows.setdefault(r["item_id"], []).append(r)
    items = {i["item_id"]: i for i in job["items"] if similar.is_open(rows.get(i["item_id"], []))}
    return source, items, {item: rows[item] for item in items}


@router.get("/jobs/{job_id}/items/{item_id}/similar")
def similar_lines(job_id: str, item_id: str, user: dict = Depends(get_current_user)):
    source, items, rows = _similar(_org(user), job_id, item_id)
    if not items:
        return {"count": 0, "label": "", "lines": []}
    label = similar.confirmed_label(source, lambda a: load().taxonomy.activities.get(a, {}).get("label"))
    lines = []
    for other in list(items)[:SIMILAR_SHOWN]:
        r = similar.main_row(rows[other])
        lines.append({"item_id": other, "item": r.get("extracted_item"), "quantity": r.get("quantity"), "unit": r.get("unit"),
                      "current": (r.get("ghg") or {}).get("subcategory_label")})
    return {"count": len(items), "label": label, "lines": lines}


class ApplySimilar(BaseModel):
    exclude: list[str] = []


@router.post("/jobs/{job_id}/items/{item_id}/similar")
def apply_similar(job_id: str, item_id: str, body: ApplySimilar, user: dict = Depends(get_current_user)):
    org = _org(user)
    source, items, rows = _similar(org, job_id, item_id)
    chosen = [i for i in items if i not in set(body.exclude)]
    if not chosen:
        return {"applied": 0, "skipped": []}
    job = _read_job(org, job_id, chosen)
    eng = _engine(org)
    replaced, skipped = {}, []
    for item in job["items"]:
        try:
            new_rows = similar.apply_to(eng, org, source, item, rows[item["item_id"]])
        except HTTPException as e:
            skipped.append({"item_id": item["item_id"], "item": item.get("description"), "reason": e.detail})
            continue
        if new_rows:
            replaced[item["item_id"]] = new_rows
    job["rows"] = [r for r in job["rows"] if r["item_id"] not in replaced] + [r for new_rows in replaced.values() for r in new_rows]
    _save_job(org, job)
    for other, new_rows in replaced.items():
        old, new = similar.main_row(rows[other]), similar.main_row(new_rows)
        AUDIT.record(org, job_id, "edited", _actor(user), item_id=other, row_id=new["row_id"], label=new.get("extracted_item"),
                     changes=audit.diff(audit.snapshot(old), audit.snapshot(new)), note="Same answer applied from a confirmed line")
    return {"applied": len(replaced), "skipped": skipped}


class ReviewAction(BaseModel):
    row_ids: list[str]
    state: str


def _apply_review(org: str, job_id: str, a: ReviewAction, user: dict):
    if a.state not in ("approved", "rejected", "reset"):
        raise HTTPException(400, "state must be approved, rejected or reset")
    job = _read_job(org, job_id, _items_of(org, job_id, a.row_ids))
    who = _actor(user)
    ids = set(a.row_ids)
    ids = with_linked(job["rows"], ids, a.state)
    n, blocked, locked, not_added = 0, [], [], []
    if a.state in ("rejected", "reset"):
        saved_ids = {r["row_id"] for r in job["rows"] if (r.get("review") or {}).get("saved")}
        saved_ids |= {r["row_id"] for r in job["rows"] if r.get("parent_id") in saved_ids}
        locked = sorted(ids & saved_ids)
        ids -= saved_ids
    if a.state == "approved":
        bad = approval_blockers(job["rows"], ids)
        not_added = sorted(optional_unresolved(job["rows"], ids) - bad)
        blocked = sorted(bad)
        for r in job["rows"]:
            if r["row_id"] in bad and not r.get("derived"):
                AUDIT.record(org, job_id, "approval_blocked", who, item_id=r["item_id"], row_id=r["row_id"], label=r.get("extracted_item"),
                             note="Not approved: needs a formula, facility and period first")
        ids -= bad | set(not_added)
    for r in job["rows"]:
        if r["row_id"] in ids:
            before = (r.get("review") or {}).get("state") or r.get("review_status")
            r["review"] = {**(r.get("review") or {}), "state": r["review_status"] if a.state == "reset" else a.state, "at": time.time(), "by": who}
            n += 1
            if not r.get("derived"):
                AUDIT.record(org, job_id, a.state, who, item_id=r["item_id"], row_id=r["row_id"], label=r.get("extracted_item"),
                             changes={"review_state": [before, r["review"]["state"]]})
                if a.state == "approved":
                    if (r.get("quantity") or 0) > 0 and r.get("reporting_period"):
                        MEMORY.add_history(org, plausibility.history_key(r), r["reporting_period"], r["quantity"], r.get("unit"), job_id, r["row_id"])
    _save_job(org, job)
    if a.state == "approved":
        items = {i["item_id"]: i for i in job["items"]}
        learn_from_approvals(MEMORY, org, [(r, items[r["item_id"]]) for r in job["rows"] if r["row_id"] in ids and wastepair.teaches(r) and r["item_id"] in items],
                             factor_of=_factor_of, confirmed_by=who)
    return job, ids, {"updated": n, "blocked": blocked, "locked": locked, "not_added": not_added}


@router.post("/jobs/{job_id}/review")
async def review(job_id: str, a: ReviewAction, user: dict = Depends(get_current_user)):
    org = _org(user)
    job, ids, out = await asyncio.to_thread(_apply_review, org, job_id, a, user)
    if a.state == "approved" and ids:
        out["save"] = await _save_rows(org, user, job_id, job, ids)
    await asyncio.to_thread(_cleanup_files, org, job_id)
    return out


@router.get("/jobs/{job_id}/audit")
def job_audit(job_id: str, item_id: str | None = None, limit: int = 200, user: dict = Depends(get_current_user)):
    org = _org(user)
    _summary(org, job_id)
    return AUDIT.for_item(org, job_id, item_id) if item_id else AUDIT.for_job(org, job_id, min(limit, 1000))


@router.get("/jobs/{job_id}/page")
def page_image(job_id: str, file: str, page: int = 1, q: str = "", user: dict = Depends(get_current_user)):
    org = _org(user)
    s = _summary(org, job_id)
    name = Path(file).name
    key = next((k for n, k in zip(s.get("names", []), s.get("file_keys", [])) if n == name), None)
    if not key:
        raise HTTPException(404, "The original file was removed after all its lines were saved or rejected" if name in s.get("files_removed", []) else "File not found")
    body = r2().client.get_object(Bucket=_bucket(), Key=key)["Body"].read()
    suf = Path(name).suffix.lower()
    if suf == ".pdf":
        import fitz
        doc = fitz.open(stream=body, filetype="pdf")
        pg = doc[max(0, min(page - 1, len(doc) - 1))]
        found = 0
        if q:
            for needle in [q, *[x for x in re.split(r"\s{2,}|,|;", q) if len(x.strip()) > 5]]:
                rects = pg.search_for(needle.strip())
                for r in rects[:6]:
                    a = pg.add_highlight_annot(r)
                    a.set_colors(stroke=(1, 0.85, 0.2))
                    a.update()
                found += len(rects)
                if rects:
                    break
        return Response(pg.get_pixmap(dpi=110).tobytes("png"), media_type="image/png", headers={"X-Highlights": str(found), "X-Pages": str(len(doc))})
    from PIL import Image
    for mod in ("pillow_avif",):
        try:
            __import__(mod)
        except ImportError:
            pass
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    buf = io.BytesIO()
    Image.open(io.BytesIO(body)).convert("RGB").save(buf, "PNG")
    return Response(buf.getvalue(), media_type="image/png")


# ------------------------------------------------------------------ credits
OTHER_MODULES = {"REPO_PILOT": "Repo-Pilot", "PEERS": "Peer Benchmarking"}   # modules that spend from the same credit balance


def _other_label(e: dict) -> str:
    detail = e.get("detail") or ""
    return {"repo_pilot.ask": f"Question: {detail}", "peers.briefing": f"Briefing {detail}"}.get(e.get("step"), detail) or "-"


@router.get("/usage")
def usage_report(days: int = 30, user: dict = Depends(get_current_user)):
    org = _org(user)
    _ensure_trial(org)
    days = max(1, min(days, 365))
    since = time.time() - days * 86400
    rep = LEDGER.report(org, since)
    others = list(DB.ocr_ext_usage_events.find({"organization_id": org, "source": {"$in": list(OTHER_MODULES)}, "ts": {"$gte": since}}, {"_id": 0}).sort("ts", -1))
    other_ids = {e["job_id"] for e in others}
    rep["by_job"] = [j for j in rep["by_job"] if j["job_id"] not in other_ids]
    info = {}
    for j in DB.ocr_ext_jobs.find({"organization_id": org}, {"_id": 0, "job_id": 1, "names": 1, "row_count": 1, "documents": 1, "mode": 1, "usage": 1}):
        info[j["job_id"]] = {"names": j.get("names", []), "rows": j.get("row_count", 0), "files": len(j.get("names", [])),
                             "pages": sum(d.get("pages") or 0 for d in j.get("documents", [])), "mode": j.get("mode"),
                             "extract_credits": (j.get("usage") or {}).get("by_step", {}).get("extract", {}).get("credits", 0)}
    gone = {d["job_id"]: d for d in DB.ocr_ext_deleted.find({"organization_id": org}, {"_id": 0})}
    for jb in rep["by_job"]:
        d = gone.get(jb["job_id"])
        jb.update(info.get(jb["job_id"]) or ({"names": d["names"], "rows": d.get("rows", 0), "files": len(d["names"]), "pages": d.get("pages", 0), "mode": d.get("mode"),
                                              "extract_credits": d.get("extract_credits", 0), "deleted": True} if d else {"names": ["(deleted job)"], "rows": 0, "files": 0, "pages": 0, "mode": None, "deleted": True}))
    rep["usage_rows"] = sorted(
        [{"id": j["job_id"], "module": "OCR Extraction", "document": ", ".join(j.get("names") or []) if j.get("names", [""])[0] != "(deleted job)" else "(deleted)",
          "who": j.get("user"), "ts": j.get("ts"), "credits": j.get("credits")} for j in rep["by_job"]]
        + [{"id": f"{e['job_id']}-{e['ts']}", "module": OTHER_MODULES[e["source"]], "document": _other_label(e), "who": e.get("user_name"), "ts": e["ts"], "credits": e["credits"]} for e in others],
        key=lambda r: r["ts"] or 0, reverse=True)
    st = rep["summary"]["by_step"]
    pages = sum(j["pages"] for j in rep["by_job"] if j.get("mode") == "fast")
    models = load().policy["models"]
    fast_extract = sum(info.get(j["job_id"], {}).get("extract_credits", 0) for j in rep["by_job"] if j.get("mode") == "fast")
    rep["estimate"] = {
        "per_page_fast": round(fast_extract / pages, 2) if pages and fast_extract else usage.event("extract", "anthropic", models["extract_fast"], 6000, 1200)["credits"],
        "per_page_think": usage.event("extract", "anthropic", models["extract_think"], 6000, 1500)["credits"],
        "per_item": round(st["classify"]["credits"] / st["classify"]["calls"], 3) if st.get("classify", {}).get("calls") else 0.05,
    }
    pr = usage.pricing()
    rep["pricing"] = {"credit": {k: v for k, v in pr["credit"].items() if not k.startswith("_")}, "steps": pr["steps"],
                      "models": {k: {kk: vv for kk, vv in v.items() if not kk.startswith("_")} for k, v in pr["models"].items()}}
    tm = load().policy.get("timing", {})
    rep["estimate"].update(sec_per_page_fast=tm.get("sec_per_page_fast", 10), sec_per_page_think=tm.get("sec_per_page_think", 25),
                           sec_per_sheet=tm.get("sec_per_sheet", 4))
    rep["days"] = days
    rep["can_grant"] = user.get("role") == "super_admin"
    return rep


class Grant(BaseModel):
    credits: float
    note: str = ""
    organization_id: str | None = None


@router.post("/usage/grant")
def usage_grant(g: Grant, user: dict = Depends(get_current_user)):
    if user.get("role") != "super_admin":
        raise HTTPException(403, "Only a platform administrator can add credits")
    if not 0 < g.credits <= 1_000_000:
        raise HTTPException(400, "Credits must be between 0 and 1,000,000")
    org = g.organization_id or _org(user)
    LEDGER.grant(org, g.credits, g.note or "Top-up")
    return LEDGER.balance(org)


# ------------------------------------------------------------------ reference data and learned decisions
@router.get("/meta")
def meta(user: dict = Depends(get_current_user)):
    org = _org(user)
    cfg = load()
    tax = cfg.taxonomy
    return {
        "ai": {"claude": llm.enabled(), "providers": [p.name for p in _engine(org).classifier.providers if p.available()]},
        "domains": tax.domains,
        "activities": [{"id": a["id"], "label": a["label"], "domain": a["domain"], "context_key": tax.context_key(a["id"])} for a in tax.raw["activities"]],
        "use_context": {"stationary_equipment": "Own fixed equipment (DG set, boiler, furnace)", "company_vehicle": "Own/leased vehicles",
                        "offroad_equipment": "Forklifts, cranes, hydras, site machinery", "third_party_vehicle": "Transporter's vehicle"},
        "policy": cfg.policy["review"],
        "facilities": [{"id": f["id"], "name": f["name"]} for f in _facilities(org)],
    }


def _describe_key(key: str) -> dict:
    parts = key[2:].split("|")
    return {"wording": parts[0], "dimension": parts[1] if len(parts) > 1 else "", "vendor": parts[2] if key.startswith("x:") and len(parts) > 2 else "",
            "scope": "vendor" if key.startswith("x:") else "all"}


@router.get("/memory")
def memory_list(user: dict = Depends(get_current_user)):
    idx = factor_source.get_index()
    acts = load().taxonomy.activities
    out = []
    for r in MEMORY.list_decisions(_org(user)):
        aid = str(r["activity_id"])
        ent = idx.entry_by_id(aid[7:]) if aid.startswith("factor:") else None
        label = _factor_label(ent) if ent else (acts[aid]["label"] if aid in acts else None)
        out.append({**r, **_describe_key(r["key"]), "confirmed": r["source"] == "user", "means_label": label or "Retired item - no longer used",
                    "editable": ent is not None})
    return out


def _factor_label(ent: dict) -> str:
    return f"{ent['name']} ({ent['category'].split(' - ')[0]}, {ent['method']})"


@router.get("/memory/factors")
def memory_factors(q: str = "", user: dict = Depends(get_current_user)):
    return [{"id": f"factor:{e['id']}", "label": _factor_label(e)} for e in factor_source.get_index().search(q)]


class MemoryChange(BaseModel):
    key: str
    activity_id: str | None = None


@router.post("/memory/forget")
def memory_forget(c: MemoryChange, user: dict = Depends(get_current_user)):
    org = _org(user)
    if not MEMORY.delete_decision(org, c.key):
        raise HTTPException(404, "No such memory")
    AUDIT.record(org, "memory", "memory_forgotten", _actor(user), label=c.key, note="Learned decision removed")
    return {"ok": True}


@router.post("/memory/change")
def memory_change(c: MemoryChange, user: dict = Depends(get_current_user)):
    org = _org(user)
    ent = factor_source.get_index().entry_by_id(c.activity_id[7:]) if c.activity_id and c.activity_id.startswith("factor:") else None
    if not ent:
        raise HTTPException(400, "Unknown emission factor")
    if not MEMORY.set_decision(org, c.key, c.activity_id):
        raise HTTPException(404, "No such memory")
    AUDIT.record(org, "memory", "memory_changed", _actor(user), label=c.key, note=f"Now means {_factor_label(ent)}")
    return {"ok": True}


@router.post("/memory/share")
def memory_share(c: MemoryChange, user: dict = Depends(get_current_user)):
    org = _org(user)
    new = MEMORY.share_with_all_vendors(org, c.key)
    if not new:
        raise HTTPException(400, "Only a vendor-specific decision can be shared with all vendors")
    AUDIT.record(org, "memory", "memory_shared", _actor(user), label=c.key, note="Applied to all vendors")
    return {"key": new}


@router.delete("/memory")
def memory_clear(user: dict = Depends(get_current_user)):
    MEMORY.delete_all_decisions(_org(user))
    return {"ok": True}


# ------------------------------------------------------------------ save to GHG records
from .ghg_save import energy as energy_save, environment as env_save, saver  # noqa: E402


def _raw_rec(row: dict) -> dict:
    from extractor_core.export import to_record
    return to_record(row)


@router.get("/jobs/{job_id}/rows/{row_id}/factors")
async def row_factors(job_id: str, row_id: str, q: str = "", user: dict = Depends(get_current_user)):
    org = _org(user)
    job = await asyncio.to_thread(_read_job, org, job_id, None, row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id), None)
    if not row:
        raise HTTPException(404, "No such row")
    rec = _raw_rec(row)
    try:
        category = await saver.resolve_category(mongo_db, rec)
    except saver.SaveError as e:
        raise HTTPException(400, str(e))
    chosen = (row.get("review") or {}).get("factor")
    try:
        current = await saver.resolve_factor(mongo_db, org, rec, category, chosen)
    except saver.SaveError:
        current = None
    fac = await mongo_db.facilities.find_one({"id": (row.get("facility") or {}).get("id"), "organization_id": org}, {"_id": 0, "sector": 1}) if (row.get("facility") or {}).get("id") else None
    opts = await saver.search_factors(mongo_db, rec, category, q, limit=300, sector=(fac or {}).get("sector") or None, unique=True)
    opts = [o for o in opts if not is_water_factor(o["label"])]
    return {"category": category["name"], "current": current, "options": drop_non_fuel(row, opts)}


@router.get("/jobs/{job_id}/rows/{row_id}/edit-config")
async def row_edit_config(job_id: str, row_id: str, user: dict = Depends(get_current_user)):
    org = _org(user)
    job = await asyncio.to_thread(_read_job, org, job_id, None, row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id), None)
    if not row:
        raise HTTPException(404, "No such row")
    return await edit_config(mongo_db, org, row)


@router.get("/jobs/{job_id}/rows/{row_id}/factor-options")
async def row_factor_options(job_id: str, row_id: str, scope: str, category_id: str, method: str = "activity", q: str = "", facility_id: str | None = None, user: dict = Depends(get_current_user)):
    org = _org(user)
    job = await asyncio.to_thread(_read_job, org, job_id, None, row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id), None)
    if not row:
        raise HTTPException(404, "No such row")
    return {"options": await factor_options(mongo_db, row, scope, category_id, method, q, org, facility_id)}


@router.get("/jobs/{job_id}/rows/{row_id}/factor-prefill")
async def row_factor_prefill(job_id: str, row_id: str, collection: str, factor_id: str, category_id: str, method: str = "activity", user: dict = Depends(get_current_user)):
    org = _org(user)
    job = await asyncio.to_thread(_read_job, org, job_id, None, row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id), None)
    item = next((i for i in job["items"] if row and i["item_id"] == row["item_id"]), None)
    if not row or not item:
        raise HTTPException(404, "No such row")
    if collection not in ("fuel_database", "scope3_ef"):
        raise HTTPException(400, "Unknown factor table")
    return await asyncio.to_thread(prefill, item, collection, factor_id, category_id, method)


class FactorChoice(BaseModel):
    collection: str
    id: str
    remember: bool = True
    quantity: float | None = None
    unit: str | None = None


@router.post("/jobs/{job_id}/rows/{row_id}/factor")
async def choose_factor(job_id: str, row_id: str, c: FactorChoice, user: dict = Depends(get_current_user)):
    org = _org(user)
    if c.collection not in ("fuel_database", "scope3_ef"):
        raise HTTPException(400, "Unknown factor table")
    if not await mongo_db[c.collection].find_one({"id": c.id}, {"_id": 1}):
        raise HTTPException(404, "No such emission factor")
    job = await asyncio.to_thread(_read_job, org, job_id, None, row_id)
    row = next((r for r in job["rows"] if r["row_id"] == row_id), None)
    if not row:
        raise HTTPException(404, "No such row")
    group = [r for r in job["rows"] if r["row_id"] == row_id]
    for r in group:
        r["review"] = {**(r.get("review") or {}), "factor": {"collection": c.collection, "id": c.id}}
        r["review"].pop("save_error", None)
    if c.quantity is not None and c.unit:
        fdoc = await mongo_db[c.collection].find_one({"id": c.id}, {"_id": 0})
        opt = saver._option(fdoc, c.collection)
        allowed = [u.lower() for u in opt["allowed_units"]]
        if allowed and c.unit.lower() not in allowed:
            raise HTTPException(400, f"Unit '{c.unit}' is not allowed for '{opt['label']}'. Allowed: {', '.join(opt['allowed_units'])}")
        item = next(i for i in job["items"] if i["item_id"] == row["item_id"])
        key = {"scope_1": "qty", "biogenic": "qty", "scope_2": "qty_energy", "scope_3": "activity_value"}.get(row["ghg"].get("scope"), "activity_value")
        row["calc"] = {**row["calc"], "formula_id": row["calc"].get("formula_id") or "reviewer_selection", "fields": {key: c.quantity, f"{key}_unit": c.unit},
                       "missing": [], "status": "ok"}
        row["quantity"], row["unit"] = c.quantity, c.unit
        if row.get("companion") == "c3_wtt":
            row["ghg"] = {**row["ghg"], "subcategory": opt["label"], "subcategory_label": opt["label"], "subcategory_id": opt["id"]}
        row["checks"] = row_checks(row, item)
        finish(row, item)
    if c.remember:
        await mongo_db.ocr_ext_factor_choices.update_one({"organization_id": org, "key": saver.factor_key(_raw_rec(row))},
                                                         {"$set": {"collection": c.collection, "factor_id": c.id}}, upsert=True)
        if row.get("companion") == "c3_wtt":
            wtt_item = next(i for i in job["items"] if i["item_id"] == row["item_id"])
            await mongo_db.ocr_ext_factor_choices.update_one({"organization_id": org, "key": FactorIndex.wtt_key(wtt_item)},
                                                             {"$set": {"collection": c.collection, "factor_id": c.id}}, upsert=True)
    await asyncio.to_thread(_save_job, org, job)
    await asyncio.to_thread(AUDIT.record, org, job_id, "edited", _actor(user), row["item_id"], row_id, row.get("extracted_item"),
                            {"emission_factor": [None, c.id]}, "Emission factor chosen")
    return {"ok": True}


class SaveRequest(BaseModel):
    row_ids: list[str] | None = None
    pending_only: bool = False


SAVE_BUDGET_S = 70


def _cleanup_files(org: str, job_id: str, drop_empty: bool = False) -> None:
    """Delete an uploaded file from temporary storage once every line read from it is saved to GHG records or rejected."""
    s = DB.ocr_ext_jobs.find_one({"job_id": job_id, "organization_id": org}, {"_id": 0, "names": 1, "file_keys": 1})
    if not s:
        return
    names, keys = s.get("names", []), list(s.get("file_keys", []))
    still_open = {"index.review.saved": False, "index.review.state": {"$ne": "rejected"}}
    for i, (name, key) in enumerate(zip(names, keys)):
        if not key or (not drop_empty and not ROWS.count(org, job_id, **{"index.file": name})) or ROWS.count(org, job_id, **{"index.file": name}, **still_open):
            continue
        try:
            r2().client.delete_object(Bucket=_bucket(), Key=key)
        except Exception:  # noqa: BLE001
            logger.warning("Could not delete %s from storage", key)
            continue
        DB.ocr_ext_jobs.update_one({"job_id": job_id, "organization_id": org}, {"$set": {f"file_keys.{i}": None}, "$addToSet": {"files_removed": name}})


async def _save_line(org: str, user: dict, job_id: str, row: dict, rec: dict, rv: dict, fkey: str | None, cache: dict) -> list[str]:
    """The line's emission record and its Environment records. A retry never writes the emission twice."""
    env = row.get("env") or env_save.legacy(rec)
    rec = {**rec, "quantity": row.get("quantity"), "unit": row.get("unit")}
    if row.get("record") == wastepair.KPI or ((env or {}).get("kind") == "waste" and not wastepair.WITH_EMISSION):
        ids = await env_save.save(mongo_db, org, user, rec, env, fkey, cache)
        if not ids:
            raise saver.SaveError("Waste needs a weight in kg or MT (enter it in Edit).")
        return ids
    if rec["scope"] == "water" or (env or {}).get("kind") == "water":
        return await env_save.save(mongo_db, org, user, {**rec, "scope": "water"}, env, fkey, cache)
    ids = rv.get("emission_saved")
    if not ids:
        env_save.plan(rec, env)                     # an unanswered water/waste question stops the save before anything is written
        if rec["scope"] == "energy":
            ids = await energy_save.save_energy_record(mongo_db, org, user, rec, fkey, cache)
        else:
            ids = await saver.save_ghg_record(mongo_db, org, user, rec, rv.get("factor"), fkey, cache)
    if not env:
        return ids
    rv["emission_saved"] = ids
    row["review"] = rv
    ROWS.set_review(org, job_id, row)
    return [*ids, *await env_save.save(mongo_db, org, user, rec, env, fkey, cache)]


def _is_written(row: dict) -> bool:
    review = row.get("review") or {}
    return bool(review.get("saved") or review.get("emission_saved"))


async def _save_rows(org: str, user: dict, job_id: str, job: dict, only: set | None, pending_only: bool = False) -> dict:
    summary = await asyncio.to_thread(_summary, org, job_id)
    keys = dict(zip(summary.get("names", []), summary.get("file_keys", [])))
    cache: dict = {}
    saved, failed, skipped = [], [], []
    t0 = time.time()
    for row in job["rows"]:
        rv = row.get("review") or {}
        if rv.get("state") != "approved" or (only and row["row_id"] not in only):
            continue
        if rv.get("saved"):
            skipped.append(row["row_id"])
            continue
        if time.time() - t0 > SAVE_BUDGET_S or (pending_only and rv.get("save_error")):
            continue
        if row.get("companion") == wastepair.GHG and not wastepair.WITH_EMISSION:      # extracted earlier: waste makes no emission now
            row["review"] = {k: v for k, v in rv.items() if k != "save_error"} | {"state": "rejected"}
            ROWS.set_review(org, job_id, row)
            continue
        rec = _raw_rec(row)
        if row.get("record") != wastepair.KPI and (rec["scope"] == "none" or not rec.get("scope")):
            failed.append({"row_id": row["row_id"], "label": rec["description"], "reason": "This is not a GHG or Water activity, so there is no record to create", "needs_factor": False})
            continue
        fkey = keys.get((rec.get("evidence") or {}).get("file"))
        try:
            ids = await _save_line(org, user, job_id, row, rec, rv, fkey, cache)
            row["review"] = {**rv, "saved": {"record_ids": ids, "at": time.time(), "by": _actor(user)}}
            row["review"].pop("save_error", None)
            ROWS.set_review(org, job_id, row)          # at once: a later failure must not make this line save again
            saved.append({"row_id": row["row_id"], "record_ids": ids})
            AUDIT.record(org, job_id, "saved", _actor(user), row["item_id"], row["row_id"], row.get("extracted_item"), {"emission_records": [None, ids]}, "Saved as emission")
        except (saver.SaveError, HTTPException, ValueError) as e:
            reason = getattr(e, "detail", None) or str(e)
            row["review"] = {**rv, "save_error": reason}
            ROWS.set_review(org, job_id, row)
            failed.append({"row_id": row["row_id"], "label": rec["description"], "reason": reason, "needs_factor": getattr(e, "needs_factor", False)})
        except Exception as e:  # noqa: BLE001
            logger.exception("OCR save to GHG failed")
            row["review"] = {**rv, "save_error": f"{type(e).__name__}: {e}"}
            ROWS.set_review(org, job_id, row)
            failed.append({"row_id": row["row_id"], "label": rec["description"], "reason": f"{type(e).__name__}: {e}", "needs_factor": False})
    items = {i["item_id"]: i for i in job.get("items", [])}
    done = {s["row_id"] for s in saved}
    for row in job["rows"]:
        if row["row_id"] in done and row["item_id"] in items:
            MEMORY.mark_saved(org, items[row["item_id"]], job_id)
    await asyncio.to_thread(_refresh_counts, org, job_id)
    waiting = {"index.review.state": "approved", "index.review.saved": False, "index.review.save_error": False}
    remaining = await asyncio.to_thread(ROWS.count, org, job_id, **waiting, **({"row_id": {"$in": list(only)}} if only else {}))
    return {"saved": len(saved), "failed": failed, "already_saved": len(skipped), "records": saved, "remaining": remaining}


@router.post("/jobs/{job_id}/save")
async def save_to_ghg(job_id: str, body: SaveRequest | None = None, user: dict = Depends(get_current_user)):
    org = _org(user)
    only = set(body.row_ids) if body and body.row_ids else None
    await asyncio.to_thread(_ensure_rows, org, job_id)
    conditions = {"row_id": {"$in": list(only)}} if only else {"index.review.state": "approved", "index.review.saved": False}
    job = await asyncio.to_thread(_read_job, org, job_id, await asyncio.to_thread(ROWS.item_ids, org, job_id, **conditions))
    out = await _save_rows(org, user, job_id, job, only, bool(body and body.pending_only))
    await asyncio.to_thread(_cleanup_files, org, job_id)
    return out
