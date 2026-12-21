"""Reads every field of a record by itself, so a new field shows up without a code change.

A field is left out only if it is a system field (ids, timestamps, files) or matches a private-field pattern the caller passes in.
Numbers keep the unit stored beside them (`x_unit`), and the field name is turned into a label.
"""
from __future__ import annotations

import re

SYSTEM = re.compile(r"(^id$|_ids?$|^_|created|updated|deleted|password|token|secret|hash|history|url|attachments|logo|^organization$)", re.I)
PRIVATE_ORG = re.compile(r"(payment|invoice|ledger|plan|subscription|trial|lead_|poc_|secondary_|internal|^max_|enabled_|esg_frameworks|org_type|timezone|stale|workflow|joining|expires)", re.I)


def num(v) -> str:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return str(v)
    return f"{v:.6g}" if abs(v) < 0.01 or abs(v) >= 1e7 else f"{v:,.6g}"


def label(key: str, labels: dict | None = None) -> str:
    return (labels or {}).get(key) or re.sub(r"\s+", " ", key.replace("_", " ")).strip().lower()


def _value(key: str, v, doc: dict, limit: int) -> str:
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, (int, float)):
        unit = doc.get(f"{key}_unit")
        return f"{num(v)} {unit}".strip() if unit else num(v)
    if isinstance(v, str):
        text = re.sub(r"\s+", " ", v).strip()
        return text[:limit] + ("..." if len(text) > limit else "")
    if isinstance(v, list):
        items = [x.get("name") if isinstance(x, dict) else x for x in v]
        return ", ".join(str(x) for x in items if x not in (None, ""))[:limit]
    if isinstance(v, dict):
        return "; ".join(f"{label(k)} {_value(k, x, v, limit)}" for k, x in v.items() if isinstance(x, (str, int, float, bool)) and x not in ("", None))[:limit]
    return ""


def flat(doc: dict, deny: re.Pattern | None = None, skip: set[str] | tuple = (), labels: dict | None = None, limit: int = 400) -> list[str]:
    """`label: value` for every readable field of a record."""
    parts = []
    for key, v in doc.items():
        if key in skip or SYSTEM.search(key) or (deny and deny.search(key)) or v in (None, "", [], {}):
            continue
        if key.endswith("_unit") and key[:-5] in doc:
            continue
        text = _value(key, v, doc, limit)
        if text:
            parts.append(f"{label(key, labels)}: {text}")
    return parts


def fuel_properties(fuel: dict) -> str:
    """Fuel library properties. A factor stored as `x_basis_quantity` + `x_basis_unit` is the real factor; the plain `emission_factor_*` values beside it are only a per-unit multiplier."""
    basis = fuel.get("emission_factor_basis_quantity") is not None
    skip = {"fuel_name", "source", "region", "year_applicable", "category", "categories", "industry_sector", "industry_sectors", "scope", "references", "notes", "allowed_units"}
    if not basis:
        skip.add("emission_factor_basis_unit")
    if basis:
        skip |= {"emission_factor_co2", "emission_factor_ch4", "emission_factor_n2o", "emission_factor_co2_unit", "emission_factor_ch4_unit", "emission_factor_n2o_unit"}
    labels = {"emission_factor_basis_quantity": "emission factor (per unit of activity)", "emission_factor_basis_unit": "unit of that emission factor"}
    parts = flat(fuel, skip=skip, labels=labels)
    if basis:
        unit = fuel.get("emission_factor_basis_unit") or ""
        parts = [f"emission factor (per unit of activity): {num(fuel['emission_factor_basis_quantity'])} {unit}".strip()] + [p for p in parts if not p.startswith(("emission factor (per unit of activity)", "unit of that"))]
    return "; ".join(parts)
