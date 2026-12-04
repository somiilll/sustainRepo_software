"""Why a topic is typical for a sector: one specific sentence and a source per sector x topic.

What is published and what is not (be honest about it everywhere this is shown):
- Mining, oil & gas, coal and agriculture: the topic lists are the *likely material topics* of GRI Sector Standards 14, 11, 12 and 13.
- Iron & steel and metals & mining: the SASB industry standards' disclosure topics, as listed in the ISSB staff paper
  "Deep dive: SASB Standards priority industries" (September 2024). Only these two SASB industries were checked.
- Every other sector: SustainRepo's own sector profile. The sentences are plain descriptions of how the sector works; they are a
  starting point for the organisation's own judgement, NOT published guidance. Check them against the SASB standard of the industry.
The cut-off guidance at the bottom is SustainRepo's own too: no standard sets an industry cut-off (ESRS leaves the threshold to the company).
"""
from __future__ import annotations

import re

from . import gri_catalog as gri
from . import sector_rules as sr

OWN = "SustainRepo sector profile (own judgement, not published guidance)"

# Why the topic matters to almost any organisation (used when a sector has no specific line).
GENERIC_WHY: dict[str, str] = {
    "201": "Economic performance shows how value is created and shared with employees, governments, lenders and communities, and how climate change may affect the finances.",
    "202": "Entry-level wages and local hiring decide how much of the organisation's presence benefits the places where it operates.",
    "203": "Investment in infrastructure and services, and the jobs supported indirectly, are often the largest effect an organisation has on a local economy.",
    "204": "Spending with local suppliers decides how much of the organisation's purchasing supports the local economy.",
    "205": "Bribery and corruption lead to fines, loss of contracts and loss of trust; the risk is higher where licences, permits or public buyers are involved.",
    "206": "Cartels and abuse of market power bring heavy fines and damage customers; the risk rises where a few companies share a market.",
    "207": "How and where tax is paid is increasingly examined by governments, investors and the public.",
    "301": "The materials an organisation buys carry most of its upstream footprint and a large share of its cost.",
    "302": "Energy is both a cost and, for most organisations, the main source of greenhouse-gas emissions.",
    "303": "Water is a shared local resource: heavy use or polluted discharge affects neighbours and can stop operations in water-stressed areas.",
    "304": "Sites and supply chains that change land or water can damage habitats and species, and permits increasingly depend on managing this.",
    "305": "Greenhouse-gas and air emissions drive climate change and local air quality, and are increasingly priced, regulated and asked about by customers and lenders.",
    "306": "Waste that is not reduced, reused or safely treated pollutes land and water and creates clean-up liabilities.",
    "308": "A large part of an organisation's environmental footprint usually sits with its suppliers, outside its direct control.",
    "401": "Hiring, turnover and benefits show whether the organisation can attract and keep the people it depends on.",
    "402": "How much notice and consultation workers get before major changes shapes trust between workers and management.",
    "403": "Injuries and ill health harm people directly and lead to lost time, penalties and loss of the licence to operate.",
    "404": "Skills decide productivity and employability; training is how they are kept up to date.",
    "405": "A diverse workforce and equal pay for equal work are matters of fairness, and are increasingly reported and compared.",
    "406": "Discrimination harms the people affected and exposes the organisation to legal action and loss of talent.",
    "407": "Workers' right to organise and bargain collectively can be at risk in the organisation's own sites or its suppliers'.",
    "408": "Child labour is a severe human-rights harm that can sit deep in a supply chain, out of sight.",
    "409": "Forced labour is a severe human-rights harm; the risk is highest where migrant, contract or informal labour is used.",
    "410": "Security staff protecting sites can themselves harm people if they are not trained in human rights.",
    "411": "Operations on or near Indigenous peoples' land affect their rights, culture and livelihoods.",
    "413": "Operations change life for neighbouring communities through jobs, traffic, noise, pollution and land use.",
    "414": "Labour and human-rights problems are more likely at suppliers than in the organisation's own operations.",
    "415": "Political donations and lobbying can influence policy unfairly and are a source of reputational risk.",
    "416": "Products and services that harm the people who use them lead to recalls, liability and loss of trust.",
    "417": "Unclear or misleading product information and marketing harm customers and attract penalties.",
    "418": "Losing or misusing customers' personal data harms them and brings fines and loss of trust.",
}

