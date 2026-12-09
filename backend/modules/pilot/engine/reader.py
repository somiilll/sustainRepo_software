"""Layer 2: the structure reader (LlamaParse). Decides table structure and reading order.

Only the pages that need it are sent. Output is normalised to our own shape so another
reader can be swapped in without touching the rest of the engine:

  {page_number: {"width", "height", "items": [
      {"type": "text" | "heading" | "list" | "table" | ..., "md": str, "bbox": [{x, y, w, h}],
       "rows": [[str]], "cells": [[ [{x, y, w, h}] | None ]]}   # rows / cells only for tables
  ]}}

Boxes are in the reader's page units; callers scale them with width / height.
"""
from __future__ import annotations

import json
import logging
import tempfile
import time
from pathlib import Path

import httpx

from ..core.config import settings
from .textlayer import subset_pdf

log = logging.getLogger("pilot.reader")


class ReaderUnavailable(Exception):
    pass


def enabled() -> bool:
    return bool(settings.llama_cloud_api_key)


def normalise(sidecar_rows: list[dict], result_pages: list[dict]) -> dict[int, dict]:
    """Merge the grounded sidecar (has cell boxes) with the plain result (fallback when a row is missing)."""
    grounded = {r["page_number"]: r for r in sidecar_rows if r.get("success", True)}
    out: dict[int, dict] = {}
    for pg in result_pages:
        n = pg["page_number"]
        src = grounded.get(n) or pg
        items = []
        for it in src.get("items") or []:
            item = {"type": it.get("type") or "text", "md": it.get("md") or "", "bbox": it.get("bbox") or []}
            if item["type"] == "table":
                rows = it.get("rows") or []
                g_rows = ((it.get("grounding") or {}).get("rows")) or []
                item["rows"] = [[c if isinstance(c, str) else "" for c in row] for row in rows]
                item["cells"] = [
                    [((g_rows[r][c] or {}).get("bbox") or None) if r < len(g_rows) and c < len(g_rows[r]) else None
                     for c in range(len(row))]
                    for r, row in enumerate(rows)
                ]
            items.append(item)
        out[n] = {"width": src.get("page_width"), "height": src.get("page_height"), "items": items}
    return out


def read_structure(pdf_path: Path, page_numbers: list[int]) -> dict[int, dict]:
    """Send the given 1-based pages to LlamaParse. Returns {original page number: normalised page}."""
    if not enabled():
        raise ReaderUnavailable("Document reader is not configured (set LLAMA_CLOUD_API_KEY in backend/.env)")
    if not page_numbers:
        return {}
    base = "https://api.cloud.llamaindex.ai"
    headers = {"Authorization": f"Bearer {settings.llama_cloud_api_key}"}
    with tempfile.TemporaryDirectory() as tmp:
        subset = Path(tmp) / "pages.pdf"
        subset_pdf(pdf_path, page_numbers, subset)
        try:
            with httpx.Client(base_url=base, headers=headers, timeout=120) as client:
                with subset.open("rb") as fh:
                    up = client.post("/api/v1/beta/files", data={"purpose": "parse"}, files={"file": (subset.name, fh, "application/pdf")})
                up.raise_for_status()
                job = client.post("/api/v2/parse", json={"file_id": up.json()["id"], "tier": settings.reader_tier, "version": "latest",
                                                         "output_options": {"granular_bboxes": ["word", "line", "cell"]}})
                job.raise_for_status()
                job_id = job.json()["id"]
                deadline = time.monotonic() + 600
                while True:
                    res = client.get(f"/api/v2/parse/{job_id}", params={"expand": "items"})
                    res.raise_for_status()
                    data = res.json()
                    if (data.get("job") or {}).get("status") in ("COMPLETED", "FAILED", "CANCELLED"):
                        break
                    if time.monotonic() > deadline:
                        raise ReaderUnavailable("Document reader took too long")
                    time.sleep(2)
        except ReaderUnavailable:
            raise
        except Exception as exc:  # any transport or API error means "no structure for these pages"
            raise ReaderUnavailable(f"Document reader failed: {type(exc).__name__}") from exc
    if (data.get("job") or {}).get("status") != "COMPLETED":
        raise ReaderUnavailable(f"Document reader job ended as {(data.get('job') or {}).get('status')}")
    sidecar_rows: list[dict] = []
    url = ((data.get("result_content_metadata") or {}).get("grounded_items") or {}).get("presigned_url")
    if url:
        try:
            resp = httpx.get(url, timeout=120)
            resp.raise_for_status()
            sidecar_rows = [json.loads(line) for line in resp.text.splitlines() if line.strip()]
        except (httpx.HTTPError, json.JSONDecodeError):
            log.warning("grounded sidecar could not be read; continuing without cell positions")
    by_subset = normalise(sidecar_rows, (data.get("items") or {}).get("pages") or [])
    return {page_numbers[k - 1]: v for k, v in by_subset.items() if 1 <= k <= len(page_numbers)}
