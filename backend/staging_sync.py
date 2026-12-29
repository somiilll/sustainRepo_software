"""One-off: copy local ORG1 CBAM + GRI data into staging Org1 (org id remapped). Backs up what it replaces. Run with --apply to write."""
import asyncio, os, sys, json, datetime
from dotenv import load_dotenv
from bson import json_util
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv("/app/backend/.env")
L_ORG = "9067d872-8a3a-4ed9-8494-e3ef04952f7c"
S_ORG = "d8c2f91c-98ec-4d57-bdd7-285107493414"
CBAM = ["cbam_audit", "cbam_certificates", "cbam_import_lines", "cbam_installations", "cbam_org_meta", "cbam_scenarios", "cbam_settings",
        "cbam_shipments", "cbam_supplier_requests", "cbam_tokens", "cbam_verifications"]
GRI = ["gri_report_versions", "gri_omissions", "gri_report_version_counters"]
APPLY = "--apply" in sys.argv


def remap(o):
    if isinstance(o, str):
        return o.replace(L_ORG, S_ORG)
    if isinstance(o, list):
        return [remap(x) for x in o]
    if isinstance(o, dict):
        return {k: remap(v) for k, v in o.items()}
    return o


async def main():
    loc = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    st = AsyncIOMotorClient(os.environ["STAGING_MONGO_URL"], serverSelectionTimeoutMS=20000)[os.environ["STAGING_DB_NAME"]]
    ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup, plan = {}, []
    org_q = lambda o: {"$or": [{"org_id": o}, {"organization_id": o}]}
    for c in CBAM + GRI:
        old = [d async for d in st[c].find(org_q(S_ORG))]
        new = [d async for d in loc[c].find(org_q(L_ORG))]
        backup[c] = old
        plan.append((c, len(old), len(new), new))
    fac_local = [d async for d in loc.facilities.find(org_q(L_ORG))]
    have = {d["id"] async for d in st.facilities.find({"id": {"$in": [f["id"] for f in fac_local]}}, {"id": 1})}
    fac_new = [f for f in fac_local if f["id"] not in have]
    for c, o, n, _ in plan:
        print(f"{c:30s} staging has {o:4d} -> will hold {n:4d}")
    print("facilities to add to staging:", [f.get("name") for f in fac_new])
    if not APPLY:
        return
    path = f"/app/memory/staging_backup/org1_before_sync_{ts}.json"
    open(path, "w").write(json_util.dumps(backup))
    print("backup written", path)
    for c, o, n, docs in plan:
        await st[c].delete_many(org_q(S_ORG))
        out = []
        for d in docs:
            d = remap({k: v for k, v in d.items() if k != "_id"})
            out.append(d)
        if out:
            await st[c].insert_many(out)
    if fac_new:
        await st.facilities.insert_many([remap({k: v for k, v in f.items() if k != "_id"}) for f in fac_new])
    for c, *_ in plan:
        print("after", c, await st[c].count_documents(org_q(S_ORG)))

asyncio.run(main())
