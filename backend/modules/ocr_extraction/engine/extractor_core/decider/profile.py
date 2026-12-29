"""The structured product profile of a line: what the model is told, what it must answer, and the checks on its answer.

Every attribute carries where it came from, so that an assumption is never passed on as a stated fact.
"""
from __future__ import annotations

import re
from collections import Counter

from .. import hsn, llm
from ..config import load
from .factors import words

MATERIALS = ["paper_cardboard", "plastic", "rubber", "steel_iron", "aluminium", "copper", "other_metal", "glass", "ceramic_mineral", "wood",
             "textile", "chemical_compound", "oil_lubricant", "fuel", "electronic_assembly", "mixed", "not_applicable", "unknown"]
FUNCTIONS = ["packaging", "raw_material", "component_or_spare", "consumable", "tool_or_equipment", "chemical", "office_or_admin",
             "safety_or_medical", "construction_material", "service", "fuel_or_energy", "other"]
ATTRIBUTES = ("product", "family", "material", "material_detail", "form", "process", "dimensions", "function", "application", "qualifier",
              "component_type", "parent_equipment", "component_function")
COMPONENT = ("component_type", "parent_equipment", "component_function")
COMPONENT_TYPES = ["component", "replacement_part", "accessory", "not_a_part", "unknown"]
EXTRAS = ("is_component", "component_confidence")
SOURCES = ["explicit", "description", "hsn", "company_context", "unknown"]
FACT_FIELDS = (("used_in", "used in"), ("waste_type", "waste type"), ("disposal_method", "disposal"), ("vehicle_size", "vehicle size"))

SYSTEM = (
    "You help a carbon-accounting tool understand purchase lines. Each numbered line lists its facts: description, and when "
    "known the HSN/SAC code with its chapter, unit, product details and notes. Ignore text about orders, payment or delivery. "
    "For each line write plain (what the item is, what it is made of and what it is used for), up to 6 synonyms a catalogue of "
    "industries or materials might use, and a product profile. product: the short generic name a buyer would use, singular, "
    "without brand, model, size, grade or quantity. family: the wider product group, such as industrial fastener. material: what "
    "it is mainly made of. material_detail: the exact grade or composition, such as stainless steel 304. form: physical form. "
    "process: how it is normally manufactured. dimensions: sizes written in the line, copied as written. function: the closest "
    "listed use. application: what it is normally used for. qualifier: a stated property that changes how it is made or treated, "
    "such as recycled, virgin, waste, scrap or refurbished.\n"
    "Say whether the item is a part of something larger. is_component: yes, no or unknown. component_type: component, replacement_part, "
    "accessory, not_a_part or unknown. component_function: what the part does in the equipment. component_confidence: certain, likely "
    "or uncertain. parent_equipment: the equipment the part belongs to, only when the line names it or the part itself can belong to "
    "only one kind of equipment (soldering iron element: soldering iron). A general part such as a bearing, screw or seal with no "
    "equipment named has an empty parent_equipment and source unknown. Never guess it.\n"
    "In sources say where each attribute came from: explicit (written in the line), description (your inference from the wording), "
    "hsn (inferred from the code), company_context (inferred from what the company does), unknown (not knowable; leave the value "
    "empty, or unknown for material). Never present an inference as explicit. The HSN code may be wrong: when it disagrees with "
    "the description, trust the description. If you do not recognise a brand, code or abbreviation, set unknown to true and "
    "describe only what the visible words support. Never invent facts.")

_TEXT, _SOURCE = {"type": "string"}, {"type": "string", "enum": SOURCES}
_VALUES = {**{k: _TEXT for k in ATTRIBUTES}, "material": {"type": "string", "enum": MATERIALS}, "function": {"type": "string", "enum": FUNCTIONS},
           "component_type": {"type": "string", "enum": COMPONENT_TYPES}, "is_component": {"type": "string", "enum": ["yes", "no", "unknown"]},
           "component_confidence": {"type": "string", "enum": ["certain", "likely", "uncertain"]}}
SCHEMA = llm.obj({"items": {"type": "array", "items": llm.obj({
    "i": {"type": "integer"}, "plain": _TEXT, "synonyms": {"type": "array", "items": _TEXT}, "unknown": {"type": "boolean"},
    **_VALUES, "product_certainty": {"type": "string", "enum": ["high", "medium", "low"]},
    "sources": llm.obj({k: _SOURCE for k in ATTRIBUTES})})}})


