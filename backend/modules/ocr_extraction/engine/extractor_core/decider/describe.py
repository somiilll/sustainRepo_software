"""Internal plain-words reading of unmatched line items, used only to rank factor names and to inform classification.
Never stored on a row or shown to users. Haiku describes 10 items per call; answers are cached per normalised description."""
from __future__ import annotations

import re
import threading
from concurrent.futures import ThreadPoolExecutor

from .. import llm

BATCH = 10
PARALLEL = 4
SYSTEM = ("You help a carbon-accounting tool understand purchase descriptions. For each numbered line item write what it is in plain words "
          "(what the product, material, equipment or service is, what it is made of and what it is used for), plus up to 6 synonyms or "
          "alternative names a catalogue of industries or materials might use. Use the company context to interpret abbreviations. "
          "If you do not recognise a brand, code or abbreviation, say so: set unknown to true and describe only what the visible words support. "
          "Never invent facts. Also give a product profile. product: the short generic name a buyer would use, singular, without brand, "
          "model, size, grade or quantity. material: what it is mainly made of, 'unknown' when the words and context do not show it. "
          "form: its physical form, such as box, wire, sheet, liquid or fitting. function: the closest of the listed uses. "
          "application: what it is normally used for. qualifier: a property stated in the line that changes how it is made or treated, "
          "such as recycled, virgin, waste or scrap, or refurbished; empty when the line states none.")
MATERIALS = ["paper_cardboard", "plastic", "rubber", "steel_iron", "aluminium", "copper", "other_metal", "glass", "ceramic_mineral", "wood",
             "textile", "chemical_compound", "oil_lubricant", "fuel", "electronic_assembly", "mixed", "not_applicable", "unknown"]
FUNCTIONS = ["packaging", "raw_material", "component_or_spare", "consumable", "tool_or_equipment", "chemical", "office_or_admin",
             "safety_or_medical", "construction_material", "service", "fuel_or_energy", "other"]
PROFILE = ("product", "material", "form", "function", "application", "qualifier")
SCHEMA = llm.obj({"items": {"type": "array", "items": llm.obj({"i": {"type": "integer"}, "plain": {"type": "string"},
                                                              "synonyms": {"type": "array", "items": {"type": "string"}}, "unknown": {"type": "boolean"},
                                                              "product": {"type": "string"}, "material": {"type": "string", "enum": MATERIALS},
                                                              "form": {"type": "string"}, "function": {"type": "string", "enum": FUNCTIONS},
                                                              "application": {"type": "string"}, "qualifier": {"type": "string"}})}})
_CACHE: dict[str, dict] = {}
_LOCK = threading.Lock()


def norm(text: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", str(text or "").lower()).strip()


def text_of(item: dict) -> str:
    return item.get("description_en") or item.get("description") or ""


def lookup(text: str) -> dict | None:
    with _LOCK:
        return _CACHE.get(norm(text))


def describe_missing(texts: list[str], context: str) -> None:
    todo = list(dict.fromkeys(t for t in texts if norm(t) and lookup(t) is None))
    if len(_CACHE) > 20000:
        with _LOCK:
            _CACHE.clear()

    def ask(chunk: list[str]) -> None:
        content = (f"Company context: {context}\n\nLine items:\n" if context else "Line items:\n") + "\n".join(f"{i}: {t[:300]}" for i, t in enumerate(chunk))
        try:
            data, _ = llm.call_json("classify_fallback", SYSTEM, content, SCHEMA, max_tokens=4500)
        except llm.AIUnavailable:
            return
        with _LOCK:
            for r in data.get("items", []):
                if 0 <= r["i"] < len(chunk):
                    _CACHE[norm(chunk[r["i"]])] = {"plain": r["plain"], "synonyms": r.get("synonyms") or [], "unknown": bool(r.get("unknown")),
                                                **{k: r[k] for k in PROFILE if r.get(k)}}
    with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
        list(ex.map(ask, [todo[k:k + BATCH] for k in range(0, len(todo), BATCH)]))
