"""Runs the quantity questions in tests/pilot_quantity_cases.json against the test organisation (seed it first with scripts/seed_pilot_test_org.py).

It calls the AI planner and the wording step, so run it on purpose. Credits are not charged. With --phrases it also checks that the planner turns each phrase of
tests/pilot_period_cases.json into the expected months (or asks).
"""
import asyncio
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dotenv import load_dotenv  # noqa: E402

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
from modules.pilot.ai import client as ai  # noqa: E402
from modules.pilot.core import credits  # noqa: E402
from modules.pilot.core.auth import User  # noqa: E402
from modules.pilot.engine.dq import flow, plan as dqplan  # noqa: E402

TESTS = Path(__file__).resolve().parents[1] / "tests"


async def free(*a, **k):
    return None


async def store(org, data, user):
    return {**data, "id": "eval"}


def text_of(a: dict) -> str:
    rows = [" ".join(r) for b in a.get("blocks") or [] for r in b.get("rows") or []]
    return " ".join([a.get("summary") or "", *(a.get("notes") or []), *rows])


async def questions() -> int:
    spec = json.loads((TESTS / "pilot_quantity_cases.json").read_text())
    user = User(id=spec["user"]["id"], email=spec["user"]["email"], org_id=spec["org_id"], org_name="ZZ Pilot Test Org", role=spec["user"]["role"])
    failed = 0
    for c in spec["cases"]:
        a = await flow.try_answer(c["q"], "standard", user, 1, store, {"question": c["q"]})
        got, text = (a or {}).get("status"), text_of(a or {})
        bad = [] if got == c["status"] else [f"status {got} != {c['status']}"]
        bad += [f"missing {v}" for v in c.get("values", []) if v not in text] + [f"forbidden {v}" for v in c.get("forbidden", []) if v in text]
        failed += bool(bad)
        print(("PASS " if not bad else "FAIL ") + c["id"], c["q"], "" if not bad else bad)
    return failed


async def phrases() -> int:
    spec = json.loads((TESTS / "pilot_quantity_cases.json").read_text())
    failed, today = 0, date(2026, 12, 10)
    for c in json.loads((TESTS / "pilot_period_cases.json").read_text()):
        start = c["fy_start"]
        made = await dqplan.make(f"Total diesel emissions in {c['phrase']}", spec["org_id"], today, start, "Asia/Kolkata", ai.call_json)
        months = (made.get("plan") or {}).get("queries", [{}])[0].get("periods", [{}])[0].get("months") if made.get("plan") else "ask"
        ok = months == "ask" if c["ask"] else months == c["months"]
        failed += not ok
        print(("PASS " if ok else "FAIL ") + f"[{start}] {c['phrase']}", "" if ok else months)
    return failed


async def main() -> None:
    credits.record_ai = free
    bad = await questions() + (await phrases() if "--phrases" in sys.argv else 0)
    print("failed:", bad)


asyncio.run(main())
