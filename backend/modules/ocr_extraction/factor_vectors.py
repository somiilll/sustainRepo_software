"""Meaning-based search over factor names: OpenAI embeddings of each name, kept in the database (ocr_factor_vectors).

A missing key or a failed call returns no result, and the other search methods still build the list.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from functools import lru_cache

import numpy as np
from bson import Binary
from pymongo import UpdateOne

from extractor_core.config import load
from extractor_core.decider import retrieval

from . import store

logger = logging.getLogger(__name__)
CHUNK = 500
_vectors: dict[str, np.ndarray] = {}
_lock = threading.Lock()
_blocked_until = 0.0


def _config() -> dict:
    return load().policy["semantic_search"]


def _embed(texts: list[str]) -> np.ndarray:
    import openai

    cfg = _config()
    client = openai.OpenAI(api_key=os.environ["OPENAI_API_KEY"], timeout=cfg["timeout_s"], max_retries=1)
    data = client.embeddings.create(model=cfg["model"], input=texts, dimensions=cfg["dimensions"]).data
    return np.array([d.embedding for d in data], dtype=np.float32)


@lru_cache(maxsize=4096)
def _query_vector(query: str) -> np.ndarray:
    return _embed([query])[0]


def _load(names: list[str], model: str) -> None:
    """Fill the memory cache for `names` from the database, embedding the ones never seen."""
    coll = store.DB.ocr_factor_vectors
    for d in coll.find({"model": model, "name": {"$in": names}}, {"_id": 0, "name": 1, "vector": 1}):
        _vectors[d["name"]] = np.frombuffer(d["vector"], dtype=np.float32)
    new = [n for n in names if n not in _vectors]
    if not new:
        return
    coll.create_index([("model", 1), ("name", 1)], unique=True)
    for i in range(0, len(new), CHUNK):
        part = new[i:i + CHUNK]
        vectors = _embed(part)
        _vectors.update(zip(part, vectors))
        coll.bulk_write([UpdateOne({"model": model, "name": n}, {"$set": {"vector": Binary(v.tobytes())}}, upsert=True)
                         for n, v in zip(part, vectors)], ordered=False)


def search(query: str, names: list[str]) -> list[str]:
    """`names` ordered by closeness in meaning to `query`."""
    global _blocked_until
    if not os.environ.get("OPENAI_API_KEY") or time.time() < _blocked_until:
        return []
    cfg = _config()
    model = f"{cfg['model']}:{cfg['dimensions']}"
    try:
        with _lock:
            if missing := [n for n in names if n not in _vectors]:
                _load(missing, model)
        scores = np.stack([_vectors[n] for n in names]) @ _query_vector(query)
    except Exception as e:  # noqa: BLE001 - external service: the other search methods carry on
        logger.warning("Semantic factor search unavailable: %s", str(e)[:200])
        _blocked_until = time.time() + cfg["retry_after_s"]
        return []
    return [names[i] for i in np.argsort(-scores)]


retrieval.set_semantic_source(search)
