"""Rule-based topic suggestions (no AI). Every suggestion carries the reasons that produced it.

Sources, in order of strength:
1. GRI Sector Standards 11 (oil & gas), 12 (coal), 13 (agriculture, aquaculture & fishing) and 14 (mining): their full list of
   *likely material topics*, read from the standards themselves and mapped to GRI topic standards.
2. SustainRepo's own indicative profiles for other sectors (below) - a judgement call, NOT published guidance.
3. Organisation signals (GHG split, headcount, suppliers, facilities, countries).
Either way the assessment must be validated with stakeholders - these rules only save the blank-page problem.
"""
from __future__ import annotations

from . import gri_catalog as gri

SECTOR_STANDARD = {"oil_gas": "11", "coal": "12", "agriculture": "13", "mining": "14"}

# sector -> sub-sectors. `extra` topics get added points for that sub-sector; `standard` switches to another GRI sector standard.
# (The sub-sector lists and extras are SustainRepo's own judgement, not published guidance.)
SUBSECTORS: dict[str, list[dict]] = {
    "steel_metals": [{"key": "iron_steel", "label": "Iron & steel", "extra": ["305", "303", "306", "403"]},
                     {"key": "aluminium", "label": "Aluminium", "extra": ["302", "305", "306"]},
                     {"key": "non_ferrous", "label": "Other non-ferrous metals", "extra": ["303", "306", "413"]},
                     {"key": "foundries", "label": "Foundries & metal products", "extra": ["403", "306", "302"]}],
    "mining": [{"key": "metal_ores", "label": "Metal ores & minerals", "extra": []},
               {"key": "coal_mining", "label": "Coal mining", "standard": "12", "extra": []},
               {"key": "quarrying", "label": "Quarrying & industrial minerals", "extra": ["413", "304"]}],
    "oil_gas": [{"key": "upstream", "label": "Exploration & production", "extra": []}, {"key": "midstream", "label": "Pipelines & midstream", "extra": ["416"]},
                {"key": "refining", "label": "Refining & marketing", "extra": ["416", "403"]}],
    "coal": [{"key": "coal_surface", "label": "Surface & underground mining", "extra": []}, {"key": "coal_handling", "label": "Washing, handling & trading", "extra": ["305"]}],
    "agriculture": [{"key": "crops", "label": "Crops & plantations", "extra": ["301", "303"]}, {"key": "livestock", "label": "Livestock & dairy", "extra": ["306", "305"]},
                    {"key": "aquaculture", "label": "Aquaculture & fishing", "extra": ["304", "416"]}],
    "chemicals": [{"key": "basic", "label": "Basic & petrochemicals", "extra": ["305", "403"]}, {"key": "specialty", "label": "Specialty chemicals", "extra": ["416", "417"]},
                  {"key": "fertiliser", "label": "Fertilisers & agrochemicals", "extra": ["303", "416"]}, {"key": "paints", "label": "Paints & coatings", "extra": ["417"]}],
    "cement": [{"key": "cement", "label": "Cement", "extra": ["305", "302"]}, {"key": "concrete", "label": "Concrete & aggregates", "extra": ["303", "413"]}, {"key": "ceramics", "label": "Ceramics & glass", "extra": ["302"]}],
    "power_utilities": [{"key": "thermal", "label": "Thermal power", "extra": ["305", "303", "306"]}, {"key": "renewables", "label": "Renewable power", "extra": ["304", "413"]},
                        {"key": "td", "label": "Transmission & distribution", "extra": ["403", "416"]}, {"key": "water", "label": "Water utilities", "extra": ["303", "416"]}],
    "automotive": [{"key": "oem", "label": "Vehicle manufacturers (OEM)", "extra": ["416", "305"]}, {"key": "components", "label": "Auto components", "extra": ["414", "403"]},
                   {"key": "engineering", "label": "Engineering & capital goods", "extra": ["416", "403"]}],
    "textiles": [{"key": "spinning", "label": "Spinning & weaving", "extra": ["303", "302"]}, {"key": "garments", "label": "Garments", "extra": ["409", "408", "414"]},
                 {"key": "home", "label": "Home textiles", "extra": ["303", "306"]}],
    "fmcg_food": [{"key": "packaged", "label": "Packaged food", "extra": ["416", "417"]}, {"key": "beverages", "label": "Beverages", "extra": ["303", "306"]},
                  {"key": "personal_care", "label": "Personal & home care", "extra": ["301", "417"]}, {"key": "dairy", "label": "Dairy & agri-processing", "extra": ["303", "306"]}],
    "pharma_healthcare": [{"key": "pharma", "label": "Pharma manufacturing", "extra": ["306", "303"]}, {"key": "hospitals", "label": "Hospitals & care", "extra": ["403", "418"]},
                          {"key": "diagnostics", "label": "Diagnostics & devices", "extra": ["416"]}],
    "it_services": [{"key": "software", "label": "Software & IT services", "extra": ["404"]}, {"key": "bpo", "label": "BPO / outsourcing", "extra": ["402", "404"]},
                    {"key": "telecom", "label": "Telecom & data centres", "extra": ["302", "305", "418"]}],
    "banking_finance": [{"key": "banks", "label": "Banks", "extra": ["205", "418"]}, {"key": "nbfc", "label": "NBFC & lending", "extra": ["417", "418"]},
                        {"key": "insurance", "label": "Insurance", "extra": ["417", "418"]}, {"key": "asset_mgmt", "label": "Asset management", "extra": ["415"]}],
    "construction_infra": [{"key": "real_estate", "label": "Real estate", "extra": ["302", "416"]}, {"key": "epc", "label": "Infrastructure & EPC", "extra": ["403", "413"]},
                           {"key": "building_products", "label": "Building products", "extra": ["301", "306"]}],
    "logistics": [{"key": "road_rail", "label": "Road & rail", "extra": ["305", "403"]}, {"key": "ports_shipping", "label": "Ports & shipping", "extra": ["304", "306"]},
                  {"key": "aviation", "label": "Aviation", "extra": ["305"]}, {"key": "warehousing", "label": "Warehousing", "extra": ["403", "302"]}],
    "retail": [{"key": "retail", "label": "Retail & e-commerce", "extra": ["301", "306"]}, {"key": "hospitality", "label": "Hospitality & travel", "extra": ["303", "306"]},
               {"key": "consumer_services", "label": "Consumer services", "extra": ["404"]}],
    "paper_packaging": [{"key": "paper_pulp", "label": "Paper & pulp", "extra": ["303", "302", "301"]}, {"key": "packaging", "label": "Packaging", "extra": ["306", "301"]},
                        {"key": "wood_products", "label": "Wood & forest products", "extra": ["304", "301"]}],
    "plastics_rubber": [{"key": "plastics", "label": "Plastics & polymers", "extra": ["306", "301"]}, {"key": "rubber_tyres", "label": "Rubber & tyres", "extra": ["305", "403"]},
                        {"key": "glass_other", "label": "Glass & other materials", "extra": ["302"]}],
    "electronics": [{"key": "semiconductors", "label": "Semiconductors", "extra": ["303", "302", "306"]}, {"key": "devices", "label": "Consumer electronics & devices", "extra": ["416", "308"]},
                    {"key": "electrical", "label": "Electrical equipment", "extra": ["416", "301"]}],
    "clean_energy_equipment": [{"key": "solar", "label": "Solar equipment", "extra": ["301", "308"]}, {"key": "wind", "label": "Wind equipment", "extra": ["301", "304"]},
                               {"key": "batteries", "label": "Batteries & storage", "extra": ["306", "403", "308"]}],
    "waste_recycling": [{"key": "waste_mgmt", "label": "Waste management & disposal", "extra": ["306", "403", "413"]}, {"key": "recycling", "label": "Recycling & recovery", "extra": ["301", "403"]},
                        {"key": "environmental_services", "label": "Environmental services", "extra": ["413"]}],
    "gems_jewellery": [{"key": "jewellery", "label": "Jewellery manufacturing & retail", "extra": ["308", "414"]}, {"key": "diamonds", "label": "Diamonds & gemstones", "extra": ["409", "414"]}],
    "media_entertainment": [{"key": "media", "label": "Media & publishing", "extra": ["417", "418"]}, {"key": "entertainment", "label": "Entertainment & gaming", "extra": ["418", "417"]},
                            {"key": "advertising", "label": "Advertising & marketing", "extra": ["417"]}],
    "education": [{"key": "schools", "label": "Schools & universities", "extra": ["405", "418"]}, {"key": "edtech", "label": "Education technology & training", "extra": ["418", "404"]}],
    "defence_aerospace": [{"key": "aerospace", "label": "Aerospace", "extra": ["305", "416"]}, {"key": "defence", "label": "Defence equipment", "extra": ["205", "410", "416"]}],
}

