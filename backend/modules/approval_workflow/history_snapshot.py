"""Fill in approval-history snapshots that were stored thin or whose record has since been deleted."""
from typing import List

from shared.database.mongo import db
from shared.helpers.uploaded_files import extract_uploaded_file_ids

ESG_SECTIONS = ("environment", "social", "governance")
ESG_FILL_KEYS = ("category_id", "sub_subcategory", "field_definitions", "source_of_information", "notes", "evidence_files")


async def _hydrate_emission_deletes(requests: List[dict]) -> None:
    for req in requests:
        snap = req.get("entity_snapshot") or {}
        if req.get("entity_type") != "emission_record" or req.get("request_type") != "delete" or "dynamic_field_values" in snap:
            continue
        source = await db.emission_records.find_one({"id": req.get("entity_id")}, {"_id": 0})
        if not source:
            prior = await db.approval_requests.find(
                {"entity_id": req.get("entity_id"), "entity_type": "emission_record", "request_type": {"$ne": "delete"},
                 "status": "approved", "entity_snapshot.dynamic_field_values": {"$exists": True}},
                {"_id": 0, "entity_snapshot": 1},
            ).sort("submitted_at", -1).to_list(1)
            source = prior[0]["entity_snapshot"] if prior else None
        if source:
            merged = {**source, **{k: v for k, v in snap.items() if v is not None}}
            if not merged.get("facility_name") and merged.get("facility_id"):
                facility = await db.facilities.find_one({"id": merged["facility_id"]}, {"_id": 0, "name": 1})
                merged["facility_name"] = (facility or {}).get("name")
            req["entity_snapshot"] = merged


async def _hydrate_esg(requests: List[dict]) -> None:
    wanted = {}
    for req in requests:
        snap = req.get("entity_snapshot") or {}
        section = req.get("entity_subtype")
        if req.get("entity_type") == "esg_record" and section in ESG_SECTIONS and any(k not in snap for k in ESG_FILL_KEYS if k != "field_definitions"):
            wanted.setdefault(section, set()).add(req.get("entity_id"))
    sources = {}
    for section, ids in wanted.items():
        for rec in await db[f"{section}_records"].find({"id": {"$in": list(ids)}}, {"_id": 0}).to_list(len(ids)):
            sources[(section, rec["id"])] = rec
        missing = [i for i in ids if (section, i) not in sources]
        if missing:
            versions = await db[f"{section}_record_versions"].find(
                {"record_id": {"$in": missing}}, {"_id": 0, "record_id": 1, "version": 1, "snapshot": 1}).sort("version", 1).to_list(5000)
            for v in versions:
                if isinstance(v.get("snapshot"), dict):
                    sources[(section, v["record_id"])] = v["snapshot"]
    for req in requests:
        source = sources.get((req.get("entity_subtype"), req.get("entity_id")))
        if not source:
            continue
        snap = dict(req.get("entity_snapshot") or {})
        for key in ESG_FILL_KEYS:
            if key not in snap and source.get(key) is not None:
                snap[key] = source[key]
        req["entity_snapshot"] = snap


async def _flag_removed_emission_evidence(requests: List[dict]) -> None:
    ghg = [r for r in requests if r.get("entity_type") == "emission_record"]
    ids = {i for r in ghg for f in (r.get("entity_snapshot") or {}).get("evidence_files") or [] for i in extract_uploaded_file_ids(f)}
    if not ids:
        return
    existing = {d["id"] for d in await db.uploaded_files.find({"id": {"$in": list(ids)}}, {"_id": 0, "id": 1}).to_list(len(ids))}
    for r in ghg:
        for f in (r.get("entity_snapshot") or {}).get("evidence_files") or []:
            f_ids = extract_uploaded_file_ids(f)
            if isinstance(f, dict) and f_ids and not (f_ids & existing):
                f["file_removed"] = True


async def hydrate_history_snapshots(requests: List[dict]) -> None:
    await _hydrate_emission_deletes(requests)
    await _hydrate_esg(requests)
    await _flag_removed_emission_evidence(requests)
