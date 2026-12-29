"""Review lines of finished jobs: one record per row (`ocr_ext_rows`) and one per source item (`ocr_ext_items`).

A row is stored exactly as the extractor produced it (compressed JSON). `review` is kept beside it, and `index` holds the few
values needed to count, filter and search without opening the row.
"""
from __future__ import annotations

import json
import time
import zlib

from pymongo import ASCENDING, UpdateOne

from extractor_core.group import UNREADABLE_KEY

ORDER_STEP = 1000          # rows of item n are ordered from n * ORDER_STEP
_NOID = {"_id": 0}


def _live(org: str, job_id: str, **conditions) -> dict:
    """Rows of one job that have not been replaced."""
    return {"organization_id": org, "job_id": job_id, "deleted_at": None, **conditions}


class StaleRows(Exception):
    """A row was changed by someone else after it was read."""


def _text(value) -> str:
    return json.dumps(value, default=str)


def _pack(text: str) -> bytes:
    return zlib.compress(text.encode("utf-8"), 1)


def _unpack(blob: bytes):
    return json.loads(zlib.decompress(blob).decode("utf-8"))


def _body_text(row: dict) -> str:
    return _text({k: v for k, v in row.items() if k != "review"})


def match_of(row: dict) -> str | None:
    """Rows extracted before products were recognised can still be matched by their exact wording."""
    group = row.get("group_key")
    return row.get("match") or (f"g:{group}" if group and group != UNREADABLE_KEY else None)


def index_of(row: dict) -> dict:
    """The row's list values, shaped like a row so that the same counting rules work on either."""
    review, ghg = row.get("review") or {}, row.get("ghg") or {}
    sheet = (row.get("source") or {}).get("sheet") or ""
    search = [row.get("extracted_item"), row.get("original_text"), row.get("vendor"), row.get("file"), sheet, row.get("activity_label"),
              ghg.get("subcategory_label"), ghg.get("category_label")]
    state = {k: v for k, v in (("state", review.get("state")),) if v is not None}
    return {"row_id": row["row_id"], "item_id": row["item_id"], "parent_id": row.get("parent_id"), "derived": bool(row.get("derived")),
            "companion": row.get("companion"), "file": row.get("file"), "sheet": sheet, "review_status": row.get("review_status"), "shown": row.get("shown"),
            "review": {**state, "saved": bool(review.get("saved")), "save_error": bool(review.get("save_error"))},
            "calc": {"formula_id": (row.get("calc") or {}).get("formula_id")}, "facility": {"id": (row.get("facility") or {}).get("id")},
            "ghg": {"scope": ghg.get("scope")}, "modules": row.get("modules", []), "match": match_of(row),
            "search": " ".join(str(v) for v in search if v).lower()}


