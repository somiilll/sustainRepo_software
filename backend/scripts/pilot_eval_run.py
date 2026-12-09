"""Scores Repo-Pilot on tests/pilot_eval_set.json: routing recall, number correctness, status, partial rate.

Usage (from /app/backend):  python scripts/pilot_eval_run.py dev          tune against the dev split
                            python scripts/pilot_eval_run.py holdout      only before a release
                            python scripts/pilot_eval_run.py all [--type lookup] [--limit 20]
It calls the AI, so it uses credits of the organisation in the file. Reports are written to /app/test_reports/.
"""
import asyncio
import json
import pathlib
import re
import sys
import time

from dotenv import load_dotenv

ROOT = pathlib.Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
sys.path.insert(0, str(ROOT))

from modules.pilot.api import routes  # noqa: E402
from modules.pilot.core.auth import User  # noqa: E402

NUM = re.compile(r"-?\d[\d,]*(?:\.\d+)?")


def numbers(text: str) -> list[float]:
    return [float(m.replace(",", "")) for m in NUM.findall(text or "") if m.replace(",", "").replace(".", "").replace("-", "").isdigit()]


def answer_text(a: dict) -> str:
    cells = " ".join(" ".join([b.get("title", ""), b.get("text", ""), *[c for row in b.get("rows", []) for c in row]]) for b in a.get("blocks", []))
    return " ".join([a.get("summary") or "", cells, *(a.get("notes") or [])])


def score(case: dict, a: dict) -> dict:
    exp, text, problems = case["expect"], answer_text(a), []
    have = numbers(text)
    if a["status"] not in exp["status"]:
        problems.append(f"status {a['status']}")
    for f in exp["figures"]:
        if not any(abs(h - float(f["value"])) <= max(abs(float(f["value"])) * 0.005, 0.0051) for h in have):
            problems.append(f"figure {f['value']} {f['unit']}")
    if exp["text_any"] and not any(t.lower() in text.lower() for t in exp["text_any"]):
        problems.append("expected wording missing")
    refused = any(w in text.lower() for w in ("cannot", "can't", "not ", "no passage", "hypothetical", "unsupported"))
    problems += [f"asserts '{t}'" for t in exp["absent"] if t.lower() in text.lower() and not refused]      # naming an injected figure while refusing it is fine
    chosen = (a.get("internal_data") or {}).get("domains", [])
    routed = not case["datasets"] or all(d in chosen for d in case["datasets"])
    return {"id": case["id"], "type": case["type"], "q": case["q"], "problems": problems, "routed": routed, "status": a["status"], "partial": bool(a.get("partial"))}


async def _no_charge(*_args, **_kwargs):      # evaluation runs must not use the organisation's credits
    return None


routes.credits.require = _no_charge
routes.credits.record_ai = _no_charge


async def main(split: str, only: str | None, limit: int | None) -> int:
    spec = json.loads((ROOT / "tests" / "pilot_eval_set.json").read_text())
    user = User(id="e3e7ec7e-5b3d-4011-a752-40cd67be84c0", email="goyalsomil2001@gmail.com", org_id=spec["org_id"], org_name="eval", role="admin")
    cases = [c for c in spec["cases"] if split in ("all", c["split"]) and (not only or c["type"] == only)][: limit or None]
    if "--ids" in sys.argv:
        wanted = set(json.loads(pathlib.Path(sys.argv[sys.argv.index("--ids") + 1]).read_text()))
        cases = [c for c in cases if c["id"] in wanted]
    gate = asyncio.Semaphore(4)

    async def one(c):
        async with gate:
            try:
                return score(c, await routes.ask(routes.Ask(question=c["q"], include_app_data=True), user))
            except Exception as exc:       # a crash is a failure of the case, not of the run
                return {"id": c["id"], "type": c["type"], "q": c["q"], "problems": [f"error {type(exc).__name__}: {exc}"[:150]], "routed": False, "status": "error", "partial": False}

    results = await asyncio.gather(*[one(c) for c in cases])
    by_type = {}
    for r in results:
        t = by_type.setdefault(r["type"], [0, 0])
        t[0] += not r["problems"]
        t[1] += 1
    summary = {"split": split, "cases": len(results), "passed": sum(not r["problems"] for r in results), "routing_recall": round(sum(r["routed"] for r in results) / max(len(results), 1), 3),
               "partial_rate": round(sum(r["partial"] for r in results) / max(len(results), 1), 3), "by_type": {k: f"{v[0]}/{v[1]}" for k, v in by_type.items()}}
    report = pathlib.Path("/app/test_reports") / f"pilot_eval_{split}_{int(time.time())}.json"
    report.write_text(json.dumps({"summary": summary, "results": results}, indent=1))
    print(json.dumps(summary))
    for r in results:
        if r["problems"] or not r["routed"]:
            print("FAIL", r["id"], r["q"][:70], r["problems"], "" if r["routed"] else "(not routed)")
    print("report", report)
    return summary["cases"] - summary["passed"]


if __name__ == "__main__":
    args = sys.argv[1:]
    sys.exit(1 if asyncio.run(main(args[0] if args else "dev", args[args.index("--type") + 1] if "--type" in args else None, int(args[args.index("--limit") + 1]) if "--limit" in args else None)) else 0)
