"""Runs the Repo-Pilot golden questions (tests/pilot_golden.json) through the real ask code and prints pass or fail with the routing trace.

Usage (from /app/backend): python scripts/pilot_eval.py [--only TEXT]
It calls the AI, so it uses credits of the organisation in the file.
"""
import asyncio
import json
import pathlib
import sys

from dotenv import load_dotenv

load_dotenv(pathlib.Path(__file__).resolve().parents[1] / ".env")
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from modules.pilot.api import routes  # noqa: E402
from modules.pilot.core.auth import User  # noqa: E402


async def main(only: str | None) -> int:
    spec = json.loads((pathlib.Path(__file__).resolve().parents[1] / "tests" / "pilot_golden.json").read_text())
    user = User(id=spec["user"]["id"], email=spec["user"]["email"], org_id=spec["org_id"], org_name="eval", role=spec["user"]["role"])
    failed = 0
    for case in spec["cases"]:
        if only and only.lower() not in case["q"].lower():
            continue
        a = await routes.ask(routes.Ask(question=case["q"], include_app_data=True), user)
        trace = a["internal_data"].get("trace", {})
        problems = []
        if case.get("status") and a["status"] != case["status"]:
            problems.append(f"status {a['status']} not {case['status']}")
        for text in case.get("must_contain", []):
            if text.lower() not in (a["summary"] or "").lower():
                problems.append(f"missing '{text}'")
        for d in case.get("datasets", []):
            if d not in a["internal_data"].get("domains", []):
                problems.append(f"dataset {d} not chosen")
        failed += bool(problems)
        print(("FAIL " if problems else "PASS ") + case["q"], problems or "", {k: trace.get(k) for k in ("from_planner", "terms", "dropped_filters", "facts_built", "facts_shown")})
    print(f"{failed} failed")
    return failed


if __name__ == "__main__":
    sys.exit(1 if asyncio.run(main(sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None)) else 0)
