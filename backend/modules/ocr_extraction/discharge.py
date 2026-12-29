"""Where water comes from or is discharged: asked on the line, optionally applied to the facility's other lines that do not say."""
from __future__ import annotations

from extractor_core import environment
from extractor_core.validate import DISCHARGE_CHECK, SOURCE_CHECK, finish, needs_destination, needs_source

from modules.esg_records.water_schema import D_DESTS, W_SOURCES

from .store import DB

# stream -> (still asked?, the fact the answer sets, its check, allowed answers)
ASKED = {"discharge": (needs_destination, "destination", DISCHARGE_CHECK, tuple(code for code, *_ in D_DESTS)),
         "withdrawal": (needs_source, "source", SOURCE_CHECK, tuple(code for code, *_ in W_SOURCES))}


def defaults(org: str) -> dict[str, str]:
    found = DB.ocr_ext_facility_defaults.find({"organization_id": org}, {"_id": 0, "facility_id": 1, "discharge_destination": 1})
    return {d["facility_id"]: d["discharge_destination"] for d in found}


def remember(org: str, facility_id: str, destination: str) -> None:
    DB.ocr_ext_facility_defaults.update_one({"organization_id": org, "facility_id": facility_id},
                                            {"$set": {"discharge_destination": destination}}, upsert=True)


def apply(job: dict, facility_id: str, place: str, row_ids: list[str] | None = None, stream: str = "discharge") -> int:
    """Sets the answer on the named lines, else on every open line of the facility with this stream."""
    still_asked, fact, check, _allowed = ASKED[stream]
    items = {i["item_id"]: i for i in job["items"]}
    changed = 0
    for row in job["rows"]:
        wanted = row["row_id"] in row_ids if row_ids else (row.get("facility") or {}).get("id") == facility_id
        if not (wanted and still_asked(row)) or (row.get("review") or {}).get("saved"):
            continue
        row["env"][fact] = place
        item = items.get(row["item_id"], {})
        if item.get("env"):
            item["env"][fact] = place
        row["ghg"] = environment.labelled(row["ghg"], row["env"])
        row["checks"] = [c for c in row["checks"] if c["code"] != check]
        finish(row, item)
        changed += 1
    return changed
