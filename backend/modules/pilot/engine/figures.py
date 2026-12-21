"""Figures written by code. SustainRepo facts show each figure inside a token such as [[P2.3=727.67]]; the model writes the token, and code puts the printed figure in its place."""
from __future__ import annotations

import re

NUM = re.compile(r"(?<![A-Za-z\d.,\[=])\d[\d,]*(?:\.\d+)?(?:e-?\d+)?(?![A-Za-z\d\]])")
TOKEN = re.compile(r"\[\[(P\d+\.\d+)(?:=[^\]]*)?\]\]")
_MONTH = "January|February|March|April|May|June|July|August|September|October|November|December"
PROTECT = re.compile(rf"(?:FY|CY)\s?\d{{4}}(?:-\d{{2,4}})?|\d{{4}}-\d{{2}}(?:-\d{{2}})?|\bQ[1-4]\b|\b(?:{_MONTH}) \d{{4}}\b|\b(?:version|level|v)\s?\d+(?: of \d+)?|\[\d+\]", re.I)
YEAR = re.compile(r"^(?:19|20)\d{2}$")


def _free(text: str):
    """Numbers in the text that are not part of a period name, a version, a citation mark or a token."""
    protected = [m.span() for m in PROTECT.finditer(text)] + [m.span() for m in TOKEN.finditer(text)]
    return [m for m in NUM.finditer(text) if not any(a <= m.start() < b for a, b in protected)]


def tag(text: str, n: int) -> tuple[str, dict[str, str]]:
    values, out, last = {}, [], 0
    for k, m in enumerate(_free(text), start=1):
        values[f"P{n}.{k}"] = m.group(0)
        out += [text[last:m.start()], f"[[P{n}.{k}={m.group(0)}]]"]
        last = m.end()
    return "".join(out) + text[last:], values


def tag_passages(shown: list[dict]) -> tuple[list[dict], dict[str, str]]:
    """Copies of the passages for the model, with SustainRepo facts carrying figure tokens, and the printed figure behind each token."""
    values, out = {}, []
    for i, p in enumerate(shown, start=1):
        if p["kind"] == "record":
            text, v = tag(p["text"], i)
            out.append({**p, "text": text})
            values.update(v)
        else:
            out.append(p)
    return out, values


def _walk(node, fn):
    if isinstance(node, str):
        return fn(node)
    if isinstance(node, list):
        return [_walk(x, fn) for x in node]
    if isinstance(node, dict):
        return {k: _walk(v, fn) for k, v in node.items()}
    return node


def render(raw: dict, values: dict[str, str]) -> tuple[dict, list[str], list[str]]:
    """The answer with every token replaced by its printed figure; the figures the model typed itself; and tokens that do not exist."""
    typed, bad = [], []

    def fix(s: str) -> str:
        typed.extend(m.group(0) for m in _free(s) if not YEAR.match(m.group(0)) and len(m.group(0).replace(",", "")) > 1 + 0 or "." in m.group(0))
        for m in TOKEN.finditer(s):
            if m.group(1) not in values:
                bad.append(m.group(1))
        return TOKEN.sub(lambda m: values.get(m.group(1), m.group(0)), s)

    return _walk(raw, fix), sorted(set(typed)), sorted(set(bad))
