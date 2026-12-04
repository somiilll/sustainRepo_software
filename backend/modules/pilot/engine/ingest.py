"""Reading a document once, on upload: text layer -> structure reader -> passages.

Files live on disk under data/<org>/<doc_id>/; passages and status live in MongoDB.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from pathlib import Path

from ..core import blobs, credits, db
from ..core.config import settings
from . import passages as passages_mod
from . import reader, textlayer

log = logging.getLogger("pilot.ingest")


def doc_dir(org_id: str, doc_id: str) -> Path:
    return settings.data_dir / org_id / doc_id


def pdf_path(org_id: str, doc_id: str) -> Path:
    path = doc_dir(org_id, doc_id) / "source.pdf"
    blobs.pull(path)
    return path


def page_words(org_id: str, doc_id: str, page: int) -> list[dict]:
    f = doc_dir(org_id, doc_id) / "pages.json"
    if not blobs.pull(f):
        return []
    pages = json.loads(f.read_text(encoding="utf-8"))
    return pages[page - 1]["words"] if 1 <= page <= len(pages) else []


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _read_structure_cached(path: Path, wanted: list[int], earlier_wanted: list[int] | None = None) -> tuple[dict[int, dict], int]:
    """Reader output is kept on disk page by page (by file content and tier), so a page is never paid for twice,
    and asking for a few more pages later pays for those pages only.

    `earlier_wanted` is the page list an older version of the rules would have asked for: its single-file cache is
    split into pages once, so documents read before this change keep what they already paid for.
    Returns (structures, pages actually sent to the reader this time).
    """
    data = path.read_bytes()
    root = settings.data_dir / "_reader_cache"
    folder = root / "pages" / f"{sha256(data)}-{settings.reader_tier}"

    def stored(n: int) -> dict | None:
        f = folder / f"{n}.json"
        return json.loads(f.read_text(encoding="utf-8")) if blobs.pull(f) else None

    def keep(n: int, structure: dict) -> None:
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{n}.json").write_text(json.dumps(structure), encoding="utf-8")
        blobs.push(folder / f"{n}.json")

    got = {n: s for n in wanted if (s := stored(n)) is not None}
    missing = [n for n in wanted if n not in got]
    if missing and earlier_wanted:
        legacy = root / f"{sha256(data + f'|{settings.reader_tier}|{earlier_wanted}'.encode())}.json"
        if legacy.exists():
            for k, v in json.loads(legacy.read_text(encoding="utf-8")).items():
                keep(int(k), v)
                if int(k) in missing:
                    got[int(k)] = v
            missing = [n for n in wanted if n not in got]
    billed = 0
    if missing:
        for n, v in reader.read_structure(path, missing).items():
            keep(n, v)
            got[n] = v
        billed = len(missing)
    return {n: got[n] for n in wanted if n in got}, billed


def _read(org_id: str, doc_id: str) -> dict:
    """Blocking part of ingest: runs in a worker thread."""
    path = pdf_path(org_id, doc_id)
    pages = textlayer.read_pages(path)
    (doc_dir(org_id, doc_id) / "pages.json").write_text(json.dumps(pages), encoding="utf-8")
    blobs.push(doc_dir(org_id, doc_id) / "pages.json")
    if settings.reader_mode == "all":
        wanted = [p["page"] for p in pages]
    else:
        wanted = [p["page"] for p in pages if textlayer.needs_reader(p)]
    structures, note, billed = {}, "", 0
    if wanted:
        try:
            earlier = [p["page"] for p in pages] if settings.reader_mode == "all" else [p["page"] for p in pages if p["image_only"] or p["tables"] > 0]
            structures, billed = _read_structure_cached(path, wanted, earlier)
        except reader.ReaderUnavailable as exc:
            note = f"{exc}. Table and scanned pages were read from the PDF's own text only."
            log.warning("reader unavailable for %s: %s", doc_id, exc)
    made = passages_mod.build(pages, structures)
    return {
        "pages": len(pages),
        "reader_pages": len(structures),
        "reader_pages_wanted": len(wanted),
        "reader_pages_billed": billed,
        "image_only_pages": [p["page"] for p in pages if p["image_only"]],
        "passages": made,
        "note": note,
    }


async def ingest(org_id: str, doc_id: str, user: str) -> None:
    """Read the document and store its passages. Status moves processing -> ready | failed."""
    try:
        result = await asyncio.to_thread(_read, org_id, doc_id)
    except Exception as exc:  # any failure must leave a visible status, never a document stuck on "processing"
        log.exception("ingest failed for %s", doc_id)
        await db.update_doc("documents", org_id, doc_id, {"status": "failed", "error": f"{type(exc).__name__}: {exc}"[:300]}, user)
        return
    made = result.pop("passages")
    doc = await db.get_doc("documents", org_id, doc_id) or {}
    event = await credits.record_reader(org_id, user, result["reader_pages_billed"], doc.get("title", ""), doc_id)
    result["credits"] = round((doc.get("credits") or 0) + (event["credits"] if event else 0), 2)   # pages read later add to what the first read cost
    await db.col("passages").delete_many({"org_id": org_id, "doc_id": doc_id})
    if made:
        await db.col("passages").insert_many(
            [{**p, "feature": doc.get("feature") or "repo_pilot", "org_id": org_id, "doc_id": doc_id, "id": f"d:{doc_id}:{p['n']}"} for p in made])
    flagged = sum(1 for p in made if p.get("unverified_numbers"))
    row = await db.update_doc("documents", org_id, doc_id, {
        "status": "ready", **result, "passage_count": len(made),
        "table_count": sum(1 for p in made if p["kind"] == "table"),
        "passages_with_unverified_numbers": flagged,
    }, user)

