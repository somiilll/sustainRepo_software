from datetime import date

import pytest

from modules.pilot.engine import periods

TODAY = date(2026, 12, 9)


@pytest.fixture(autouse=True)
def financial_year():
    periods.set_start(4)


@pytest.mark.parametrize("question,label", [("diesel in FY 2025-26", "FY 2025-2026"), ("FY2026-2027", "FY 2026-2027"), ("2025-26 water", "FY 2025-2026"), ("April 2026", "April 2026"),
                                              ("Q1 FY 2026-27", "Q1 FY 2026-2027"), ("last year", "FY 2025-2026"), ("this financial year", "FY 2026-2027"), ("in september", "September 2026")])
def test_period_styles(question, label):
    assert [p["label"] for p in periods.parse(question, TODAY)[0]] == [label]


def test_single_year_is_ambiguous_for_financial_years_and_clear_for_calendar_years():
    found, alt = periods.parse("FY 2025", TODAY)
    assert found[0]["label"] == "FY 2024-2025" and alt == ["FY 2024-2025", "FY 2025-2026"]
    periods.set_start(1)
    found, alt = periods.parse("FY 2025", TODAY)
    assert found[0]["label"] == "CY 2025" and alt is None


def test_two_periods_make_a_comparison():
    assert len(periods.parse("compare FY25 and FY26", TODAY)[0]) == 2
