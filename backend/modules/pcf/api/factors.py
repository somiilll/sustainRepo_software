"""Factor lookup (built-in library + the org's custom factors) and org methodology settings."""
from ..core import db
from ..reference.ef_library import DEFAULT_EOL_MIX, builtin, builtin_by_id

DEFAULT_SETTINGS = {
    "cut_off_pct": 1.0,          # ISO 14067 6.3.4.3: flag lines below this share of the total
    "gwp_set": "IPCC AR6 GWP100",
    "eol_mix": DEFAULT_EOL_MIX,
    "company_name": "Org1",
    "company_id": "urn:sustainrepo:org1",
}


async def custom_factors(org_id: str) -> list[dict]:
    return await db.list_docs("factors", org_id, sort="name")


async def all_factors(org_id: str) -> list[dict]:
    return list(builtin()) + [{**f, "builtin": False} for f in await custom_factors(org_id)]


async def lookup_for(org_id: str):
    custom = {f["id"]: f for f in await custom_factors(org_id)}
    base = builtin_by_id()

    def lookup(ef_id: str):
        return custom.get(ef_id) or base.get(ef_id)

    return lookup


async def get_settings(org_id: str) -> dict:
    doc = await db.col("settings").find_one({"org_id": org_id, "id": "methodology"})
    return {**DEFAULT_SETTINGS, **((doc or {}).get("data") or {})}


async def save_settings(org_id: str, data: dict, user: str) -> dict:
    cur = await get_settings(org_id)
    new = {**cur, **{k: v for k, v in data.items() if k in DEFAULT_SETTINGS}}
    co = float(new["cut_off_pct"])
    if not 0 <= co <= 5:
        raise ValueError("Cut-off must be between 0 and 5 %")
    for cls, mix in new["eol_mix"].items():
        if abs(sum(float(v) for v in mix.values()) - 1) > 0.001:
            raise ValueError(f"End-of-life shares for {cls} must add up to 100 %")
    await db.col("settings").update_one({"org_id": org_id, "id": "methodology"}, {"$set": {"data": new, "updated_at": db.now()}}, upsert=True)
    await db.audit(org_id, user, "settings", "methodology", "update", cur, new)
    return new
