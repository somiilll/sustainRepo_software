"""A count of packs (36 Number of '19 Kg' cylinders) -> the physical quantity (684 kg), when the activity needs mass, volume or energy."""
from __future__ import annotations

import re

from .units import normalize_unit

PACK_WORDS = {"number", "no", "nos", "pcs", "pc", "piece", "ea", "each", "container", "cylinder", "cyl", "drum", "barrel", "bag", "sack", "bottle", "can",
              "canister", "carboy", "tin", "jar", "pack", "packet", "box", "cartridge", "tanker", "tube", "unit"}
PACK_UNITS = {"kg": "kg", "kgs": "kg", "g": "g", "gm": "g", "gms": "g", "gram": "g", "grams": "g", "mt": "tonne", "tonne": "tonne", "tonnes": "tonne",
              "l": "litre", "ltr": "litre", "ltrs": "litre", "litre": "litre", "litres": "litre", "liter": "litre", "liters": "litre",
              "ml": "ml", "kl": "kl", "m3": "m3", "m³": "m3", "nm3": "m3", "scm": "m3", "kwh": "kwh", "mwh": "mwh", "gj": "gj"}
_SIZE = re.compile(r"(?<![\w.,])(?:(\d+)\s*[x×*]\s*)?(\d[\d,]*(?:\.\d+)?)\s*(" + "|".join(sorted(map(re.escape, PACK_UNITS), key=len, reverse=True)) + r")(?![a-z0-9])", re.I)


def is_pack_count(unit) -> bool:
    """True for a count of things (nos, number, container, cylinder, drum, bag ...), not for a physical unit."""
    if not unit:
        return False
    n = normalize_unit(unit)
    if n:
        return n["dimension"] == "count"
    word = re.sub(r"[^a-z]", "", str(unit).lower())
    return word in PACK_WORDS or word.rstrip("s") in PACK_WORDS or word.endswith("es") and word[:-2] in PACK_WORDS


def sizes_in(text: str, count: float | None = None) -> list[tuple[float, str]]:
    found = []
    for mult, num, unit in _SIZE.findall(text or ""):
        times = float(mult) if mult and float(mult) != count else 1.0      # '18 x 12,000 L' on a line of 18: not counted twice
        if size := float(num.replace(",", "")) * times:
            found.append((size, PACK_UNITS[unit.lower()]))
    return sorted(set(found))


def apply(item: dict, allowed_dims: set[str] | None = None) -> tuple[dict, str | None, str | None]:
    """(item, note, kind). kind: 'converted' | 'ambiguous' | 'missing' | None. Only runs on a count quantity when the activity
    cannot take a count (`allowed_dims` has no 'count')."""
    qty = item.get("quantity")
    if not qty or str(item.get("unit") or "").strip().lower() in ("unit", "units") or not is_pack_count(item.get("unit")) or (allowed_dims is not None and "count" in allowed_dims):
        return item, None, None
    label = f"{qty:g} {item.get('unit')}"
    found = sizes_in(" ".join(str(item.get(k) or "") for k in ("description", "description_en")), float(qty))
    if allowed_dims:
        found = [(s, u) for s, u in found if normalize_unit(u) and normalize_unit(u)["dimension"] in allowed_dims]
    if len(found) == 1:
        size, unit = found[0]
        total = round(float(qty) * size, 6)
        return {**item, "quantity": total, "unit": unit}, f"{label} x {size:g} {unit} per pack = {total:g} {unit} (pack size read from the description - confirm)", "converted"
    if len(found) > 1:
        return item, f"{label} is a count of packs and the description gives more than one size ({', '.join(f'{s:g} {u}' for s, u in found)}) - enter the total in Edit", "ambiguous"
    if allowed_dims and allowed_dims <= {"energy"}:
        return item, f"{label} is a count, but this needs an energy unit such as kWh - add the unit", "missing"
    return item, f"{label} is a count of packs but this needs a weight or volume - the pack size (e.g. kg per container) is not in the description; enter the total in Edit", "missing"
