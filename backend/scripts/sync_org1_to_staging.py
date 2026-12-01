"""Copy local ORG1 data + shared settings to staging. Usage: python sync_org1_to_staging.py [dry|apply]"""
import asyncio, json, os, sys, time
from pathlib import Path

from bson import json_util
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReplaceOne

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
LO, SO = "9067d872-8a3a-4ed9-8494-e3ef04952f7c", "d8c2f91c-98ec-4d57-bdd7-285107493414"
OWNER = ["organization_id", "org_id", "customer_id"]
ALL_ORG = OWNER + ["customer_org_id", "supplier_org_id", "owner_org_id", "tenant_id"]
SKIP = {"users", "auth_sessions", "login_attempts", "password_resets", "notifications", "cron_runs", "organizations",
        "schema_migrations", "script_migrations", "catalog_sync_log", "catalog_sync_backup"}
MIRROR = ["esg_kpi_definitions", "kpi_framework_mappings", "esg_record_categories", "esg_frameworks", "esg_question_configs",
          "emission_factors", "emission_categories", "emission_configurations", "fuel_database", "scope3_ef", "scopes", "sectors",
          "gwp_config", "currency_conversion", "material_topics", "ocr_factor_sectors", "ce_compound_units", "ce_decision_tree_versions",
          "ce_decision_trees", "ce_formula_versions", "ce_formulas", "ce_input_field_mappings", "ce_properties",
          "ce_property_source_mappings", "ce_unit_conversions", "ce_variables"]
ORG_PROFILE = ["base_year", "city", "control_financial", "control_operational", "corporate_address", "country", "equity_share_reported_data_type",
               "general_description", "ghg_reduction_initiatives", "internal_performance_tracking", "mission", "org_boundaries",
               "org_boundaries_approach", "org_boundaries_equity_percentage", "organization_size", "other_information", "pincode",
               "process_description", "report_purpose", "reporting_frequency", "reporting_year_type", "state", "timezone",
               "uncertainty_assessment", "vision", "attachments", "person_responsible", "person_responsible_contact",
               "person_responsible_designation", "poc_designation", "poc_email", "poc_name", "poc_phone", "secondary_contact_email",
               "secondary_contact_name", "secondary_contact_phone", "approval_workflow_enabled", "multi_level_approval_enabled"]
KEYS = {"esg_question_configs": ("question_key",), "esg_frameworks": ("framework_id",), "ocr_factor_sectors": ("name", "sector"), "material_topics": ("topic_code", "framework")}
SUPPLIER_LINKED = ["vc_assignments", "vc_supplier_pcfs", "vc_caps", "vc_allocations"]


def owned(doc, org):
    own = [doc.get(f) for f in OWNER if doc.get(f)]
    return org in own if own else doc.get("customer_org_id") == org


def walk(v, rep):
    if isinstance(v, str):
        return rep.get(v, v)
    if isinstance(v, list):
        return [walk(x, rep) for x in v]
    if isinstance(v, dict):
        return {k: walk(x, rep) for k, x in v.items()}
    return v


def is_global(doc):
    return not any(doc.get(f) for f in ALL_ORG)


