"""Workforce KPI formulas shared by every dashboard; they match the KPI engine definitions.

Inputs are always summed over all approved records in the period first, then the formula is applied.
"""
from typing import Any, Dict, Iterable, Optional

TURNOVER_SUBCATEGORY = "Employee Turnover"
PARENTAL_LEAVE_SUBCATEGORY = "Employees Parental Leave"
LEFT_KEY = "employees_who_left_during_the_reporting_period"
START_KEY = "employees_at_the_start_of_the_year"
END_KEY = "employees_at_the_end_of_the_year"
INJURIES_KEYS = ("all_lost_time", "no_of_loss_time_injuries")
HOURS_KEYS = ("all_hours", "total_hours_worked")
RETAINED_KEYS = ("female_employees_retained_after_12_months", "male_employees_retained_after_12_months")
TOOK_LEAVE_KEYS = ("no_of_female_employee_took_leave", "no_of_male_employee_took_leave")
RETURNED_KEYS = ("female_employees_who_returned_to_work", "male_employees_who_returned_to_work")


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def sum_fields(records: Iterable[Dict[str, Any]], *keys: str) -> float:
    return sum(_number((record.get("field_values") or {}).get(key)) for record in records for key in keys)


def sum_first(records: Iterable[Dict[str, Any]], *keys: str) -> float:
    """Per record, the first non-empty key (new form fields first, older fields as fallback)."""
    total = 0.0
    for record in records:
        values = record.get("field_values") or {}
        total += next((_number(values.get(key)) for key in keys if _number(values.get(key))), 0.0)
    return total


def turnover_rate(left: float, start: float, end: float) -> Optional[float]:
    """Employees leaving / average headcount x 100."""
    average = (start + end) / 2
    return left / average * 100 if average > 0 else None


def return_to_work_rate(returned: float, took_leave: float) -> Optional[float]:
    """Employees who returned to work / employees who took parental leave x 100."""
    return returned / took_leave * 100 if took_leave > 0 else None


def ltifr(injuries: float, hours: float) -> Optional[float]:
    """Lost-time injuries per 1,000,000 hours worked."""
    return round(injuries / hours * 1_000_000, 2) if hours > 0 else None


def retention_rate(retained: float, returned: float) -> Optional[float]:
    """Employees still employed 12 months after parental leave / employees who returned x 100."""
    return retained / returned * 100 if returned > 0 else None


def _in_subcategory(records: Iterable[Dict[str, Any]], subcategory: str) -> list:
    return [record for record in records if (record.get("subcategory") or "").strip().lower() == subcategory.lower()]


def turnover_inputs(records: Iterable[Dict[str, Any]]) -> Dict[str, float]:
    rows = _in_subcategory(records, TURNOVER_SUBCATEGORY)
    return {"start": sum_fields(rows, START_KEY), "end": sum_fields(rows, END_KEY), "left": sum_fields(rows, LEFT_KEY)}


def workforce_rates(records: Iterable[Dict[str, Any]]) -> Dict[str, Optional[float]]:
    """Turnover and retention read the same subcategories as their KPIs; LTIFR reads every approved social record."""
    records = list(records)
    inputs = turnover_inputs(records)
    parental_leave = _in_subcategory(records, PARENTAL_LEAVE_SUBCATEGORY)
    return {
        "turnover_rate": turnover_rate(inputs["left"], inputs["start"], inputs["end"]),
        "ltifr": ltifr(sum_first(records, *INJURIES_KEYS), sum_first(records, *HOURS_KEYS)),
        "retention_rate": retention_rate(sum_fields(parental_leave, *RETAINED_KEYS), sum_fields(parental_leave, *RETURNED_KEYS)),
    }


def _round2(value: Optional[float]) -> Optional[float]:
    return round(value, 2) if value is not None else None


def workforce_kpis(records: Iterable[Dict[str, Any]], diversity: Dict[str, int]) -> Dict[str, Any]:
    """Single source for every workforce KPI shown on the Social and Executive dashboards (rates rounded to 2 dp)."""
    records = list(records)
    rates = workforce_rates(records)
    leave = _in_subcategory(records, PARENTAL_LEAVE_SUBCATEGORY)
    gendered = diversity["male"] + diversity["female"]
    return {
        "total_employees": diversity["employees"],
        "male": diversity["male"],
        "female": diversity["female"],
        "female_pct": _round2(diversity["female"] / gendered * 100) if gendered else None,
        "turnover_rate": _round2(rates["turnover_rate"]),
        "retention_rate": _round2(rates["retention_rate"]),
        "ltifr": _round2(rates["ltifr"]),
        "return_to_work_rate": _round2(return_to_work_rate(sum_fields(leave, *RETURNED_KEYS), sum_fields(leave, *TOOK_LEAVE_KEYS))),
    }