BASELINE = ["201", "205", "302", "305", "401", "403", "405"]  # relevant to almost every organisation

# sector -> {label, source, core: [...], common: [...]}  (family keys from gri_catalog)
SECTORS: dict[str, dict] = {
    "steel_metals": {"label": "Steel & metals", "source": "SustainRepo sector profile",
                     "core": ["305", "302", "303", "306", "403", "301", "304"], "common": ["413", "408", "409", "407", "308", "414", "206", "416"]},
    "mining": {"label": "Mining", "source": "GRI 14",
               "core": ["305", "302", "303", "304", "306", "403", "413", "411"], "common": ["401", "406", "407", "408", "409", "410", "203", "205", "207", "415", "206"]},
    "oil_gas": {"label": "Oil & gas", "source": "GRI 11",
                "core": ["305", "302", "303", "304", "306", "403", "413"], "common": ["401", "406", "407", "408", "409", "410", "411", "203", "207", "415", "206"]},
    "coal": {"label": "Coal", "source": "GRI 12",
             "core": ["305", "302", "303", "304", "306", "403", "413", "411"], "common": ["401", "406", "407", "408", "409", "410", "203", "207", "415", "206"]},
    "agriculture": {"label": "Agriculture, aquaculture & fishing", "source": "GRI 13",
                    "core": ["301", "303", "304", "305", "306", "403", "408", "409", "413"], "common": ["407", "411", "414", "416", "417", "202", "203", "308"]},
    "chemicals": {"label": "Chemicals", "source": "SustainRepo sector profile",
                  "core": ["305", "302", "303", "306", "403", "416", "301"], "common": ["308", "413", "414", "417", "206"]},
    "cement": {"label": "Cement & building materials", "source": "SustainRepo sector profile",
               "core": ["305", "302", "303", "306", "403", "301", "304"], "common": ["413", "308", "414", "409", "408"]},
    "power_utilities": {"label": "Power & utilities", "source": "SustainRepo sector profile",
                        "core": ["305", "302", "303", "304", "306", "403", "413"], "common": ["411", "203", "416", "418", "206"]},
    "automotive": {"label": "Automotive & engineering", "source": "SustainRepo sector profile",
                   "core": ["305", "302", "301", "306", "403", "416", "414"], "common": ["303", "308", "408", "409", "417", "206"]},
    "textiles": {"label": "Textiles & apparel", "source": "SustainRepo sector profile",
                 "core": ["303", "306", "403", "408", "409", "414", "308", "407"], "common": ["301", "302", "305", "202", "406", "417"]},
    "fmcg_food": {"label": "FMCG & food", "source": "SustainRepo sector profile",
                  "core": ["301", "303", "306", "416", "417", "308", "414"], "common": ["302", "305", "408", "409", "204", "418"]},
    "pharma_healthcare": {"label": "Pharma & healthcare", "source": "SustainRepo sector profile",
                          "core": ["416", "417", "418", "306", "303", "205", "206"], "common": ["302", "305", "403", "404", "414"]},
    "it_services": {"label": "IT & business services", "source": "SustainRepo sector profile",
                    "core": ["404", "405", "406", "418", "402"], "common": ["302", "305", "202", "205", "207"]},
    "banking_finance": {"label": "Banking & financial services", "source": "SustainRepo sector profile",
                        "core": ["205", "206", "418", "404", "405", "406", "415"], "common": ["203", "207", "417", "202"]},
    "construction_infra": {"label": "Construction & infrastructure", "source": "SustainRepo sector profile",
                           "core": ["403", "305", "302", "306", "303", "413", "409", "408"], "common": ["301", "304", "411", "414", "203", "206"]},
    "logistics": {"label": "Logistics & transport", "source": "SustainRepo sector profile",
                  "core": ["305", "302", "403", "404", "416"], "common": ["306", "413", "409", "414", "418"]},
    "retail": {"label": "Retail & consumer services", "source": "SustainRepo sector profile",
               "core": ["401", "404", "405", "416", "417", "418", "414"], "common": ["302", "305", "306", "204", "308", "409"]},
    "paper_packaging": {"label": "Paper, packaging & forest products", "source": "SustainRepo sector profile",
                        "core": ["303", "302", "305", "301", "306", "304", "403"], "common": ["308", "413", "409", "408", "414"]},
    "plastics_rubber": {"label": "Plastics, rubber & glass", "source": "SustainRepo sector profile",
                        "core": ["305", "302", "306", "301", "403", "416"], "common": ["303", "308", "414", "417", "206"]},
    "electronics": {"label": "Electronics & electrical equipment", "source": "SustainRepo sector profile",
                    "core": ["302", "305", "306", "301", "416", "308", "414"], "common": ["303", "403", "408", "409", "418", "205"]},
    "clean_energy_equipment": {"label": "Clean-energy equipment & batteries", "source": "SustainRepo sector profile",
                               "core": ["301", "306", "403", "308", "414", "305", "302"], "common": ["303", "304", "409", "408", "416", "413"]},
    "waste_recycling": {"label": "Waste, recycling & environmental services", "source": "SustainRepo sector profile",
                        "core": ["306", "403", "305", "413", "303", "301"], "common": ["205", "416", "304", "404", "206"]},
    "gems_jewellery": {"label": "Gems & jewellery", "source": "SustainRepo sector profile",
                       "core": ["308", "414", "409", "408", "205", "301"], "common": ["406", "407", "417", "403", "305"]},
    "media_entertainment": {"label": "Media, entertainment & advertising", "source": "SustainRepo sector profile",
                            "core": ["417", "418", "405", "406", "404", "401"], "common": ["205", "415", "302", "305", "202"]},
    "education": {"label": "Education & training", "source": "SustainRepo sector profile",
                  "core": ["404", "405", "406", "418", "401", "403"], "common": ["203", "413", "205", "302", "305"]},
    "defence_aerospace": {"label": "Defence & aerospace", "source": "SustainRepo sector profile",
                          "core": ["205", "206", "416", "305", "302", "403", "308"], "common": ["414", "410", "415", "301", "306", "207"]},
}