async def main(mode):
    L = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    S = AsyncIOMotorClient(os.environ["STAGING_MONGO_URL"])[os.environ["STAGING_DB_NAME"]]
    stamp = time.strftime("%Y%m%d_%H%M%S")
    bdir = Path(__file__).resolve().parents[1] / "backups" / f"staging_sync_{stamp}"
    apply = mode == "apply"
    if apply:
        bdir.mkdir(parents=True)

    def backup(name, docs):
        if apply and docs:
            (bdir / f"{name}.json").write_text(json_util.dumps(docs))

    lu = {u["id"]: u["email"].lower() async for u in L.users.find({"organization_id": LO}, {"id": 1, "email": 1})}
    su = {u["email"].lower(): u["id"] async for u in S.users.find({"organization_id": SO}, {"id": 1, "email": 1})}
    rep = {LO: SO, **{i: su[e] for i, e in lu.items() if e in su}}
    print("user id remap:", len(rep) - 1, "of", len(lu))

    names = [c for c in await L.list_collection_names() if c not in SKIP and not c.startswith("supplier_") and c not in MIRROR]
    kept_sup = {d["id"] async for d in L.vc_suppliers.find({"customer_id": LO, "demo": True}, {"id": 1})}
    only = tuple(sys.argv[2].split(",")) if len(sys.argv) > 2 else None
    if only:
        names = [c for c in names if c.startswith(only)]
    summary = []
    for c in sorted(names):
        docs = [d async for d in L[c].find({"$or": [{f: LO} for f in ALL_ORG]})]
        docs = [d for d in docs if owned(d, LO)]
        if c == "vc_suppliers":
            docs = [d for d in docs if d.get("demo")]
            kept_sup = {d["id"] for d in docs}
        if c in SUPPLIER_LINKED:
            docs = [d for d in docs if not d.get("supplier_id") or d["supplier_id"] in kept_sup]
        if not docs:
            continue
        old = [d async for d in S[c].find({"$or": [{f: SO} for f in ALL_ORG]})]
        old = [d for d in old if owned(d, SO)]
        summary.append((c, len(old), len(docs)))
        if apply:
            backup(c, old)
            if old:
                await S[c].delete_many({"_id": {"$in": [d["_id"] for d in old]}})
            new = [walk(d, rep) for d in docs]
            for i in range(0, len(new), 500):
                await S[c].bulk_write([ReplaceOne({"_id": d["_id"]}, d, upsert=True) for d in new[i:i + 500]])
    print("ORG1 data  (collection: staging removed -> local inserted)")
    for c, a, b in summary:
        print(f"  {c}: {a} -> {b}")

    if only:
        print("done", mode, "(only", only, ") backup:", bdir if apply else "-")
        return
    lo = await L.organizations.find_one({"id": LO})
    patch = {k: lo[k] for k in ORG_PROFILE if k in lo}
    so = await S.organizations.find_one({"id": SO})
    backup("organizations", [so])
    print("org profile fields to update:", len(patch))
    if apply:
        await S.organizations.update_one({"id": SO}, {"$set": patch})

    print("Shared settings (collection: add / update / delete)")
    for c in MIRROR:
        kf = KEYS.get(c, ("id",))
        key = lambda d: tuple(d.get(f) for f in kf)
        strip = lambda d: {k: v for k, v in d.items() if k != "_id"}
        ldocs = [d async for d in L[c].find({}) if is_global(d)]
        sdocs = [d async for d in S[c].find({}) if is_global(d)]
        ld, sd = {key(d): d for d in ldocs}, {key(d): d for d in sdocs}
        assert len(ld) == len(ldocs) and len(sd) == len(sdocs), f"{c}: key {kf} is not unique"
        add = [k for k in ld if k not in sd]
        upd = [k for k in ld if k in sd and strip(ld[k]) != strip(sd[k])]
        dele = [k for k in sd if k not in ld]
        if add or upd or dele:
            print(f"  {c}: +{len(add)} ~{len(upd)} -{len(dele)}")
        if apply and (add or upd or dele):
            backup(c, [sd[k] for k in upd + dele])
            if dele:
                await S[c].delete_many({"_id": {"$in": [sd[k]["_id"] for k in dele]}})
            ops = [ReplaceOne({"_id": sd[k]["_id"]}, strip(ld[k])) for k in upd]
            ops += [ReplaceOne({"_id": ld[k]["_id"]}, ld[k], upsert=True) for k in add]
            for n in range(0, len(ops), 500):
                await S[c].bulk_write(ops[n:n + 500])
    print("done", mode, "backup:", bdir if apply else "-")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "dry"))