# sector -> family -> a specific sentence (core topics of SustainRepo's own sector profiles).
SECTOR_WHY: dict[str, dict[str, str]] = {
    "steel_metals": {
        "305": "Steelmaking is one of the most carbon-intensive industrial processes: blast furnaces use coal as fuel and as the reducing agent, and those emissions are now priced by carbon markets and border taxes.",
        "302": "Furnaces, smelters and rolling mills use very large amounts of fuel and electricity, so energy is a major cost and the main lever for cutting emissions.",
        "303": "Cooling, descaling and gas cleaning need large volumes of water, and the discharge can carry metals and oil.",
        "306": "Slag, dust, sludge and mill scale arise in large tonnages; some are hazardous, and how they are reused or disposed of matters to regulators and neighbours.",
        "403": "Molten metal, heavy machinery, heat and toxic gases make this one of the higher-risk industries for serious injuries and fatalities.",
        "301": "Iron ore, coal, scrap and alloys make up most of the cost and upstream footprint; the share of recycled scrap strongly changes the emissions per tonne.",
        "304": "Large sites and raw-material yards, and the upstream mining of ore and coal, affect land and ecosystems."},
    "chemicals": {
        "305": "Chemical processes burn fuel for heat and steam and some release process gases, so emissions are large and regulated.",
        "302": "Energy is both fuel and feedstock in chemicals and a large share of production cost.",
        "303": "Chemical plants use water for cooling and processing, and effluents can be toxic if not treated.",
        "306": "Hazardous waste, spent solvents and by-products need controlled treatment; spills and leaks create long-lasting contamination.",
        "403": "Toxic, flammable and reactive substances create a risk of serious process-safety incidents for workers and neighbours.",
        "416": "Chemicals of concern in products are increasingly restricted, and customers ask for safer alternatives.",
        "301": "Fossil-based feedstocks dominate the upstream footprint, and customers are asking for renewable or recycled content."},
    "cement": {
        "305": "Cement is one of the most carbon-intensive materials: heating limestone releases CO2 from the rock itself as well as from the fuel.",
        "302": "Kilns run at very high temperatures and grinding is electricity-intensive, so energy is among the largest costs.",
        "303": "Quarrying, dust control and cooling use water, often in water-stressed areas.",
        "306": "Kiln dust and quarry overburden must be managed, and cement plants also take other industries' waste as fuel or raw material.",
        "403": "Quarrying, heavy vehicles, heat and dust create serious safety and respiratory-health risks.",
        "301": "Limestone and other quarried materials are the core input; using blended materials such as fly ash and slag lowers emissions per tonne.",
        "304": "Quarries remove land and habitat, and permits depend on rehabilitation plans."},
    "power_utilities": {
        "305": "Thermal power generation is one of the largest sources of greenhouse gases and air pollutants in most economies.",
        "302": "A utility's business is energy: the fuel mix and plant efficiency define its footprint and its exposure to the energy transition.",
        "303": "Thermal plants withdraw very large volumes of cooling water, and water shortages can force them to cut output.",
        "304": "Plants, reservoirs, wind and solar farms and transmission lines occupy land and affect habitats and bird life.",
        "306": "Coal ash is produced in large quantities, and ash-pond failures cause serious pollution.",
        "403": "High-voltage equipment, work at height and work on live lines create fatality risks for employees and contractors.",
        "413": "New plants and lines need land and community acceptance, and reliable, affordable supply matters to every customer."},
    "automotive": {
        "305": "Most of a vehicle's emissions come from its use, so tailpipe rules and the move to electric vehicles shape the whole business.",
        "302": "Painting, casting, forging and machining are energy-intensive, and customers set energy and emissions targets for their suppliers.",
        "301": "Steel, aluminium, plastics and battery minerals drive cost and footprint; recycled content and critical-mineral sourcing are under scrutiny.",
        "306": "Paint sludge, metal scrap, used oils and end-of-life batteries need controlled handling.",
        "403": "Presses, foundries, welding and assembly lines carry injury and ergonomic risks.",
        "416": "Safety defects lead to recalls, liability and lasting brand damage.",
        "414": "Deep, multi-tier supply chains carry labour and human-rights risks, and vehicle makers audit their suppliers for them."},
    "textiles": {
        "303": "Dyeing and finishing use very large volumes of water and discharge chemicals and colour if effluent is not treated.",
        "306": "Fabric offcuts, chemical sludge and unsold stock create waste, and brands are under pressure over textile waste.",
        "403": "Building and fire safety, cotton dust, heat and chemicals are well-known risks in mills and garment factories.",
        "408": "Child labour has been documented in parts of the cotton and garment supply chain.",
        "409": "Forced overtime, recruitment debt and restrictions on migrant workers are recognised risks in spinning and garment work.",
        "414": "Brands hold their suppliers to labour standards and audit factories for them; failing an audit can lose the order.",
        "308": "Buyers increasingly require wet-processing suppliers to meet chemical and wastewater standards.",
        "407": "Union rights are often restricted in garment-producing regions, which buyers and campaigners watch closely."},
    "fmcg_food": {
        "301": "Agricultural raw materials such as palm oil, cocoa, sugar and dairy carry deforestation, water and price risks.",
        "303": "Food and beverage production needs clean water as an ingredient and for washing, often in water-stressed areas.",
        "306": "Packaging, especially plastic, and food waste are the most visible environmental issues for consumer brands.",
        "416": "Food safety failures cause illness, recalls and immediate loss of consumer trust.",
        "417": "Labelling, nutrition and health claims are tightly regulated and closely watched by consumers.",
        "308": "Most of the footprint sits on farms and with suppliers, so supplier environmental standards matter.",
        "414": "Farm and plantation labour in the supply chain carries child-labour and forced-labour risks."},
    "pharma_healthcare": {
        "416": "Patient safety and product quality are the core of the business; failures harm patients and lead to recalls and regulatory action.",
        "417": "Promotion of medicines and product information are tightly regulated, and mis-selling attracts heavy penalties.",
        "418": "Patient and health data are among the most sensitive kinds of personal data.",
        "306": "Pharmaceutical and biomedical waste is hazardous, and drug residues in effluent contribute to antimicrobial resistance.",
        "303": "Manufacturing needs high-purity water, and effluent can carry active pharmaceutical ingredients.",
        "205": "Dealings with doctors, hospitals, regulators and public buyers create bribery and conflict-of-interest risks.",
        "206": "Pricing, patents and market access are frequently examined under competition law."},
    "it_services": {
        "404": "The service is the skill of the workforce, and skills go out of date quickly in technology.",
        "405": "Women and other groups are under-represented in technology roles, and clients and investors ask for diversity data.",
        "406": "A large, young and mobile workforce makes fair treatment and harassment prevention important for keeping talent.",
        "418": "IT companies hold and process clients' and end-users' data, so a breach is a direct business risk.",
        "402": "Restructuring, automation and project ramp-downs affect large numbers of employees at short notice."},
    "banking_finance": {
        "205": "Handling money and credit decisions creates exposure to bribery, fraud and money laundering.",
        "206": "Financial markets are concentrated and regulated, and collusion on rates or fees has led to very large fines.",
        "418": "Banks hold customers' financial and identity data, which makes them a prime target for attacks.",
        "404": "Regulation, digital banking and products change quickly, so staff need continuous training.",
        "405": "Pay gaps and the low share of women in senior roles are widely reported for the financial sector.",
        "406": "Fair treatment of employees, and of customers in lending decisions, is a regulatory and reputational issue.",
        "415": "The sector is heavily regulated, so its lobbying and political links are closely watched."},
    "construction_infra": {
        "403": "Construction has one of the highest rates of fatal accidents of any industry, much of it among contract workers.",
        "305": "Cement, steel and diesel equipment make construction carbon-intensive, and buildings' energy use continues for decades.",
        "302": "Site machinery runs on diesel, and the energy performance of what is built is increasingly regulated.",
        "306": "Construction and demolition produce some of the largest waste volumes of any sector.",
        "303": "Concrete, dust suppression and dewatering use water and affect groundwater.",
        "413": "Projects bring land acquisition, displacement, noise and traffic for the people living nearby.",
        "409": "Migrant and subcontracted labour, recruitment fees and withheld wages are recognised forced-labour risks on construction sites.",
        "408": "Child labour has been found in brick kilns, quarries and informal construction work."},
    "logistics": {
        "305": "Transport runs almost entirely on fossil fuel, so fleet emissions are the main footprint and customers ask for them.",
        "302": "Fuel is one of the largest operating costs, and switching to electric or alternative fuels is the main transition question.",
        "403": "Road accidents, loading and warehouse work make injuries and fatalities a constant risk.",
        "404": "Driver shortages and new vehicle technology make training and retention a business constraint.",
        "416": "Accidents and unsafe handling of dangerous goods harm other road users and the public."},
    "retail": {
        "401": "Retail employs many part-time, seasonal and low-paid workers, and turnover is high.",
        "404": "Customer service depends on front-line staff, who need training as roles move online.",
        "405": "A large and varied workforce makes equal opportunity and pay a visible issue.",
        "416": "Retailers are responsible for the safety of what they sell, including own-brand products.",
        "417": "Pricing, labelling and advertising must not mislead customers.",
        "418": "Loyalty schemes, online accounts and payments mean retailers hold large amounts of customer data.",
        "414": "Own-brand and sourced goods come from suppliers where labour conditions are a known risk."},
    "paper_packaging": {
        "303": "Pulp and paper making is one of the most water-intensive industries, and effluent carries organic load and chemicals.",
        "302": "Pulping and drying need a great deal of heat and power, so energy is a major cost.",
        "305": "Boilers and lime kilns emit greenhouse gases and air pollutants.",
        "301": "Wood fibre is the core input, and customers ask for certified or recycled fibre.",
        "306": "Sludge, ash and rejects from recycling need disposal, and packaging waste is a public concern.",
        "304": "Sourcing wood affects forests and biodiversity, which makes proof of legal and responsible forestry essential.",
        "403": "Heavy machinery, chemicals and forestry work carry serious injury risks."},
    "plastics_rubber": {
        "305": "Polymer processing, tyre curing and glass melting burn fuel and use a lot of electricity.",
        "302": "Melting, moulding and curing are energy-intensive, and energy is a large share of cost.",
        "306": "Plastic waste and end-of-life products are the sector's most visible issue, with rules on recyclability tightening.",
        "301": "Feedstocks are mostly fossil-based, and customers and regulators push for recycled content.",
        "403": "Hot processes, solvents, dust and machinery create burn, fire and health risks.",
        "416": "Additives and chemicals in plastics and rubber are regulated for food contact, toys and consumer goods."},
    "electronics": {
        "302": "Making chips and components uses a lot of electricity, and products also use energy throughout their life.",
        "305": "Besides energy, some fabrication processes use fluorinated gases with a very high warming effect.",
        "306": "Electronic waste is one of the fastest-growing waste streams and contains hazardous substances.",
        "301": "Products depend on critical and conflict minerals such as cobalt, tin, tantalum and gold.",
        "416": "Battery fires, electrical safety and restricted substances are regulated product-safety issues.",
        "308": "Most manufacturing is outsourced, so the environmental footprint sits largely with suppliers.",
        "414": "Excessive overtime, student and migrant labour have been documented in electronics supply chains."},
    "clean_energy_equipment": {
        "301": "Solar panels, turbines and batteries depend on minerals such as lithium, cobalt, nickel, silver and rare earths.",
        "306": "End-of-life panels, blades and batteries are a growing waste stream, with recycling rules emerging.",
        "403": "Battery chemicals, high-voltage testing and work at height create fire, chemical and fall risks.",
        "308": "Mining and refining of inputs carry large environmental effects that buyers now ask suppliers to manage.",
        "414": "Forced-labour concerns in parts of the polysilicon and minerals supply chain have led to import restrictions.",
        "305": "Manufacturing emissions set the carbon payback of the equipment, and customers ask for low-carbon production.",
        "302": "Producing polysilicon, cells and batteries is electricity-intensive."},
    "waste_recycling": {
        "306": "Handling waste is the business itself: unsafe treatment or disposal directly pollutes land and water.",
        "403": "Waste collection and sorting have high rates of injury and of exposure to hazardous materials.",
        "305": "Landfills release methane and incinerators emit greenhouse gases and air pollutants.",
        "413": "Landfills, incinerators and sorting sites bring smell, traffic and health concerns for neighbouring communities.",
        "303": "Leachate from waste can contaminate groundwater if it is not contained and treated.",
        "301": "Recovering materials for reuse is the sector's main positive contribution."},
    "gems_jewellery": {
        "308": "Mining of gold, diamonds and gemstones has a heavy environmental footprint upstream of the jeweller.",
        "414": "Traceability and labour conditions in mining, cutting and polishing are what buyers and certification schemes check.",
        "409": "Forced and bonded labour have been documented in artisanal mining and in some cutting and polishing workshops.",
        "408": "Child labour is a recognised risk in artisanal mining and small workshops.",
        "205": "High-value, portable goods create exposure to money laundering, smuggling and bribery.",
        "301": "Precious metals and stones are the main cost, and recycled gold and responsibly sourced stones are increasingly demanded."},
    "media_entertainment": {
        "417": "Content and advertising standards, including what is shown to children, are regulated and publicly scrutinised.",
        "418": "Audience data and targeted advertising raise privacy and consent questions.",
        "405": "Who is represented on screen and in the workforce is a public issue for media companies.",
        "406": "Harassment and unfair treatment in creative workplaces have had serious reputational consequences.",
        "404": "The business depends on creative and technical talent, whose skills must keep up with new formats.",
        "401": "Freelance and short-contract work is common, which makes working conditions and benefits an issue."},
    "education": {
        "404": "The quality of education depends on the skills and development of teaching staff.",
        "405": "Equal access for students and equal opportunity for staff are central to an educator's purpose.",
        "406": "Students and staff must be protected from discrimination and harassment.",
        "418": "Institutions hold personal records of students, many of them children.",
        "401": "Teacher recruitment, retention and workload decide whether quality can be sustained.",
        "403": "Institutions are responsible for the safety and wellbeing of students and staff on campus."},
    "defence_aerospace": {
        "205": "Large government contracts and the use of agents make bribery and corruption a well-known sector risk.",
        "206": "A small number of suppliers and buyers makes competition and procurement rules critical.",
        "416": "Product failures in aircraft and defence systems can cost lives, so safety certification is essential.",
        "305": "Aviation products burn fuel for decades, so their emissions in use shape regulation and demand.",
        "302": "Manufacturing and testing use significant energy, and the fuel efficiency of products is a selling point.",
        "403": "Work with explosives, heavy assemblies and hazardous materials creates serious safety risks.",
        "308": "Complex supply chains use metals and chemicals whose environmental effects customers ask suppliers to manage."},
}

