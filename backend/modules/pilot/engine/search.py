"""Keyword search (BM25) over passages, with a small ESG synonym list.

No external service and no embeddings: the same question always finds the same passages.
"""
from __future__ import annotations

import math
import re
from collections import Counter

TOKEN = re.compile(r"[a-z0-9]+")
STOP = {"the", "a", "an", "of", "in", "on", "for", "to", "and", "or", "is", "are", "was", "were", "what", "which",
        "how", "much", "many", "did", "does", "do", "our", "their", "its", "by", "with", "at", "as", "be", "this",
        "that", "from", "me", "show", "tell", "give", "please", "it", "s"}

# Each group is treated as the same idea. Kept short on purpose; extend from real questions.
SYNONYMS = [
    {"ghg", "greenhouse", "emission", "emissions", "co2", "co2e", "carbon"},
    {"energy", "electricity", "power", "fuel"},
    {"renewable", "solar", "wind", "non-fossil"},
    {"water", "withdrawal", "discharge", "effluent"},
    {"waste", "hazardous", "recycled", "disposal"},
    {"employee", "employees", "worker", "workers", "workforce", "staff"},
    {"women", "woman", "female", "gender"},
    {"safety", "injury", "injuries", "ltifr", "fatality", "fatalities", "accident"},
    {"training", "trained", "skill", "upgradation"},
    {"complaint", "complaints", "grievance", "grievances"},
    {"csr", "community", "social"},
    {"turnover", "revenue", "sales"},
    {"assurance", "assured", "verification", "verified", "audit", "auditor"},
    {"intensity", "per"},
]
_GROUP = {w: i for i, g in enumerate(SYNONYMS) for w in g}


def stem(tok: str) -> str:
    return tok[:-1] if len(tok) > 3 and tok.endswith("s") and not tok.endswith("ss") else tok


def tokens(text: str) -> list[str]:
    return [stem(t) for t in TOKEN.findall(text.lower()) if t not in STOP]


def expand(query_tokens: list[str]) -> dict[str, float]:
    """Query terms with weights: the user's own words count fully, synonyms count for less."""
    weights: dict[str, float] = {t: 1.0 for t in query_tokens}
    for t in query_tokens:
        for g in SYNONYMS:
            if t in {stem(w) for w in g}:
                for w in g:
                    weights.setdefault(stem(w), 0.4)
    return weights


class Index:
    def __init__(self, passages: list[dict], k1: float = 1.4, b: float = 0.7):
        self.passages = passages
        self.k1, self.b = k1, b
        self.tfs = [Counter(tokens(p["text"])) for p in passages]
        self.lens = [sum(tf.values()) for tf in self.tfs]
        self.avg = (sum(self.lens) / len(self.lens)) if self.lens else 0.0
        df: Counter = Counter()
        for tf in self.tfs:
            df.update(tf.keys())
        n = len(passages)
        self.idf = {t: math.log(1 + (n - d + 0.5) / (d + 0.5)) for t, d in df.items()}

    def search(self, query: str, k: int = 8) -> list[tuple[dict, float]]:
        weights = expand(tokens(query))
        scored = []
        for i, tf in enumerate(self.tfs):
            score = 0.0
            for t, w in weights.items():
                f = tf.get(t)
                if f:
                    norm = f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.lens[i] / (self.avg or 1)))
                    score += w * self.idf.get(t, 0.0) * norm
            if score > 0:
                scored.append((self.passages[i], score))
        scored.sort(key=lambda x: (-x[1], x[0].get("doc_id", ""), x[0].get("n", 0)))
        return scored[:k]