class RowStore:
    def __init__(self, db):
        self.rows, self.items = db.ocr_ext_rows, db.ocr_ext_items

    def ensure_indexes(self) -> None:
        self.rows.create_index([("organization_id", ASCENDING), ("job_id", ASCENDING), ("row_id", ASCENDING)], unique=True)
        self.rows.create_index([("organization_id", ASCENDING), ("job_id", ASCENDING), ("item_id", ASCENDING)])
        self.items.create_index([("organization_id", ASCENDING), ("job_id", ASCENDING), ("item_id", ASCENDING)], unique=True)

    # ------------------------------------------------------------ write a whole job
    def create(self, org: str, job_id: str, rows: list[dict], items: list[dict], decisions: dict) -> None:
        """Safe to repeat: a record that already exists is never overwritten."""
        key = {"organization_id": org, "job_id": job_id}
        position = {item["item_id"]: n for n, item in enumerate(items)}
        item_ops = [UpdateOne({**key, "item_id": i["item_id"]}, {"$setOnInsert": {
            "position": position[i["item_id"]], "data": _pack(_text(i)), "decision": _pack(_text(decisions.get(i.get("group_key"))))}},
            upsert=True) for i in items]
        within: dict[str, int] = {}
        row_ops = []
        for row in rows:
            n = within[row["item_id"]] = within.get(row["item_id"], -1) + 1
            row_ops.append(UpdateOne({**key, "row_id": row["row_id"]}, {"$setOnInsert": {
                "item_id": row["item_id"], "order": position.get(row["item_id"], len(items)) * ORDER_STEP + n, "version": 1,
                "data": _pack(_body_text(row)), "review": _text(row.get("review")), "index": index_of(row)}}, upsert=True))
        for collection, ops in ((self.items, item_ops), (self.rows, row_ops)):
            if ops:
                collection.bulk_write(ops, ordered=False)

    def retire(self, org: str, job_id: str) -> None:
        """Mark rows left by an earlier, unfinished run of the same job, so a new result does not sit beside them."""
        self.rows.update_many(_live(org, job_id), {"$set": {"deleted_at": time.time()}})

    # ------------------------------------------------------------ read
    def load(self, org: str, job_id: str, item_ids: list[str] | None = None) -> dict:
        """{'rows', 'items', 'decisions'} for the whole job or for the given items, in extraction order."""
        only = {} if item_ids is None else {"item_id": {"$in": list(item_ids)}}
        rows, versions, items, decisions, positions = [], {}, [], {}, {}
        for d in sorted(self.rows.find(_live(org, job_id, **only), {"_id": 0, "index": 0}), key=lambda d: d["order"]):
            row = _unpack(d["data"])
            review = json.loads(d["review"])
            if review is not None:
                row["review"] = review
            rows.append(row)
            versions[row["row_id"]] = d["version"]
        for d in sorted(self.items.find({"organization_id": org, "job_id": job_id, **only}, _NOID), key=lambda d: d["position"]):
            item = _unpack(d["data"])
            items.append(item)
            decisions[item.get("group_key")] = _unpack(d["decision"])
            positions[item["item_id"]] = d["position"]
        return {"rows": rows, "items": items, "decisions": decisions, "_versions": versions, "_positions": positions}

    @staticmethod
    def remember(job: dict) -> None:
        """Note what the loaded rows and items look like now, so that `save` writes only what changes afterwards."""
        job["_before"] = {"rows": {r["row_id"]: (_body_text(r), _text(r.get("review"))) for r in job["rows"]},
                          "items": {i["item_id"]: _text(i) for i in job["items"]}}

    def add_missing_matches(self, org: str, job_id: str) -> None:
        """Fill the product key of rows indexed before it existed."""
        for d in list(self.rows.find(_live(org, job_id, **{"index.match": {"$exists": False}}), {"_id": 0, "row_id": 1, "data": 1})):
            self.rows.update_one({"organization_id": org, "job_id": job_id, "row_id": d["row_id"]}, {"$set": {"index.match": match_of(_unpack(d["data"]))}})

    def add_missing_sheets(self, org: str, job_id: str) -> None:
        """Re-index rows saved before the sheet name could be searched."""
        for d in list(self.rows.find(_live(org, job_id, **{"index.sheet": {"$exists": False}}), {"_id": 0, "row_id": 1, "data": 1, "review": 1})):
            row = {**_unpack(d["data"]), "review": json.loads(d["review"])}
            self.rows.update_one({"organization_id": org, "job_id": job_id, "row_id": d["row_id"]}, {"$set": {"index": index_of(row)}})

    def index(self, org: str, job_id: str) -> list[dict]:
        found = self.rows.find(_live(org, job_id), {"_id": 0, "index": 1, "order": 1})
        return [d["index"] for d in sorted(found, key=lambda d: d["order"])]

    def item_ids(self, org: str, job_id: str, **conditions) -> list[str]:
        return self.rows.distinct("item_id", _live(org, job_id, **conditions))

    def count(self, org: str, job_id: str, **conditions) -> int:
        return self.rows.count_documents(_live(org, job_id, **conditions))

    # ------------------------------------------------------------ write changes
    def save(self, org: str, job_id: str, job: dict) -> None:
        """Write the rows and items of a loaded slice that differ from `remember`; rows dropped from the slice are marked deleted."""
        key = {"organization_id": org, "job_id": job_id}
        before, versions = job["_before"], job["_versions"]
        now = {r["row_id"]: (_body_text(r), _text(r.get("review"))) for r in job["rows"]}
        changed = [r for r in job["rows"] if now[r["row_id"]] != before["rows"].get(r["row_id"])]
        removed = [row_id for row_id in before["rows"] if row_id not in now]
        self._check_versions(key, versions, [r["row_id"] for r in changed] + removed)
        within: dict[str, int] = {}
        order = {}
        for row in job["rows"]:
            n = within[row["item_id"]] = within.get(row["item_id"], -1) + 1
            order[row["row_id"]] = job["_positions"].get(row["item_id"], 0) * ORDER_STEP + n
        for row in changed:
            row_id = row["row_id"]
            body, review = now[row_id]
            values = {"item_id": row["item_id"], "order": order[row_id], "data": _pack(body), "review": review, "index": index_of(row), "deleted_at": None}
            if row_id in versions:
                done = self.rows.update_one({**key, "row_id": row_id, "version": versions[row_id]}, {"$set": values, "$inc": {"version": 1}})
                if not done.matched_count:
                    raise StaleRows()
            else:
                self.rows.update_one({**key, "row_id": row_id}, {"$set": {**values, "version": 1}}, upsert=True)
        if removed:
            self.rows.update_many({**key, "row_id": {"$in": removed}}, {"$set": {"deleted_at": time.time()}, "$inc": {"version": 1}})
        self._save_items(key, job)

    def _check_versions(self, key: dict, versions: dict, row_ids: list[str]) -> None:
        known = [row_id for row_id in row_ids if row_id in versions]
        current = {d["row_id"]: d["version"] for d in self.rows.find({**key, "row_id": {"$in": known}}, {"_id": 0, "row_id": 1, "version": 1})}
        if any(current.get(row_id) != versions[row_id] for row_id in known):
            raise StaleRows()

    def _save_items(self, key: dict, job: dict) -> None:
        before = job["_before"]["items"]
        for item in job["items"]:
            if _text(item) != before.get(item["item_id"]):
                self.items.update_one({**key, "item_id": item["item_id"]}, {"$set": {"data": _pack(_text(item))}})

    def set_review(self, org: str, job_id: str, row: dict) -> None:
        """Record the outcome of saving a row to GHG records. Applied even if the row changed meanwhile, so it is never saved twice."""
        self.rows.update_one({"organization_id": org, "job_id": job_id, "row_id": row["row_id"]},
                             {"$set": {"review": _text(row.get("review")), "index": index_of(row)}, "$inc": {"version": 1}})

    # ------------------------------------------------------------ permanent removal, only on an explicit action of the user
    def purge(self, org: str, job_id: str, row_ids: list[str], item_ids: list[str]) -> None:
        """Lines the reviewer chose to discard permanently."""
        key = {"organization_id": org, "job_id": job_id}
        self.rows.delete_many({**key, "row_id": {"$in": list(row_ids)}})
        self.items.delete_many({**key, "item_id": {"$in": list(item_ids)}})

    def delete(self, org: str, job_id: str) -> None:
        """The reviewer deleted the whole extraction."""
        for collection in (self.rows, self.items):
            collection.delete_many({"organization_id": org, "job_id": job_id})
