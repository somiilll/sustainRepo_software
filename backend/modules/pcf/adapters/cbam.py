"""Client for the CBAM add-on API. Forwards the caller's SustainRepo JWT (both add-ons share the secret).

Used to pull two kinds of factor into a PCF component:
- CBAM default value (Impl. Reg. 2025/2621) for a CN code and country of origin, in tCO2e/t = kgCO2e/kg.
- An installation's verified specific embedded emissions (SEE) from the CBAM operator side.
Values are copied onto the component as a snapshot so a PCF never changes silently when CBAM data does.
"""
import httpx

from ..core.config import settings


class CbamUnavailable(Exception):
    pass


async def _get(path: str, token: str, params: dict | None = None):
    if not settings.cbam_api_base:
        raise CbamUnavailable("CBAM integration is disabled (CBAM_API_BASE is empty).")
    try:
        async with httpx.AsyncClient(base_url=settings.cbam_api_base, timeout=8) as c:
            r = await c.get(f"/api/cbam{path}", params=params, headers={"Authorization": f"Bearer {token}"})
    except httpx.HTTPError as e:
        raise CbamUnavailable(f"CBAM add-on not reachable at {settings.cbam_api_base}: {e.__class__.__name__}") from e
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail", r.text)
        except ValueError:
            detail = r.text
        raise CbamUnavailable(f"CBAM add-on returned {r.status_code}: {detail}")
    return r.json()


async def status(token: str) -> dict:
    try:
        await _get("/reference/countries", token)
        return {"connected": True, "base": settings.cbam_api_base}
    except CbamUnavailable as e:
        return {"connected": False, "base": settings.cbam_api_base, "error": str(e)}


async def resolve_dv(token: str, cn: str, country: str | None) -> dict:
    """Default value for a CN code. Iron/steel, aluminium and hydrogen DVs are direct emissions only."""
    r = await _get("/reference/resolve", token, {"cn": cn, **({"country": country} if country else {})})
    dv = r.get("dv")
    if not dv:
        raise CbamUnavailable(r.get("dv_error") or f"No CBAM default value for CN {cn}")
    indirect_missing = dv.get("indirect") is None
    return {
        "cn": r.get("cn"), "sector": r.get("sector") or dv.get("sector"), "description": dv.get("description", ""),
        "country_table": dv.get("country_table"), "direct": dv.get("direct"), "indirect": dv.get("indirect"),
        "value": dv.get("total"), "route": dv.get("route"), "indirect_missing": indirect_missing,
    }


async def list_installations(token: str) -> list[dict]:
    rows = await _get("/installations", token)
    out = []
    for inst in rows:
        for p in inst.get("summary") or []:
            if p.get("see") is None or p.get("error"):
                continue
            out.append({"installation_id": inst["id"], "installation": inst["name"], "country": inst.get("country", ""),
                        "reporting_year": inst.get("reporting_year"), "verification_status": inst.get("verification_status"),
                        "process": p.get("name"), "cn_code": p.get("cn_code"), "see": p["see"]})
    return out