def product_notes(notes) -> str:
    """Notes without order types, payment and delivery text (parsing.json -> non_product_notes)."""
    rules = load().parsing["non_product_notes"]
    parts = re.split(r"[;|\n]+|\.\s", str(notes or ""))
    parts = (re.sub(rules["phrases"], " ", p, flags=re.I).strip(" ,-:") for p in parts)
    return "; ".join(p for p in parts if p and not re.search(rules["segments"], p, flags=re.I))[:200]


def facts(item: dict) -> list[tuple[str, str]]:
    """The product facts of a line, as (label, value) with empty ones left out."""
    text = item.get("description_en") or item.get("description") or ""
    printed = item.get("description") if item.get("description") != text else None
    chapter = hsn.chapter(item.get("hsn"))
    code = f"{item['hsn']} ({chapter['title']})" if chapter else item.get("hsn")
    pairs = [("description", text[:300]), ("as printed", printed), ("HSN/SAC", code), ("unit", item.get("unit")),
             ("product details", item.get("product_details")), ("notes", product_notes(item.get("notes")))]
    pairs += [(label, item.get(field)) for field, label in FACT_FIELDS]
    return [(label, str(value)) for label, value in pairs if value]


def facts_text(item: dict) -> str:
    return " | ".join(f"{label}: {value}" for label, value in facts(item))


def _numbers(text: str) -> Counter:
    return Counter(float(n) for n in re.findall(r"\d+(?:\.\d+)?", text))


def _supported(value: str, stated: str) -> bool:
    """Every number of the value is written in the line, and at least one of its words or numbers is."""
    numbers = _numbers(value)
    if numbers - _numbers(stated):
        return False
    return bool(numbers) or bool(words(value) & words(stated))


def checked(answer: dict, item: dict) -> dict:
    """The model's answer with unsupported 'explicit' claims downgraded and guessed dimensions removed."""
    stated = " ".join(value for _, value in facts(item))
    claimed = answer.get("sources") or {}
    out = {"plain": answer.get("plain") or "", "synonyms": answer.get("synonyms") or [], "unknown": bool(answer.get("unknown")),
           "product_certainty": answer.get("product_certainty") or "low"}
    sources = {}
    for key in ATTRIBUTES:
        value, source = str(answer.get(key) or "").strip(), claimed.get(key) or "unknown"
        if not value or value.lower() in ("unknown", "not_a_part", "none", "not known") or (key == "dimensions" and not _supported(value, stated)):
            if key == "material":
                out[key] = "unknown"
            continue
        if key not in ("material", "function") and source == "explicit" and not _supported(value, stated):
            source = "description"
        if source == "hsn" and not item.get("hsn"):
            source = "description"
        out[key], sources[key] = value, "description" if source == "unknown" else source
    material = sources.get("material")
    out["sources"] = sources
    _check_component(out, answer)
    out["material_certainty"] = "unknown" if not material else "explicit" if material == "explicit" else "inferred"
    return out


def _check_component(out: dict, answer: dict) -> None:
    """Component facts are kept only for parts, and parent equipment only when the line itself supports it."""
    out["is_component"] = answer.get("is_component") or "unknown"
    if out["is_component"] == "yes":
        out["component_confidence"] = answer.get("component_confidence") or "uncertain"
    unsupported = [k for k in COMPONENT if out["is_component"] != "yes"]
    if out["sources"].get("parent_equipment") not in ("explicit", "description"):
        unsupported.append("parent_equipment")
    for key in unsupported:
        out.pop(key, None)
        out["sources"].pop(key, None)


def _own_text(item: dict) -> str:
    return " ".join(value for label, value in facts(item) if label in ("description", "as printed", "product details"))


def for_line(reading: dict, item: dict, read_item: dict) -> dict:
    """One reading serves a whole group of lines: a line does not get sizes or grades that its own text does not show."""
    own, read = _numbers(_own_text(item)), _numbers(_own_text(read_item))
    wrong = {k for k in ATTRIBUTES if any(own[n] != read[n] for n in _numbers(str(reading.get(k) or "")))}
    if not wrong:
        return reading
    out = {k: v for k, v in reading.items() if k not in wrong}
    out["sources"] = {k: v for k, v in (reading.get("sources") or {}).items() if k not in wrong}
    return out
