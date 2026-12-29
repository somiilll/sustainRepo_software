"""Known answers: which earlier confirmation applies to a line, and what is recorded with each confirmation.

Order of reuse, most specific first: exact wording from this supplier -> same product from this supplier -> same wording
in the organisation -> same product in the organisation. A global (expert published) mapping is only ever a suggestion.
"""
from __future__ import annotations

from datetime import datetime, timezone

from . import product
from .decider.factors import words
from .group import memory_keys, norm_vendor

GLOBAL_ORG = "__global__"
SPECIFICATIONS = ("material_detail", "form", "process", "dimensions", "parent_equipment")


def family_of(item: dict) -> str | None:
    if "family" in item:                  # a stored line keeps the decision made when it was read
        return item["family"]
    reading = item.get("_described")
    return product.family_key(item, reading) if reading else None


def lookup_keys(item: dict) -> list[tuple[str, float, str, bool]]:
    """(key, confidence, scope label, needs a person's answer), in order of reuse."""
    exact, wording = memory_keys(item)
    family, vendor = family_of(item), norm_vendor(item.get("vendor"))
    keys = [(exact, 0.99, "this vendor", False)]
    if family and vendor:
        keys.append((f"s:{family}|{vendor}", 0.96, "the same product from this vendor", True))
    keys.append((wording, 0.95, "all vendors", False))
    if family:
        keys.append((f"f:{family}", 0.93, "the same product", True))
    return keys


def learning_keys(item: dict) -> list[str]:
    """Keys an approval teaches: never the all-vendors wording, which only an explicit choice sets."""
    return [key for key, _, scope, _ in lookup_keys(item) if scope != "all vendors"]


def _version(factor: dict) -> dict:
    return {k: factor.get(k) for k in ("source", "year", "region", "method")}


def record(item: dict, factor: dict | None, confirmed_by: str | None) -> dict:
    """What is kept with a mapping, so that it can be checked before it is reused."""
    profile = item.get("profile") or item.get("_described") or {}
    out = {"original_description": item.get("description") or item.get("description_en"), "supplier": item.get("vendor"),
           "hsn": item.get("hsn"), "product_identity": profile.get("product"), "family": profile.get("family"),
           "material": profile.get("material"), "specifications": {k: profile[k] for k in SPECIFICATIONS if profile.get(k)},
           "confirmed_by": confirmed_by, "confirmed_at": datetime.now(timezone.utc).isoformat()}
    if factor:
        out.update({"factor_id": factor["id"], "factor_name": factor["name"], "factor_database": factor.get("collection"),
                    "factor_version": _version(factor), "scope": factor.get("scope"), "category": factor.get("category")})
    return out


def _grade(profile: dict) -> frozenset:
    explicit = (profile.get("sources") or {}).get("material_detail") == "explicit"
    return words(profile.get("material_detail")) if explicit else frozenset()


def still_applies(saved: dict | None, item: dict, factor: dict) -> bool:
    """False when the factor's version or method changed, or the line states another grade than the confirmed one."""
    if not saved:
        return True
    version = saved.get("factor_version")
    if version and version != _version(factor):
        return False
    stated = _grade(item.get("profile") or item.get("_described") or {})
    confirmed = words((saved.get("specifications") or {}).get("material_detail"))
    return not (stated and confirmed) or stated == confirmed


def anonymised(saved: dict) -> dict:
    """A record safe to share between organisations: product and factor only."""
    return {k: v for k, v in saved.items() if k not in ("original_description", "supplier")}


def global_suggestion(memory, item: dict, candidates: list[dict]) -> dict | None:
    """The expert published factor for this product, only if it passes the same checks as every other candidate."""
    family = family_of(item)
    if memory is None or not family:
        return None
    hit = memory.get_decision(GLOBAL_ORG, f"f:{family}")
    if not hit:
        return None
    factor = next((c for c in candidates if f"factor:{c['id']}" == hit["activity_id"]), None)
    return factor if factor and still_applies(hit.get("record"), item, factor) else None
