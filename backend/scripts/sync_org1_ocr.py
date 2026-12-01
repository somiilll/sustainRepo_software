"""Replace staging Org1's OCR extraction data (collections keyed by `org`) with local ORG1's. Usage: dry|apply"""
import asyncio, os, sys, time
from pathlib import Path
from bson import json_util
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReplaceOne

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
LO, SO = "9067d872-8a3a-4ed9-8494-e3ef04952f7c", "d8c2f91c-98ec-4d57-bdd7-285107493414"


def walk(v):
    if isinstance(v, str):
        return SO if v == LO else v
    if isinstance(v, list):
        return [walk(x) for x in v]
    if isinstance(v, dict):
        return {k: walk(x) for k, x in v.items()}
    return v


async def main(mode):
    L = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    S = AsyncIOMotorClient(os.environ["STAGING_MONGO_URL"])[os.environ["STAGING_DB_NAME"]]
    bdir = Path(__file__).resolve().parents[1] / "backups" / f"staging_ocr_{time.strftime('%Y%m%d_%H%M%S')}"
    names = [c for c in await L.list_collection_names() if c.startswith("ocr_ext_") and not c.startswith("ocr_ext_results.")]
    for c in names + ["ocr_ext_results.files"]:
        docs = await L[c].find({"org": LO}).to_list(50000)
        old = await S[c].find({"org": SO}).to_list(50000)
        print(f"  {c}: staging {len(old)} -> local {len(docs)}")
        if mode != "apply":
            continue
        bdir.mkdir(parents=True, exist_ok=True)
        (bdir / f"{c}.json").write_text(json_util.dumps(old))
        if c == "ocr_ext_results.files":
            await S["ocr_ext_results.chunks"].delete_many({"files_id": {"$in": [d["_id"] for d in old]}})
            ch = await L["ocr_ext_results.chunks"].find({"files_id": {"$in": [d["_id"] for d in docs]}}).to_list(5000)
            if ch:
                await S["ocr_ext_results.chunks"].bulk_write([ReplaceOne({"_id": x["_id"]}, x, upsert=True) for x in ch])
            print("    chunks copied:", len(ch))
        if old:
            await S[c].delete_many({"_id": {"$in": [d["_id"] for d in old]}})
        for i in range(0, len(docs), 500):
            await S[c].bulk_write([ReplaceOne({"_id": d["_id"]}, walk(d), upsert=True) for d in docs[i:i + 500]])
    print("done", mode, bdir if mode == "apply" else "")


asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "dry"))
