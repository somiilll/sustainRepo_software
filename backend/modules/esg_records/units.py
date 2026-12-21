"""Keeps the unit of a number with the number: a unit-bearing field saved without its `<field>_unit` gets the unit the entry form showed (the field's default)."""
from typing import Any, Dict, Optional


async def with_units(categories, field_values: Optional[Dict[str, Any]], category_id: Optional[str], section: str, category: Optional[str], subcategory: Optional[str]) -> Optional[Dict[str, Any]]:
    if not isinstance(field_values, dict) or not field_values:
        return field_values
    definition = await categories.find_one({"id": category_id}, {"_id": 0, "fields": 1}) if category_id else None
    if not definition:
        definition = await categories.find_one({"section": section, "category": category, "subcategory": subcategory}, {"_id": 0, "fields": 1})
    out = dict(field_values)
    for field in (definition or {}).get("fields") or []:
        key = field.get("field_key")
        value = out.get(key)
        if key and field.get("has_unit") and field.get("default_unit") and isinstance(value, (int, float)) and not isinstance(value, bool) and not out.get(f"{key}_unit"):
            out[f"{key}_unit"] = field["default_unit"]
    return out
