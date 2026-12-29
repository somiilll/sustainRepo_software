"""What a row says beyond its value columns, so that unclear rows are asked about and never guessed."""
from __future__ import annotations

import re

_DITTO = re.compile(r'^\s*(["“”]+|-\s*do\s*-?|ditto|same( as)?( above)?|as above)\s*\.?\s*$', re.I)
_BARE_NUMBER = re.compile(r"^[\d\s.,/-]+$")
_ROUTE_HEADER = re.compile(r"treatment|disposal|sent (to|for)|method|route|destination|recycl|landfill")
_POWER_FACTOR = re.compile(r"(?:power factor|\bp\.?f\.?)\s*(?:of\s*)?[=:]?\s*(0\.\d+)", re.I)

SAME_AS_ABOVE = "The row says 'same as above' instead of an item name - enter the item"
NO_NAME = "The row has no item name - enter the item"
MOVED = "The values in this row look moved to other columns - enter the item and values"


def doubt_of(description: str, unit_cell, name_expected: bool, unit_is_text: bool, has_details: bool) -> str | None:
    """Why a row cannot be trusted, else None. `has_details` (a date or unit) tells a transaction from a stray total."""
    if _DITTO.match(description):
        return SAME_AS_ABOVE
    unit = "" if unit_cell is None else str(unit_cell).strip()
    if (unit_is_text and unit and _BARE_NUMBER.match(unit)) or (name_expected and description and _BARE_NUMBER.match(description)):
        return MOVED
    if name_expected and not description and has_details:
        return NO_NAME
    return None


def route_text(headers: list[str], row: list) -> str | None:
    """'Sent for: Recycling' from the columns that say what happens to waste or water."""
    found = [f"{header}: {value.strip()}" for header, value in zip(headers, row)
             if isinstance(value, str) and re.search(r"[A-Za-z]{3}", value) and _ROUTE_HEADER.search(str(header).lower().replace("_", " "))]
    return "; ".join(found)[:200] or None


def kvah_to_kwh(item: dict) -> None:
    """kVAh is not kWh: converted only with a power factor written on the line, otherwise the user is asked."""
    if str(item.get("unit") or "").strip().lower() != "kvah" or item.get("quantity") is None:
        return
    text = " ".join(str(item.get(k) or "") for k in ("description", "notes", "product_details"))
    if factor := _POWER_FACTOR.search(text):
        item["quantity"] = round(item["quantity"] * float(factor.group(1)), 2)
        item["unit"] = "kWh"
        item["read_notes"].append(f"Quantity changed from kVAh to kWh with power factor {factor.group(1)}")
    else:
        item["read_notes"].append("Unit is kVAh, not kWh - enter the kWh from the bill")
