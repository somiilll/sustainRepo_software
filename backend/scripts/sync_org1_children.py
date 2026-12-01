"""Copy ORG1-linked child docs that carry no organization field (e.g. ce_calculation_audit_logs). Usage: dry|apply"""
import asyncio, os, sys
from pathlib import Path
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReplaceOne
sys.path.insert(0, str(Path(__file__).parent))
import sync_org1_to_staging as base  # noqa: E402  (module guard below keeps main() from running)

LO, SO, ALL_ORG, SKIP, MIRROR, walk = base.LO, base.SO, base.ALL_ORG, base.SKIP, base.MIRROR, base.walk
LINK_SUFFIX = ("_id", "_ids")


async def main(mode):
    L = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    S = AsyncIOMotorClient(os.environ["STAGING_MONGO_URL"])[os.environ["STAGING_DB_NAME"]]
    names = [c for c in await L.list_collection_names() if c not in SKIP and c not in MIRROR and not c.startswith("supplier_")]
    ids = set()
    for c in names:
        async for d in S[c].find({"$or": [{f: SO} for f in ALL_ORG]}, {"id": 1}):
            if d.get("id"):
                ids.add(d["id"])
    ids = list(ids)
    print("known ORG1 ids on staging:", len(ids))
    total = 0
    for c in sorted(names):
        sample = await L[c].find({}).limit(30).to_list(30)
        fields = {k for d in sample for k in d if k.endswith(LINK_SUFFIX) and k not in ALL_ORG and k not in ("created_by", "updated_by")}
        if not fields:
            continue
        noorg = {f: {"$in": [None, ""]} for f in ALL_ORG}
        q = {"$and": [{"$or": [{f: {"$in": ids}} for f in fields]}, {"$and": [{"$or": [{f: {"$exists": False}}, {f: None}, {f: ""}]} for f in ALL_ORG]}]}
        docs = await L[c].find(q).to_list(20000)
        if not docs:
            continue
        have = await S[c].count_documents({"_id": {"$in": [d["_id"] for d in docs]}})
        print(f"  {c}: local candidates={len(docs)} already on staging={have} via {sorted(fields & {k for d in docs for k in d})}")
        total += len(docs) - have
        if mode == "apply":
            rep = {LO: SO}
            await S[c].bulk_write([ReplaceOne({"_id": d["_id"]}, walk(d, rep), upsert=True) for d in docs])
    print("missing before run:", total, mode)


asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "dry"))
