"""Product readings of unmatched line items, used to find factor names and to inform classification.
Haiku reads 10 items per call; answers are cached per set of product facts (description, HSN, unit, details, notes)."""
from __future__ import annotations

import re
import threading
from concurrent.futures import ThreadPoolExecutor

from .. import llm
from . import profile

BATCH = 10
PARALLEL = 4
_CACHE: dict[str, dict] = {}
_LOCK = threading.Lock()


def key_of(item: dict) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", profile.facts_text(item).lower()).strip()


def text_of(item: dict) -> str:
    return item.get("description_en") or item.get("description") or ""


def lookup(item: dict) -> dict | None:
    with _LOCK:
        return _CACHE.get(key_of(item))


def describe_missing(items: list[dict], context: str) -> None:
    todo = list({key_of(x): x for x in items if text_of(x).strip() and lookup(x) is None}.values())
    if len(_CACHE) > 20000:
        with _LOCK:
            _CACHE.clear()

    def ask(chunk: list[dict]) -> None:
        lines = "\n".join(f"{i}: {profile.facts_text(x)}" for i, x in enumerate(chunk))
        content = (f"Company context: {context}\n\nLine items:\n" if context else "Line items:\n") + lines
        try:
            data, _ = llm.call_json("classify_fallback", profile.SYSTEM, content, profile.SCHEMA, max_tokens=12000)
        except llm.AIUnavailable:
            return
        with _LOCK:
            for r in data.get("items", []):
                if 0 <= r["i"] < len(chunk):
                    _CACHE[key_of(chunk[r["i"]])] = profile.checked(r, chunk[r["i"]])
    with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
        list(ex.map(ask, [todo[k:k + BATCH] for k in range(0, len(todo), BATCH)]))
