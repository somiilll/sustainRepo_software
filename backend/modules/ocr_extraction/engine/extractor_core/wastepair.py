"""A waste line is a Waste KPI line. With WITH_EMISSION it also gets a linked Scope 3 Category 5 emission line."""
from __future__ import annotations

import copy

from . import environment
from .validate import finish, row_checks

KPI = "waste_kpi"
GHG = "waste_ghg"
WITH_EMISSION = False      # for now waste is saved only as a KPI (user request)
OUTCOMES = {"recovered": "Generated and recovered", "disposed": "Generated and disposed"}


def teaches(row: dict) -> bool:
    """The row whose classification is learned: the emission, never the Waste KPI line."""
    return row.get("companion") == GHG or (not row.get("derived") and row.get("record") != KPI)


def follow_category(row: dict, item: dict) -> None:
    """After a reviewer's category choice: a Category 5 line is a waste line, any other is not."""
    is_waste = str(row["ghg"].get("category_label") or "").startswith("C5")
    env = row.get("env")
    if is_waste and not env:
        known = item.get("env") or {}
        row["env"] = environment.clean(known if known.get("kind") == "waste" else {"kind": "waste"})
    elif not is_waste and (env or {}).get("kind") == "waste":
        row.pop("env")
    else:
        return
    row["checks"] = row_checks({**row, "activity_id": None}, item)
    finish(row, item)


def _labels(env: dict) -> tuple[str, str]:
    category = env.get("category")
    hazard = "Waste type needed" if not category else "Hazardous waste" if category in environment.HAZARDOUS else "Non-hazardous waste"
    records = ", ".join(env.get("records") or {})
    return hazard, records or OUTCOMES.get(env.get("outcome"), "Generated")


def _calc(env: dict, row: dict) -> dict:
    weighed = row.get("quantity") is not None and environment.unit_for(env, row.get("unit"))
    ready = bool(env.get("records") or (env.get("category") and weighed))
    missing = [] if ready else ["Waste type" if not env.get("category") else "Weight (kg or MT)"]
    return {"formula_id": KPI if ready else None, "formula_label": "Waste record", "ef_method": None, "fields": {},
            "missing": missing, "notes": [], "info": [], "status": "ok", "emergent_formula_id": None}


def _kpi_row(ghg: dict, env: dict, item: dict) -> dict:
    row = copy.deepcopy(ghg)
    row.pop("review", None)
    category_label, subcategory_label = _labels(env)
    row.update(row_id=f"{ghg['item_id']}-kpi", record=KPI, derived=False, parent_id=None, env=env, modules=["waste"], amount=None, spend_amount=None,
               ghg={"scope": None, "category": KPI, "subcategory": None, "scope_label": "Waste KPI", "category_label": category_label,
                    "subcategory_label": subcategory_label, "category_id": None, "subcategory_id": None},
               decision={**row["decision"], "source": "environment", "confidence": None, "level": "certain" if env.get("records") else "likely",
                         "tags": ["waste_line"], "question": None, "alternatives": [], "reason": "Waste is reported as a Waste KPI"})
    row["calc"] = _calc(env, row)
    row["checks"] = row_checks(row, item)
    return finish(row, item)


def split(rows: list[dict], item: dict) -> list[dict]:
    """Turns a waste line into its Waste KPI line, keeping the emission linked behind it only when wanted."""
    ghg = next((r for r in rows if not r.get("derived") and (r.get("env") or {}).get("kind") == "waste"), None)
    if ghg is None:
        return rows
    at = rows.index(ghg)
    kpi = _kpi_row(ghg, ghg.pop("env"), item)
    if not WITH_EMISSION:
        rest = [r for r in rows if r is not ghg and r.get("parent_id") != ghg["row_id"]]
        return [*rest[:at], kpi, *rest[at:]]
    for r in rows:
        if r.get("parent_id") == ghg["row_id"]:
            r["parent_id"] = kpi["row_id"]
    ghg.update(derived=True, parent_id=kpi["row_id"], companion=GHG)
    ghg["checks"] = [c for c in ghg["checks"] if not c["code"].startswith("environment_")]
    finish(ghg, item)
    return [*rows[:at], kpi, *rows[at:]]
