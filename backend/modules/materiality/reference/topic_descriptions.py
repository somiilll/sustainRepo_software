"""One-line plain-language descriptions of each GRI topic, shown next to suggested topics.
Written for SustainRepo (not GRI's wording)."""

DESCRIPTIONS: dict[str, str] = {
    "201": "Economic value created and distributed, financial risks and opportunities from climate change, pension obligations and government support.",
    "202": "Pay compared with local minimum wages and how many senior managers are hired from the local community.",
    "203": "Effects of infrastructure investments and services on the wider economy and local communities.",
    "204": "How much is spent with local suppliers and how purchasing decisions affect the supply base.",
    "205": "Risks of bribery and corruption, anti-corruption training, and confirmed incidents.",
    "206": "Legal actions for anti-competitive behaviour, cartels or monopoly practices.",
    "207": "Tax approach and governance, tax risk management and country-by-country tax reporting.",
    "301": "Raw materials used, how much is recycled input, and reclaimed products and packaging.",
    "101": "Operations near protected or high-biodiversity areas and effects on species and habitats.",
    "102": "Climate change: transition plan, adaptation, Scope 1, 2 and 3 emissions, emission intensity and reduction.",
    "103": "Energy consumed inside and outside the organisation, energy intensity and reduction efforts.",
    "302": "Energy consumed inside and outside the organisation, energy intensity and reduction efforts.",
    "303": "Water withdrawn, consumed and discharged, and how shared water resources are managed.",
    "304": "Operations near protected or high-biodiversity areas and effects on species and habitats.",
    "305": "Greenhouse gas emissions (Scope 1, 2 and 3), emission intensity, ozone-depleting substances and air pollutants.",
    "306": "Waste generated, how it is diverted from or sent to disposal, and the significant impacts of waste.",
    "306-2016": "Water discharges, waste by type and disposal method, significant spills, transport of hazardous waste and water bodies affected by discharges.",
    "308": "Screening of suppliers for environmental impacts and action on negative findings.",
    "401": "New hires and turnover, benefits for full-time staff and parental leave.",
    "402": "Notice periods given to employees and workers before significant operational changes.",
    "403": "Occupational health and safety management, hazards, injuries, ill health and worker participation.",
    "404": "Training hours, skills development and regular career and performance reviews.",
    "405": "Diversity of governance bodies and employees, and pay equality between women and men.",
    "406": "Incidents of discrimination and the corrective action taken.",
    "407": "Operations and suppliers where workers' freedom of association or collective bargaining may be at risk.",
    "408": "Operations and suppliers at significant risk of child labour.",
    "409": "Operations and suppliers at significant risk of forced or compulsory labour.",
    "410": "Training of security personnel on human rights policies and procedures.",
    "411": "Incidents involving violations of the rights of Indigenous Peoples.",
    "413": "Engagement, impact assessments and development programmes in local communities, and operations with significant impacts on them.",
    "414": "Screening of suppliers for social impacts and action on negative findings.",
    "415": "Political contributions made directly or indirectly.",
    "416": "Health and safety impacts of products and services across their life cycle, and related incidents.",
    "417": "Product and service information, labelling requirements, and marketing communications compliance.",
    "418": "Substantiated complaints about breaches of customer privacy and losses of customer data.",
}

SECTOR_TOPIC_NOTES = {
    "closure": "Planning and funding for closing sites and rehabilitating land after operations end.",
    "asset": "Preventing and managing major incidents such as fires, explosions and structural failures.",
    "land": "Respecting land, resource and tenure rights of local and Indigenous communities.",
    "soil": "Soil quality, erosion and long-term productivity of land.",
    "pesticid": "Use, impacts and management of pesticides and other agricultural chemicals.",
    "food": "Contribution to food availability, access and affordability.",
    "animal": "Health and welfare of animals in the organisation's care or supply chain.",
    "living": "Whether workers and smallholders earn a living income or living wage.",
    "tailings": "Safe design, monitoring and management of tailings storage facilities.",
    "artisanal": "Interaction with artisanal and small-scale mining at or near operations.",
    "critical": "Preparedness for and response to critical incidents with severe consequences.",
    "conflict": "Operating responsibly in conflict-affected and other high-risk areas.",
}


def describe(family: str, title: str) -> str:
    if family in DESCRIPTIONS:
        return DESCRIPTIONS[family]
    t = title.lower()
    for k, v in SECTOR_TOPIC_NOTES.items():
        if k in t:
            return v
    return f"Sector-specific topic: {title}."
