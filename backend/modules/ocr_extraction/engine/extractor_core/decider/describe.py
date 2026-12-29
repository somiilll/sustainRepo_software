"""Product readings of unmatched line items, used to find factor names and to inform classification.
Haiku reads 10 items per call; answers are cached per set of product facts (description, HSN, unit, details, notes)."""
from __future__ import annotations

import hashlib
import re
import threading
from concurrent.futures import ThreadPoolExecutor

from .. import llm
from ..config import load
from . import profile

BATCH = 10
PARALLEL = 8
STORE = None      # optional keeper of readings across restarts: get_many(org, version, keys), put_many(org, version, readings)
_CACHE: dict[str, dict] = {}
_LOCK = threading.Lock()


def key_of(item: dict) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", profile.facts_text(item).lower()).strip()


def text_of(item: dict) -> str:
    return item.get("description_en") or item.get("description") or ""


def lookup(item: dict) -> dict | None:
    with _LOCK:
        return _CACHE.get(key_of(item))


def describe_missing(items: list[dict], context: str, org: str = "default") -> None:
    if len(_CACHE) > 200000:
        with _LOCK:
            _CACHE.clear()
    wanted = {key_of(x): x for x in items if text_of(x).strip() and lookup(x) is None}
    # a changed prompt, model or company profile gives a new version, so an old reading is never reused for it
    version = hashlib.sha1(f"{profile.SYSTEM}|{load().policy['models']['classify_fallback']}|{context}".encode()).hexdigest()[:16]
    if STORE and wanted:
        for key, reading in STORE.get_many(org, version, list(wanted)).items():
            with _LOCK:
                _CACHE[key] = reading
            wanted.pop(key, None)
    todo = list(wanted.values())

    def ask(chunk: list[dict]) -> None:
        lines = "\n".join(f"{i}: {profile.facts_text(x)}" for i, x in enumerate(chunk))
        content = (f"Company context: {context}\n\nLine items:\n" if context else "Line items:\n") + lines
        try:
            data, _ = llm.call_json("classify_fallback", profile.SYSTEM, content, profile.SCHEMA, max_tokens=12000)
        except llm.AIUnavailable:
            return
        read = {key_of(chunk[r["i"]]): profile.checked(r, chunk[r["i"]]) for r in data.get("items", []) if 0 <= r["i"] < len(chunk)}
        with _LOCK:
            _CACHE.update(read)
        if STORE and read:
            STORE.put_many(org, version, read)
    with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
        list(ex.map(ask, [todo[k:k + BATCH] for k in range(0, len(todo), BATCH)]))
