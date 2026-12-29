"""Meaning-based search over factors: OpenAI embeddings of each name and its NAICS product descriptions (ocr_factor_vectors).

A missing key or a failed call returns no result, and the other search methods still build the list.
Every paid call is reported in `spent`, so that it reaches the organisation's usage record.
"""
from __future__ import annotations

import hashlib
import logging
import os
import threading
import time

import numpy as np
from bson import Binary
from pymongo import UpdateOne

from extractor_core import naics
from extractor_core.config import load
from extractor_core.decider import retrieval

from . import store

logger = logging.getLogger(__name__)
BATCH_NAMES = 500
BATCH_CHARS = 300_000       # keeps one embedding request under its token limit
_vectors: dict[str, np.ndarray] = {}
_queries: dict[str, np.ndarray] = {}
_lock = threading.Lock()
_blocked_until = 0.0


def _config() -> dict:
    return load().policy["semantic_search"]


def _embed(texts: list[str], spent: list[dict]) -> np.ndarray:
    import openai

    cfg = _config()
    client = openai.OpenAI(api_key=os.environ["OPENAI_API_KEY"], timeout=cfg["timeout_s"], max_retries=1)
    t0 = time.time()
    response = client.embeddings.create(model=cfg["model"], input=texts, dimensions=cfg["dimensions"])
    spent.append({"provider": "openai_embeddings", "model": cfg["model"], "calls": 1,
                  "input_tokens": response.usage.prompt_tokens, "seconds": time.time() - t0})
    return np.array([d.embedding for d in response.data], dtype=np.float32)


def _query_vector(query: str, spent: list[dict]) -> np.ndarray:
    if query not in _queries:
        if len(_queries) >= 4096:
            _queries.clear()
        _queries[query] = _embed([query], spent)[0]
    return _queries[query]


def _batches(names: list[str], texts: dict[str, str]):
    batch, size = [], 0
    for name in names:
        if batch and (len(batch) == BATCH_NAMES or size + len(texts[name]) > BATCH_CHARS):
            yield batch
            batch, size = [], 0
        batch.append(name)
        size += len(texts[name])
    if batch:
        yield batch


def _load(names: list[str], model: str, spent: list[dict]) -> None:
    """Fill the memory cache for `names` from the database, embedding the ones never seen or whose text changed."""
    coll = store.DB.ocr_factor_vectors
    texts = {n: naics.search_text(n) for n in names}
    hashes = {n: hashlib.sha1(t.encode("utf-8")).hexdigest() for n, t in texts.items()}
    for d in coll.find({"model": model, "name": {"$in": names}}, {"_id": 0, "name": 1, "vector": 1, "text_hash": 1}):
        if d.get("text_hash") == hashes[d["name"]]:
            _vectors[d["name"]] = np.frombuffer(d["vector"], dtype=np.float32)
    new = [n for n in names if n not in _vectors]
    if not new:
        return
    coll.create_index([("model", 1), ("name", 1)], unique=True)
    for part in _batches(new, texts):
        vectors = _embed([texts[n] for n in part], spent)
        _vectors.update(zip(part, vectors))
        coll.bulk_write([UpdateOne({"model": model, "name": n}, {"$set": {"vector": Binary(v.tobytes()), "text_hash": hashes[n]}}, upsert=True)
                         for n, v in zip(part, vectors)], ordered=False)


def search(query: str, names: list[str], spent: list[dict]) -> list[str]:
    """`names` ordered by closeness in meaning to `query`."""
    global _blocked_until
    if not os.environ.get("OPENAI_API_KEY") or time.time() < _blocked_until:
        return []
    cfg = _config()
    model = f"{cfg['model']}:{cfg['dimensions']}"
    try:
        with _lock:
            if missing := [n for n in names if n not in _vectors]:
                _load(missing, model, spent)
        scores = np.stack([_vectors[n] for n in names]) @ _query_vector(query, spent)
    except Exception as e:  # noqa: BLE001 - external service: the other search methods carry on
        logger.warning("Semantic factor search unavailable: %s", str(e)[:200])
        _blocked_until = time.time() + cfg["retry_after_s"]
        return []
    return [names[i] for i in np.argsort(-scores)]


retrieval.set_semantic_source(search)
