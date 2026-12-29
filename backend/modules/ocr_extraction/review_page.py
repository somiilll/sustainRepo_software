"""What the review screen shows: status counts, scope counts, filters and search, computed from the row index only."""
from __future__ import annotations

PENDING = {"input", "check", "unreadable", "ready"}
STATUSES = ("ready", "check", "input", "unreadable", "approved", "rejected")


def status_of(row: dict) -> str:
    state = (row.get("review") or {}).get("state") or row.get("review_status")
    if state in ("approved", "rejected"):
        return state
    return row.get("shown") or ("ready" if state == "ready" else "input")


def scope_of(row: dict) -> str:
    modules = row.get("modules") or []
    return (row.get("ghg") or {}).get("scope") or ("water" if "water" in modules else "waste" if "waste" in modules else "none")


def _linked_todo(parent: dict, kids: list[dict]) -> bool:
    """An approved main line with a linked line that still needs a factor stays on the to-do list."""
    return status_of(parent) == "approved" and any(
        k.get("companion") != "energy" and not k["review"].get("saved") and status_of(k) not in ("approved", "rejected")
        and not (k.get("calc") or {}).get("formula_id") for k in kids)


def select(jobs: list[tuple[str, list[dict]]], status: str = "pending", scope: str = "all", text: str = "", files: list[str] | None = None) -> dict:
    """`jobs` is [(job_id, row index)] in display order. `matches` holds the main lines that pass the filters."""
    counts = {key: 0 for key in ("all", "pending", *STATUSES)}
    scopes: dict[str, int] = {}
    matches, retry_jobs = [], []
    unsaved = no_facility = 0
    needle = text.strip().lower()
    for job_id, rows in jobs:
        kids: dict[str, list[dict]] = {}
        for row in rows:
            if row["derived"]:
                kids.setdefault(row.get("parent_id"), []).append(row)
            if status_of(row) == "approved" and not row["review"].get("saved"):
                unsaved += 1
                if job_id not in retry_jobs:
                    retry_jobs.append(job_id)
        for row in rows:
            if row["derived"] or (files and f"{job_id}:{row.get('file')}" not in files):
                continue
            state, row_scope = status_of(row), scope_of(row)
            todo = state in PENDING or _linked_todo(row, kids.get(row["row_id"], []))
            counts["all"] += 1
            counts[state] = counts.get(state, 0) + 1
            counts["pending"] += todo
            scopes[row_scope] = scopes.get(row_scope, 0) + 1
            no_facility += not (row.get("facility") or {}).get("id") and state != "rejected"
            if ((status == "all" or (todo if status == "pending" else state == status))
                    and scope in ("all", row_scope) and needle in row.get("search", "")):
                matches.append((job_id, row["row_id"], row["item_id"]))
    return {"counts": counts, "scopes": scopes, "matches": matches, "unsaved": unsaved,
            "retry_jobs": retry_jobs, "no_facility": no_facility}


def by_job(matches: list[tuple[str, str, str]]) -> dict[str, list[tuple[str, str]]]:
    """{job_id: [(row_id, item_id)]}, keeping the display order."""
    out: dict[str, list[tuple[str, str]]] = {}
    for job_id, row_id, item_id in matches:
        out.setdefault(job_id, []).append((row_id, item_id))
    return out
