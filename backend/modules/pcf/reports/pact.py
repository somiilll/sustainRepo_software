"""PACT Pathfinder ProductFootprint (Technical Specifications v2.x data model).

PACT footprints are cradle-to-gate and per declared unit (kilogram for discrete products, with
unitaryProductAmount = net mass of one piece). Use, distribution and end-of-life are never included here,
even when the product's own boundary is cradle-to-grave. Decimals are strings, as the spec requires.
"""
import json
import uuid
from datetime import datetime, timezone

from ..reference.geo import norm_country

ISO2 = {
    "India": "IN", "Bangladesh": "BD", "Sri Lanka": "LK", "Pakistan": "PK", "Nepal": "NP", "China": "CN", "Japan": "JP",
    "South Korea": "KR", "Taiwan": "TW", "Viet Nam": "VN", "Thailand": "TH", "Malaysia": "MY", "Indonesia": "ID", "Singapore": "SG",
    "Philippines": "PH", "Germany": "DE", "France": "FR", "Italy": "IT", "Spain": "ES", "Poland": "PL", "Netherlands": "NL",
    "Belgium": "BE", "Austria": "AT", "Czechia": "CZ", "Sweden": "SE", "Finland": "FI", "Denmark": "DK", "Portugal": "PT",
    "Romania": "RO", "Hungary": "HU", "Türkiye": "TR", "Ukraine": "UA", "Switzerland": "CH", "United Kingdom": "GB", "Ireland": "IE",
    "Norway": "NO", "United States": "US", "Canada": "CA", "Mexico": "MX", "Brazil": "BR", "Argentina": "AR", "Chile": "CL",
    "South Africa": "ZA", "Egypt": "EG", "Morocco": "MA", "Saudi Arabia": "SA", "United Arab Emirates": "AE", "Australia": "AU",
}
SPEC_VERSION = "2.3.0"


class PactError(ValueError):
    pass


def _d(x: float, nd: int = 6) -> str:
    s = f"{x:.{nd}f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def build(p: dict, r: dict, st: dict) -> dict:
    gate = r["gate_total"]
    if gate <= 0:
        raise PactError("Add materials and manufacturing data before exporting a PACT footprint")
    mass = float(r["unit_weight_kg"] or 0)
    if mass <= 0:
        raise PactError("Set the product weight – PACT footprints are expressed per kilogram")
    gate_lines = [l for l in r["lines"] if l["section"] in ("components", "manufacturing")]
    removals = sum(l["biogenic_removal"] for l in gate_lines)
    bio_em = sum(l["biogenic_emission"] for l in gate_lines)
    aircraft = sum(l["aircraft"] for l in gate_lines)
    packaging = next((s["co2e"] for s in r["stages"] if s["key"] == "packaging"), 0.0)
    per = 1 / mass  # per piece -> per kg
    year = int(p.get("reference_year") or 2026)
    dqr = r.get("dqr") or {}
    country = norm_country(p.get("manufacturing_location"))
    sources = sorted({(l["ef"] or {}).get("source") or "" for l in gate_lines if l["ef"] and not l["primary"]} - {""})
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    pcf = {
        "declaredUnit": "kilogram",
        "unitaryProductAmount": _d(mass),
        "pCfExcludingBiogenic": _d(gate * per),
        "pCfIncludingBiogenic": _d((gate - removals + bio_em) * per),
        "fossilGhgEmissions": _d(gate * per),
        "fossilCarbonContent": "0",
        "biogenicCarbonContent": _d(removals * 12 / 44 * per),
        "dLucGhgEmissions": "0",
        "landManagementGhgEmissions": "0",
        "otherBiogenicGhgEmissions": "0",
        "iLucGhgEmissions": "0",
        "biogenicCarbonWithdrawal": _d(-removals * per),
        "aircraftGhgEmissions": _d(aircraft * per),
        "characterizationFactors": "AR6",
        "ipccCharacterizationFactorsSources": ["AR6"],
        "crossSectoralStandardsUsed": ["ISO Standard 14067"],
        "productOrSectorSpecificRules": ([{"operator": "Other", "ruleNames": [p["pcr"]], "otherOperatorName": "PCR"}] if p.get("pcr") else []),
        "boundaryProcessesDescription": ("Cradle-to-gate: raw material and component production incl. production scrap, inbound "
                                         "transport, manufacturing energy, process emissions, water and site waste, packaging. "
                                         f"Allocation: {p.get('allocation_method') or 'none required'}. Recycling: cut-off approach."),
        "referencePeriodStart": f"{year}-01-01T00:00:00Z",
        "referencePeriodEnd": f"{year + 1}-01-01T00:00:00Z",
        "exemptedEmissionsPercent": 0,
        "exemptedEmissionsDescription": "",
        "packagingEmissionsIncluded": packaging > 0,
        "packagingGhgEmissions": _d(packaging * per) if packaging > 0 else None,
        "primaryDataShare": round(r["primary_data_share"] * 100, 1),
        "dqi": {"coveragePercent": 100, "technologicalDQR": dqr.get("te", 3), "temporalDQR": dqr.get("ti", 3),
                "geographicalDQR": dqr.get("ge", 3), "completenessDQR": 2, "reliabilityDQR": 2 if dqr.get("te", 3) < 2.5 else 3},
        "secondaryEmissionFactorSources": [{"name": s[:120], "version": "see report"} for s in sources[:10]],
    }
    if country in ISO2:
        pcf["geographyCountry"] = ISO2[country]
    else:
        pcf["geographyRegionOrSubregion"] = "World"
    pcf = {k: v for k, v in pcf.items() if v is not None}
    return {
        "id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"sustainrepo:{p['org_id']}:{p['id']}:{p.get('version_no') or 0}")),
        "specVersion": SPEC_VERSION,
        "version": int(p.get("version_no") or 0) + 1,
        "created": (p.get("created_at") or now).replace("+00:00", "Z"),
        "updated": now,
        "status": "Active",
        "validityPeriodStart": f"{year}-01-01T00:00:00Z",
        "companyName": st.get("company_name") or p["org_id"],
        "companyIds": [st.get("company_id") or f"urn:sustainrepo:{p['org_id']}"],
        "productDescription": p.get("description") or p["name"],
        "productIds": [f"urn:sustainrepo:product:{p.get('sku') or p['id']}"],
        "productCategoryCpc": str(p.get("cpc_code") or "0"),
        "productNameCompany": p["name"],
        "comment": ("Calculated in SustainRepo PCF (ISO 14067). Per kilogram of product; "
                    f"one piece = {_d(mass)} kg. Status: {p.get('status', 'Draft')}."),
        "pcf": pcf,
    }


def dumps(body: dict) -> str:
    return json.dumps(body, ensure_ascii=False, indent=2)
