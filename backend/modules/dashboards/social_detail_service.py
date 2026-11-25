"""Social detail service — workforce, diversity, training, complaints, health & safety breakdowns."""
from typing import Dict, List, Optional

from modules.dashboards.social_data import (
    BOARD_DIVERSITY, COMPLAINT_SUBCATEGORIES, EMPLOYEE_DIVERSITY, EMPLOYEE_TURNOVER, HEALTH_SAFETY,
    TRAINING_SUBCATEGORIES, fetch_employee_diversity_totals, fetch_social_records, subcategory_in,
)
from modules.dashboards.trend_buckets import build_trend
from modules.dashboards.workforce_formulas import PARENTAL_LEAVE_SUBCATEGORY, RETURNED_KEYS, TOOK_LEAVE_KEYS, workforce_kpis
from modules.esg_records.services.dashboard.date_utils import build_date_filter


INTERNAL_TYPE_KEYS = {
    "no_of_complaints_regarding_conflict_of_interest": "Conflict of interest",
    "no_of_complaints_regarding_working_conditions": "Working conditions",
    "no_of_complaints_regarding_health_safety": "Health & safety",
    "no_of_complaints_regarding_sexual_harassment": "Sexual harassment",
    "no_of_complaints_regarding_discrimination_at_workplace": "Discrimination",
    "no_of_complaints_regarding_child_labour": "Child labour",
    "no_of_complaints_regarding_forced_labour_involuntary_labour": "Forced labour",
    "no_of_complaints_regarding_wages": "Wages",
    "no_of_complaints_regarding_other_human_rights_related_issues": "Other human rights",
}
CUSTOMER_TYPE_KEYS = {
    "no_of_complaints_on_data_privacy": "Data privacy",
    "no_of_complaints_on_advertising": "Advertising",
    "no_of_complaints_on_cyber_security": "Cyber-security",
    "no_of_complaints_on_delivery_of_essential_services": "Essential services",
    "no_of_complaints_on_restrictive_trade_practices": "Restrictive trade practices",
    "no_of_complaints_on_unfair_trade_practices": "Unfair trade practices",
    "no_of_other_consumer_complaints": "Other",
}


def _top_types(counts: Dict[str, int], limit: int):
    """Largest types first; anything beyond `limit` is folded into "Other"."""
    ranked = sorted(((n, v) for n, v in counts.items() if v > 0 and n != "Other"), key=lambda x: -x[1])
    other = counts.get("Other", 0) + sum(v for _, v in ranked[limit - 1:] if len(ranked) > limit)
    shown = ranked[:limit - 1] if len(ranked) > limit else ranked
    rows = [{"name": n, "value": v} for n, v in shown]
    return rows + ([{"name": "Other", "value": other}] if other else [])