# SASB disclosure topics checked against the ISSB staff paper (September 2024). family -> SASB topic name.
SASB: dict[str, tuple[str, dict[str, str]]] = {
    "iron_steel": ("SASB Iron & Steel Producers", {"305": "Greenhouse Gas Emissions; Air Quality", "302": "Energy Management", "303": "Water Management", "306": "Waste Management",
                                                    "403": "Workforce Health & Safety", "308": "Supply Chain Management", "414": "Supply Chain Management"}),
    "mining": ("SASB Metals & Mining", {"305": "Greenhouse Gas Emissions; Air Quality", "302": "Energy Management", "303": "Water Management", "306": "Waste & Hazardous Materials Management",
                                         "304": "Biodiversity Impacts", "410": "Security, Human Rights & Rights of Indigenous Peoples", "411": "Security, Human Rights & Rights of Indigenous Peoples",
                                         "413": "Community Relations", "407": "Labour Practices", "402": "Labour Practices", "403": "Workforce Health & Safety", "205": "Business Ethics & Transparency"}),
}
_SASB_FOR = {("steel_metals", "iron_steel"): "iron_steel", ("steel_metals", "foundries"): "iron_steel", ("mining", "metal_ores"): "mining", ("mining", "quarrying"): "mining"}


def _fam(x) -> str:
    """'305', '305-1' and '305.x' all mean family 305; sector topics such as '14.6' keep their own key."""
    s = str(x)
    return s if re.fullmatch(r"1[1-4]\.\d+", s) else re.split(r"[.-]", s)[0]


