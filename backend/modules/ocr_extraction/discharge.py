"""Where water is discharged: asked once per facility, then applied to every discharge line that does not say."""
from __future__ import annotations

from extractor_core import environment
from extractor_core.validate import DISCHARGE_CHECK, finish, needs_destination

from modules.esg_records.water_schema import D_DESTS

from .store import DB

DESTINATIONS = tuple(code for code, *_ in D_DESTS)


def defaults(org: str) -> dict[str, str]:
    found = DB.ocr_ext_facility_defaults.find({"organization_id": org}, {"_id": 0, "facility_id": 1, "discharge_destination": 1})
    return {d["facility_id"]: d["discharge_destination"] for d in found}


def remember(org: str, facility_id: str, destination: str) -> None:
    DB.ocr_ext_facility_defaults.update_one({"organization_id": org, "facility_id": facility_id},
                                            {"$set": {"discharge_destination": destination}}, upsert=True)


def _open(row: dict) -> bool:
    return needs_destination(row) and not (row.get("review") or {}).get("saved")


def pending(jobs: list[dict]) -> list[dict]:
    """[{facility_id, facility, lines}] of discharge lines still without a destination."""
    out: dict[str, dict] = {}
    for row in (r for job in jobs for r in job["rows"] if _open(r)):
        facility = row.get("facility") or {}
        if facility.get("id"):
            entry = out.setdefault(facility["id"], {"facility_id": facility["id"], "facility": facility.get("name"), "lines": 0})
            entry["lines"] += 1
    return list(out.values())


def apply(job: dict, facility_id: str, destination: str) -> int:
    items = {i["item_id"]: i for i in job["items"]}
    changed = 0
    for row in job["rows"]:
        if not (_open(row) and (row.get("facility") or {}).get("id") == facility_id):
            continue
        row["env"]["destination"] = destination
        item = items.get(row["item_id"], {})
        if item.get("env"):
            item["env"]["destination"] = destination
        row["ghg"] = environment.labelled(row["ghg"], row["env"])
        row["checks"] = [c for c in row["checks"] if c["code"] != DISCHARGE_CHECK]
        finish(row, item)
        changed += 1
    return changed
