"""Manual answer vs the answer the ESG KPI would fill, for one question."""
from typing import Any, Dict, Optional

from shared.database.mongo import db
from .service import MANUAL, _fw, check, manual_question_keys

PERIOD_KEYS = {"current_fy", "previous_fy", "prior_to_previous_fy", "prior_fy"}


def prune(value: Any) -> Any:
    """Drops empty cells and aligns the third-year key so two answers can be compared."""
    if isinstance(value, dict):
        pruned = {("prior_fy" if k == "prior_to_previous_fy" else k): prune(v) for k, v in value.items()}
        return {k: v for k, v in pruned.items() if v not in (None, "", {}, [])}
    if isinstance(value, list):
        return [prune(v) for v in value]
    return value


def _as_saved(question_key: str, stored_value: Any, kpi_value: Any) -> Any:
    """Applies the sync's write-step reshaping so the KPI value looks exactly as it would once saved."""
    if question_key == "brsr_a_women_representation" and kpi_value is not None:
        from modules.brsr_report.live_kpi_autofill import _canonical_women_representation
        return _canonical_women_representation(stored_value, kpi_value)
    return kpi_value


ROW_LABEL_KEYS = {"key", "category", "label", "name", "percentage"}


def has_substance(value: Any) -> bool:
    """True when an answer holds real data; row labels and computed percentages of a row table do not count."""
    if isinstance(value, list):
        return any(has_substance({k: v for k, v in row.items() if k not in ROW_LABEL_KEYS}) if isinstance(row, dict) else has_substance(row) for row in value)
    return prune(value) not in (None, "", {}, [])


async def _kpi_result(framework: str, org_id: str, question_key: str, period: str) -> Dict[str, Any]:
    """KPI-computed value (not saved) with the answer paths the KPI fills."""
    if _fw(framework) == "GRI":
        from modules.esg_questionnaire.gri_live_emissions import _compute_live_values
        values, _ = await _compute_live_values(org_id, period)
        return {"value": values.get(question_key), "paths": [], "full_paths": []}
    from modules.brsr_report.live_kpi_autofill import brsr_live_kpi_autofill_service
    result = (await brsr_live_kpi_autofill_service.sync(org_id, period, dry_run=True))["values_by_question"].get(question_key) or {}
    paths = {p.split(".", 1)[1] if p.split(".", 1)[0] in PERIOD_KEYS and "." in p else p for p in result.get("locked_paths") or []}
    return {"value": result.get("value"), "paths": sorted(paths), "full_paths": sorted(result.get("locked_paths") or [])}


async def _coverage(question_key: str, kpi_paths: list) -> Optional[Dict[str, int]]:
    config = await db.esg_question_configs.find_one({"question_key": question_key}, {"_id": 0, "answer_paths": 1})
    expected = {p for p in (config or {}).get("answer_paths") or [] if not p.endswith(".total")}
    return {"filled": len(expected & set(kpi_paths)), "total": len(expected)} if expected and kpi_paths else None


async def compare_question(org_id: str, framework: str, question_key: str, period: str) -> Dict[str, Any]:
    stored = await db.organization_esg_responses.find_one(
        {"org_id": org_id, "question_key": question_key, "reporting_year": period, "framework": _fw(framework)},
        {"_id": 0, "value": 1, "updated_by_name": 1, "updated_at": 1}) or {}
    kpi = await _kpi_result(framework, org_id, question_key, period)
    kpi["value"] = _as_saved(question_key, stored.get("value"), kpi["value"])
    kpi_value, manual_value = prune(kpi["value"]), prune(stored.get("value"))
    return {
        "question_key": question_key,
        "manual": {"value": stored.get("value"), "saved_by": stored.get("updated_by_name"), "saved_at": stored.get("updated_at")},
        "kpi": {"value": kpi["value"], "has_data": has_substance(kpi["value"]), "coverage": await _coverage(question_key, kpi["paths"]), "covered_paths": kpi["full_paths"]},
        "same": kpi_value == manual_value,
    }


async def override_keys(org_id: str, framework: str, period: str) -> list:
    return sorted(await manual_question_keys(org_id, framework, period))
