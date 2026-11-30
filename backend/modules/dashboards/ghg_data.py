"""Shared GHG record fetching for dashboards, targets and KPI calculations.

One place for: loading eligible emission records without a silent cap, and
identifying categories and fuels by a stable key instead of display text.
"""
import re
from typing import Any, AsyncIterator, Dict, Iterable, List, Optional

from modules.emissions.categories.registry import category_registry
from shared.utils.emission_records import canonicalize_emission_record, eligible_ghg_record_filter

UNSPECIFIED_FUEL_KEY = "unspecified_fuel"
UNSPECIFIED_FUEL_LABEL = "Not specified"
_SCOPE3_LABEL_RE = re.compile(r"^C(\d{1,2})\b", re.IGNORECASE)
_BATCH_SIZE = 1000
_IDENTITY_FIELDS = ("scope", "reporting_period", "frequency_type", "category", "category_key", "category_id", "fuel_type")


def category_slug(label: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (label or "").strip().lower()).strip("_") or "unknown"


def resolve_category_key(record: Dict[str, Any]) -> str:
    """Stable key for a record's category: stored id, registry id/name/alias, then 'C<n>' prefix, then slug."""
    for field in ("category_key", "category_id"):
        value = record.get(field)
        descriptor = category_registry.get(value) if isinstance(value, str) else None
        if descriptor:
            return descriptor.id
    label = record.get("category") or ""
    descriptor = category_registry.get(label)
    if descriptor:
        return descriptor.id
    match = _SCOPE3_LABEL_RE.match(label.strip())
    if match and record.get("scope") in ("scope3", "biogenic"):
        return f"c{int(match.group(1))}"
    return category_slug(label)


def category_display_name(key: str, fallback: str) -> str:
    descriptor = category_registry.get(key)
    if not descriptor:
        return fallback or key
    if descriptor.scope == "scope3" and re.fullmatch(r"c\d+", descriptor.id):
        return f"{descriptor.id.upper()} - {descriptor.name}"
    return descriptor.name


def fuel_key_and_label(record: Dict[str, Any]) -> tuple:
    """Fuel identity from the fuel record only; a missing fuel is never replaced by the category."""
    fuel = (record.get("fuel_type") or "").strip()
    if not fuel:
        return UNSPECIFIED_FUEL_KEY, UNSPECIFIED_FUEL_LABEL
    return category_slug(fuel), fuel


def with_keys(record: Dict[str, Any]) -> Dict[str, Any]:
    key = resolve_category_key(record)
    fuel_key, fuel_label = fuel_key_and_label(record)
    return {
        **record,
        "category_key": key,
        "category_label": category_display_name(key, record.get("category") or ""),
        "fuel_key": fuel_key,
        "fuel_label": fuel_label,
    }


def category_matches(record: Dict[str, Any], target: Optional[str]) -> bool:
    """True when the record belongs to the target category (target may be a key, name or alias)."""
    if not target:
        return True
    descriptor = category_registry.get(target)
    target_key = descriptor.id if descriptor else _target_key(target, record)
    return resolve_category_key(record) == target_key


def _target_key(target: str, record: Dict[str, Any]) -> str:
    match = _SCOPE3_LABEL_RE.match(target.strip())
    if match:
        return f"c{int(match.group(1))}"
    return category_slug(target)


async def iter_emission_records(
    db, query: Dict[str, Any], fields: Optional[Iterable[str]] = None
) -> AsyncIterator[Dict[str, Any]]:
    """Stream every eligible, canonical record with keys attached. No row cap.

    `fields` limits what Mongo returns; the fields needed to identify scope, period, category and fuel are always kept.
    """
    projection = {"_id": 0}
    if fields is not None:
        projection.update({name: 1 for name in (*_IDENTITY_FIELDS, *fields)})
    full_query = {**eligible_ghg_record_filter(), **query}
    cursor = db.emission_records.find(full_query, projection).batch_size(_BATCH_SIZE)
    async for raw in cursor:
        canonical = canonicalize_emission_record(raw)
        if canonical is not None:
            yield with_keys(canonical)


async def fetch_emission_records(
    db, query: Dict[str, Any], fields: Optional[Iterable[str]] = None
) -> List[Dict[str, Any]]:
    return [record async for record in iter_emission_records(db, query, fields)]