def _levels(sector: str | None, subsector: str | None) -> dict[str, tuple[str, str]]:
    """family -> (typicality, where that comes from). typicality: core | common | subsector."""
    out: dict[str, tuple[str, str]] = {}
    sub = next((x for x in sr.SUBSECTORS.get(sector or "", []) if x["key"] == subsector), None)
    std_no = (sub or {}).get("standard") or sr.SECTOR_STANDARD.get(sector or "")
    if std_no:
        for t in gri.sector_topics(std_no):
            for fam in t["families"]:
                out.setdefault(fam, ("core", f"GRI {std_no} likely material topic {t['topic']} {t['title']}"))
    else:
        sec = sr.SECTORS.get(sector or "")
        if sec:
            for fam in sec["core"]:
                out[fam] = ("core", OWN)
            for fam in sec["common"]:
                out.setdefault(fam, ("common", OWN))
    for fam in (sub or {}).get("extra", []):
        if out.get(fam, ("", ""))[0] != "core":
            out[fam] = ("subsector", f"Typical for {sub['label']} - " + OWN)
    return out


def for_topic(sector: str | None, subsector: str | None, families) -> dict:
    """Evidence for one topic (a family, or the list of families behind an ESRS topic).
    -> {typicality: core|common|subsector|None, why, sources: [...], published: bool}"""
    fams = [_fam(f) for f in (families if isinstance(families, (list, tuple)) else [families]) if f]
    lv = _levels(sector, subsector)
    order = {"core": 0, "subsector": 1, "common": 2}
    hits = sorted((f for f in fams if f in lv), key=lambda f: order[lv[f][0]])
    best = hits[0] if hits else (fams[0] if fams else None)
    typ = lv[best][0] if best in lv else None
    sources: list[str] = []
    if best in lv:
        sources.append(lv[best][1])
    sasb = SASB.get(_SASB_FOR.get((sector or "", subsector or ""), ""))
    if sasb:
        for f in fams:
            if f in sasb[1]:
                sources.insert(0, f"{sasb[0]}: {sasb[1][f]}")
                break
    why = (SECTOR_WHY.get(sector or "", {}).get(best or "") if typ else None) or GENERIC_WHY.get(best or "")
    if not why and best in gri.FAMILIES:
        from .topic_descriptions import describe
        why = describe(best, gri.FAMILIES[best]["title"])
    published = any(s.startswith(("GRI", "SASB")) for s in sources)
    if published:  # a published source stands on its own: do not also label the topic as our own judgement
        sources = [s for s in sources if not s.endswith(OWN)]
    return {"typicality": typ, "why": why or "", "sources": list(dict.fromkeys(sources)), "published": published}