async def get_social_detail(
    db, org_id: str, start_date: str, end_date: str,
    facility_ids: Optional[List[str]] = None,
) -> dict:
    """Aggregate social_records for the Social Dashboard."""

    period_conditions = build_date_filter(start_date, end_date)
    records = await fetch_social_records(db, org_id, facility_ids, period_conditions=period_conditions)

    # --- KPI accumulators ---
    total_employees = 0
    total_male = 0
    total_female = 0
    permanent_employees = 0
    temporary_employees = 0
    contract_employees = 0
    workers = 0
    minority = 0
    vulnerable = 0
    total_board = 0
    board_male = 0
    board_female = 0
    board_minority = 0
    board_vulnerable = 0
    total_trainings = 0
    total_incidents = 0
    loss_time_injuries = 0
    total_hours_worked = 0
    total_fatalities = 0
    return_to_work = 0
    new_hires = 0
    internal_complaints = 0
    posh_complaints = 0
    customer_complaints = 0
    external_complaints = 0
    sensitive_data_complaints = 0
    pending_status_complaints = 0

    # Training breakdowns
    training_by_attendee: Dict[str, int] = {}
    training_entries: list = []  # (reporting_period, count)

    # Complaint breakdowns
    complaint_status: Dict[str, int] = {"Open": 0, "Closed": 0, "Pending": 0}
    complaint_filed_against: Dict[str, int] = {}
    complaint_categories: Dict[str, int] = {
        "Internal": 0, "External": 0, "POSH": 0, "Customer": 0, "Sensitive Data": 0,
    }

    # Workforce composition over time
    workforce_composition: Dict[str, dict] = {}  # period -> {permanent, temporary, workers, contract}

    # Employee movement over time
    employee_movement: Dict[str, dict] = {}  # period -> {new_hires, turnover, retention}

    # Health & safety trend
    safety_entries: list = []  # (reporting_period, incidents)
    took_leave = 0
    internal_types: Dict[str, int] = {}
    customer_types: Dict[str, int] = {}

    def _period_key(rp):
        """Extract a sortable period key from reporting_period."""
        if isinstance(rp, dict):
            y = rp.get("year")
            m = rp.get("month")
            if y and rp.get("quarter") and not m:
                return f"{y}-{rp['quarter']}"
            fy = rp.get("financial_year")
            if y and m:
                return f"{y}-{str(m).zfill(2)}"
            if fy:
                return fy
            if y:
                return str(y)
        if isinstance(rp, str):
            return rp
        return "unknown"

    for rec in records:
        sub = (rec.get("subcategory") or "").lower()
        fv = rec.get("field_values") or {}
        period = _period_key(rec.get("reporting_period"))

        # --- Employee Diversity ---
        if subcategory_in(sub, EMPLOYEE_DIVERSITY):
            emps = int(fv.get("no_of_employees") or 0)
            male = int(fv.get("no_of_male") or 0)
            female = int(fv.get("no_of_female") or 0)
            total_employees += emps
            total_male += male
            total_female += female

            perm = int(fv.get("no_of_permanent_employees") or 0)
            temp = int(fv.get("no_of_temporary_employees") or 0)
            contract = int(fv.get("no_of_contract_employees") or 0)
            wrk = int(fv.get("no_of_workers") or 0)
            permanent_employees += perm
            temporary_employees += temp
            contract_employees += contract
            workers += wrk

            minority += int(fv.get("no_of_employees_minority") or 0)
            vulnerable += int(fv.get("no_of_employees_vulnerable_groups") or 0)

            # Workforce composition per period
            if period not in workforce_composition:
                workforce_composition[period] = {"permanent": 0, "temporary": 0, "workers": 0, "contract": 0}
            workforce_composition[period]["permanent"] += perm
            workforce_composition[period]["temporary"] += temp
            workforce_composition[period]["workers"] += wrk
            workforce_composition[period]["contract"] += contract

        # --- Board ---
        if subcategory_in(sub, BOARD_DIVERSITY):
            board_male += int(fv.get("no_of_male_directors") or fv.get("no_of_male") or 0)
            board_female += int(fv.get("no_of_female_directors") or fv.get("no_of_female") or 0)
            board_minority += int(fv.get("no_of_directors_minority") or fv.get("no_of_employees_belonging_to_minority") or 0)
            board_vulnerable += int(fv.get("no_of_directors_vulnerable") or fv.get("no_of_employees_belonging_to_vulnerable_groups") or 0)

            total_board = int(board_male + board_female)

        # --- Training ---
        if subcategory_in(sub, *TRAINING_SUBCATEGORIES):
            count = int(fv.get("no_of_trainings_done") or 0)
            total_trainings += count

            attendee = fv.get("training_recipient_type") or fv.get("training_attendes_type") or "General"
            training_by_attendee[attendee] = training_by_attendee.get(attendee, 0) + count

            training_entries.append((rec.get("reporting_period") or {}, count))

        # --- Employee Movement ---
        if subcategory_in(sub, EMPLOYEE_TURNOVER):
            nh = int(fv.get("new_hires") or fv.get("no_of_new_hires") or 0)
            to = int(fv.get("turnover") or fv.get("employee_turnover") or 0)
            rr = float(fv.get("retention_rate") or fv.get("employee_retention_rate") or 0)
            new_hires += nh

            if period not in employee_movement:
                employee_movement[period] = {"new_hires": 0, "turnover": 0, "retention": 0}
            employee_movement[period]["new_hires"] += nh
            employee_movement[period]["turnover"] += to
            employee_movement[period]["retention"] = rr

        # --- Return to work (parental leave) ---
        if subcategory_in(sub, PARENTAL_LEAVE_SUBCATEGORY):
            return_to_work += sum(int(fv.get(key) or 0) for key in RETURNED_KEYS)
            took_leave += sum(int(fv.get(key) or 0) for key in TOOK_LEAVE_KEYS)

        # --- Complaint types ---
        if subcategory_in(sub, "Internal Complaints"):
            for key, label in INTERNAL_TYPE_KEYS.items():
                internal_types[label] = internal_types.get(label, 0) + int(fv.get(key) or 0)
        if subcategory_in(sub, "Consumer Complaints"):
            for key, label in CUSTOMER_TYPE_KEYS.items():
                customer_types[label] = customer_types.get(label, 0) + int(fv.get(key) or 0)

        # --- Complaints ---
        if subcategory_in(sub, *COMPLAINT_SUBCATEGORIES):
            ic = int(fv.get("total_no_of_complaints_recieved") or 0)
            pc = int(fv.get("no_of_posh_complaints") or 0)
            cc = int(fv.get("total_no_of_complaints") or 0)
            ec = int(fv.get("no_of_complaints") or 0)
            sc = int(fv.get("no_of_complaints_involving_sensitive_customer_data") or 0)
            consumer_pending = int(fv.get("total_consumer_complaints_pending_resolution") or 0) or sum(
                int(value or 0) for key, value in fv.items() if key.startswith("pending_resolution_"))
            pending_complaints = int(fv.get("no_of_pending_complaints") or 0) + consumer_pending
            internal_complaints += ic
            posh_complaints += pc
            customer_complaints += cc
            external_complaints += ec
            sensitive_data_complaints += sc
            pending_status_complaints += pending_complaints

            complaint_categories["Internal"] += ic
            complaint_categories["External"] += ec
            complaint_categories["POSH"] += pc
            complaint_categories["Customer"] += cc
            complaint_categories["Sensitive Data"] += sc
            # Complaint status tracking
            total_for_record = ic + cc + ec + sc
            if pending_complaints > 0:
                complaint_status["Pending"] += pending_complaints
                complaint_status["Closed"] += max(0, total_for_record - pending_complaints)
            else:
                complaint_status["Closed"] += total_for_record

            # Filed against
            fa = fv.get("complaint_filed_against") or ""
            if fa:
                complaint_filed_against[fa] = complaint_filed_against.get(fa, 0) + ic + pc + cc + ec + sc

        # --- Health & Safety ---
        if subcategory_in(sub, HEALTH_SAFETY):
            incidents = int(fv.get("all_incidents") or fv.get("total_no_of_incidents") or fv.get("total_incidents") or 0)
            lti = int(fv.get("all_lost_time") or fv.get("no_of_loss_time_injuries") or fv.get("loss_time_injuries") or 0)
            fatalities = int(fv.get("all_fatalities") or fv.get("no_of_fatality") or fv.get("no_of_fatalities") or 0)
            hw = float(fv.get("all_hours") or fv.get("total_hours_worked") or 0)
            total_incidents += incidents
            loss_time_injuries += lti
            total_fatalities += fatalities
            total_hours_worked += hw

            safety_entries.append((rec.get("reporting_period") or {}, incidents))

    # Format time series
    def _sorted_series(d):
        return [{"period": k, **v} for k, v in sorted(d.items())]

    def _sorted_trend(d):
        return [{"period": k, "value": v} for k, v in sorted(d.items())]

    def _sorted_breakdown(d):
        return sorted(
            [{"name": k, "value": v} for k, v in d.items() if v > 0],
            key=lambda x: x["value"], reverse=True,
        )

    workforce = workforce_kpis(records, await fetch_employee_diversity_totals(db, org_id, period_conditions, facility_ids))

    return {
        "workforce": workforce,
        "kpis": {
            "total_employees": total_employees,
            "total_male": total_male,
            "total_female": total_female,
            "total_trainings": total_trainings,
            "total_board": total_board,
            "return_to_work": workforce["return_to_work_rate"] or 0,
            "return_to_work_count": return_to_work,
            "retention_rate": workforce["retention_rate"] or 0,
            "turnover_rate": workforce["turnover_rate"] or 0,
            "internal_complaints": internal_complaints,
            "posh_complaints": posh_complaints,
            "customer_complaints": customer_complaints,
            "external_complaints": external_complaints,
            "total_incidents": total_incidents,
            "loss_time_injuries": loss_time_injuries,
            "total_fatalities": total_fatalities,
            "ltifr": workforce["ltifr"] or 0,
            "new_hires": new_hires,
        },
        "diversity": {
            "male": total_male,
            "female": total_female,
            "minority": minority,
            "vulnerable": vulnerable,
        },
        "board_diversity": {
            "male": board_male,
            "female": board_female,
            "minority": board_minority,
            "vulnerable": board_vulnerable,
        },
        "workforce_composition": _sorted_series(workforce_composition),
        "employee_movement": _sorted_series(employee_movement),
        "training_by_attendee": _sorted_breakdown(training_by_attendee),
        "training_trend": build_trend(training_entries, start_date, end_date),
        "complaint_status": _sorted_breakdown(complaint_status),
        "complaint_filed_against": _sorted_breakdown(complaint_filed_against),
        "complaint_categories": _sorted_breakdown(complaint_categories),
        "internal_complaint_types": _top_types(internal_types, 5),
        "customer_complaint_types": _top_types(customer_types, 7),
        "safety_trend": build_trend(safety_entries, start_date, end_date, force_month=True),
    }