GRI_SECTOR_LABEL = {"mining": "Mining", "oil_gas": "Oil & gas", "coal": "Coal", "agriculture": "Agriculture, aquaculture & fishing"}


def sectors() -> list[dict]:
    out = [{"key": k, "label": v["label"], "source": v["source"], "subsectors": [{"key": x["key"], "label": x["label"]} for x in SUBSECTORS.get(k, [])]} for k, v in SECTORS.items()]
    for k, label in GRI_SECTOR_LABEL.items():
        if all(o["key"] != k for o in out):
            out.append({"key": k, "label": label, "source": f"GRI {SECTOR_STANDARD[k]}", "subsectors": [{"key": x["key"], "label": x["label"]} for x in SUBSECTORS.get(k, [])]})
    return sorted(out, key=lambda o: o["label"])


def valid_sector(sector: str | None, subsector: str | None) -> bool:
    keys = {s["key"]: s for s in sectors()}
    if sector not in keys:
        return False
    subs = keys[sector]["subsectors"]
    return not subs or subsector in {x["key"] for x in subs}


def sector_label(key: str | None) -> str:
    return (SECTORS.get(key or "") or {}).get("label", "your sector")


def suggest(sector: str | None, profile: dict | None = None, subsector: str | None = None) -> list[dict]:
    """Return [{family, score, level, reasons[]}] ordered by score. `profile` keys (all optional):
    employees, scope1_tco2e, scope2_tco2e, scope3_tco2e, suppliers, countries, facility_types[]."""
    profile = profile or {}
    acc: dict[str, dict] = {}

    def add(fam: str, pts: int, why: str, src: str = "signal"):
        e = acc.setdefault(fam, {"family": fam, "score": 0, "reasons": [], "sources": []})
        e["score"] += pts
        e["reasons"].append(why)
        if src not in e["sources"]:
            e["sources"].append(src)

    for fam in BASELINE:
        add(fam, 1, "Applies to most organisations", "baseline")
    sub = next((x for x in SUBSECTORS.get(sector or "", []) if x["key"] == subsector), None)
    std_no = (sub or {}).get("standard") or SECTOR_STANDARD.get(sector or "")
    if std_no:
        std = gri.SECTOR_STANDARDS[std_no]
        for t in gri.sector_topics(std_no):
            for fam in t["families"]:
                add(fam, 3, f"GRI {std_no} likely material topic {t['topic']} {t['title']}", "sector")
        sec = None
    else:
        sec = SECTORS.get(sector or "")
    if sec:
        for fam in sec["core"]:
            add(fam, 3, f"Core topic for {sec['label']} ({sec['source']})", "sector")
        for fam in sec["common"]:
            add(fam, 2, f"Common topic for {sec['label']} ({sec['source']})", "sector")

    if sub:
        for fam in sub.get("extra", []):
            add(fam, 2, f"Typical for {sub['label']}", "subsector")
    s1, s2, s3 = (float(profile.get(k) or 0) for k in ("scope1_tco2e", "scope2_tco2e", "scope3_tco2e"))
    tot12 = s1 + s2
    if tot12 > 0:
        if s1 / tot12 >= 0.4:
            add("305", 2, f"Scope 1 is {s1 / tot12:.0%} of Scope 1+2 emissions")
        if s2 / tot12 >= 0.4:
            add("302", 2, f"Scope 2 (purchased energy) is {s2 / tot12:.0%} of Scope 1+2 emissions")
    if s3 > 0 and tot12 > 0 and s3 > tot12:
        add("305", 1, "Scope 3 exceeds Scope 1+2 emissions")
    if (profile.get("employees") or 0) >= 500:
        for fam in ("401", "404", "405"):
            add(fam, 1, f"{profile['employees']:,} employees")
    if (profile.get("suppliers") or 0) >= 10:
        for fam in ("308", "414", "204"):
            add(fam, 1, f"{profile['suppliers']} active suppliers")
    kinds = " ".join(profile.get("facility_types") or []).lower()
    if any(w in kinds for w in ("mill", "smelter", "plant", "mine", "refinery", "factory")):
        add("403", 1, "Industrial facilities on site")
        add("306", 1, "Industrial facilities on site")
    if len(profile.get("countries") or []) >= 3:
        add("207", 1, "Operations in 3+ countries")
        add("413", 1, "Operations in 3+ countries")

    out = sorted(acc.values(), key=lambda e: (-e["score"], e["family"]))
    for e in out:
        e["level"] = "high" if e["score"] >= 5 else "medium" if e["score"] >= 3 else "low"
    return out