def typical(sector: str | None, subsector: str | None) -> list[dict]:
    """Core topics of the sector (the ones a reader would expect to see), for the check before approval."""
    out = []
    for fam, (typ, _src) in _levels(sector, subsector).items():
        if typ != "core" or fam not in gri.FAMILIES:
            continue
        ev = for_topic(sector, subsector, fam)
        out.append({"family": fam, "title": gri.FAMILIES[fam]["title"], "theme": gri.FAMILIES[fam]["theme"], **ev})
    return out


# ---------------------------------------------------------------- cut-off guidance (SustainRepo's own)
HIGH_IMPACT = {"steel_metals", "mining", "oil_gas", "coal", "cement", "chemicals", "power_utilities", "agriculture", "paper_packaging", "plastics_rubber",
               "waste_recycling", "construction_infra", "textiles"}


def cutoff_guidance(kind: str, sector: str | None) -> dict:
    """Suggested cut-offs with the reasoning. Own guidance: no standard sets an industry cut-off."""
    label = sr.sector_label(sector)
    high = sector in HIGH_IMPACT
    note = "This is SustainRepo's guidance, not a rule: no standard sets a cut-off for an industry, and the choice and its reasoning are yours. Decide it before scoring so the results cannot steer it."
    if kind == "double":
        sug = {"impact_threshold": 2.5 if high else 3.0, "financial_threshold": 3.0}
        why = [(f"{label} is a sector with heavy effects on people and the environment. A potential impact scores severity × likelihood ÷ 5, so a severe but unlikely impact lands below 3; "
                "an impact cut-off of 2.5 keeps such impacts in view." if high else
                "3 is the middle of the 1-5 scale: a topic is material on the impact side when its strongest impact is at least 'significant'."),
               "A financial cut-off of 3 means a risk or opportunity that is at least of medium size and likely, or large and possible."]
    elif kind == "financial":
        sug = {"financial_threshold": 3.0}
        why = ["The score is magnitude × likelihood ÷ 5. A cut-off of 3 is reached by, for example, a major effect (4) that is likely (4), or a severe one (5) that is possible (3)."]
    else:
        sug = {"x_threshold": 3.0, "y_threshold": 3.0}
        why = ["3 is the middle of the 1-5 scale: topics rated above 'moderately important' by stakeholders and by the business are material.",
               "If almost every topic clears 3, raise the cut-offs or use the 'both axes' rule, so that the list stays focused." + (f" In {label}, expect environmental and safety topics to score high on both axes." if high else "")]
    return {"suggested": sug, "reasons": why, "sector_class": "high-impact" if high else "standard", "note": note}
