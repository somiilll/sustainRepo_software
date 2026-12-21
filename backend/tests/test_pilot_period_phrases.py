"""Period phrases: the code side of the period rules, with expected months worked out independently of the code under test."""
import json
from datetime import date
from pathlib import Path

import pytest

from modules.pilot.engine import periods as legacy
from modules.pilot.engine.dq import periods as dqp
from modules.pilot.engine.dq.plan import align_periods

CASES = json.loads((Path(__file__).parent / "pilot_period_cases.json").read_text(encoding="utf-8"))
FULL = {"year": None, "quarter": None, "half": None, "from": None, "to": None}


@pytest.mark.parametrize("case", [c for c in CASES if not c.get("planner_only")], ids=lambda c: f"{c['fy_start']}:{c['phrase']}")
def test_structured_period_gives_expected_months(case):
    got = dqp.resolve({**FULL, **case["period"]}, date.fromisoformat(case["today"]), case["fy_start"])
    if case["ask"]:
        assert "error" in got
    else:
        assert got["months"] == case["months"]


@pytest.mark.parametrize("case", [c for c in CASES if not c.get("ask") and c["months"]], ids=lambda c: f"{c['fy_start']}:{c['phrase']}")
def test_word_reading_never_disagrees_with_a_correct_plan(case):
    """The code reading may find nothing, but it must never change a correct plan."""
    legacy.set_start(case["fy_start"])
    today = date.fromisoformat(case["today"])
    plan = {"queries": [{"operation": "sum", "periods": [dqp.resolve({**FULL, **case["period"]}, today, case["fy_start"])]}]}
    months = plan["queries"][0]["periods"][0]["months"]
    notes = align_periods(case["phrase"], plan, legacy.parse, case["fy_start"], today)
    assert plan["queries"][0]["periods"][0]["months"] == months and not any(n.startswith("Period taken") for n in notes)
