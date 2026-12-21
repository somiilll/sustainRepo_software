"""Relative period words are counted by code from the last question's period, or from today."""
from datetime import date

import pytest

from modules.pilot.engine.dq import relative

TODAY = date(2026, 12, 11)
Q2 = [{"periods": [{"type": "quarter", "year": 2026, "quarter": 2}]}]
FY = [{"periods": [{"type": "fy", "year": 2026}]}]
MONTH = [{"periods": [{"type": "month", "from": "2026-09", "to": "2026-09"}]}]
CASES = [
    ("and next quarter?", Q2, "Q3 FY 2026-2027"), ("the previous quarter", Q2, "Q1 FY 2026-2027"), ("same period last year", Q2, "Q2 FY 2025-2026"),
    ("previous year", FY, "FY 2025-2026"), ("next year", FY, "FY 2027-2028"), ("last month", None, "November 2026"), ("this month", None, "December 2026"),
    ("last quarter", None, "Q2 FY 2026-2027"), ("this quarter", Q2, "Q3 FY 2026-2027"), ("next month", MONTH, "October 2026"), ("last month", MONTH, "August 2026"),
    ("this year", None, "FY 2026-2027"), ("next quarter", FY, "Q4 FY 2026-2027"), ("last half", None, "H1 FY 2026-2027"),
]


@pytest.mark.parametrize("question,last,label", CASES)
def test_relative_words(question, last, label):
    period, note = relative.read(question, last, 4, TODAY)
    assert period["label"] == label and label in note


@pytest.mark.parametrize("question,last", [("diesel last 3 months", None), ("same period last year", None), ("last quarter and next quarter", None)])
def test_unclear_words_are_left_to_the_planner(question, last):
    assert relative.read(question, last, 4, TODAY) is None
