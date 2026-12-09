"""Starter impacts, risks and opportunities (IROs) per GRI topic, so the register is never a blank page.

Wording is SustainRepo's own. They are prompts, not conclusions: no score is pre-filled, the team decides which apply, edits the
wording and scores each one. Sector overrides put the sector's typical items first.
Each template: (kind, nature, title, extra) with extra holding human_rights / locations / horizon where they matter.
"""
from __future__ import annotations

N, P, R, O = "impact_neg", "impact_pos", "risk", "opportunity"
UP, OWN, DOWN = "upstream", "own operations", "downstream"


def _t(kind, title, nature="potential", locs=(OWN,), horizon="medium", hr=False):
    return {"kind": kind, "nature": "potential" if kind in (R, O) else nature, "title": title, "locations": list(locs), "horizon": horizon, "human_rights": hr}


GENERIC: dict[str, list[dict]] = {
    "201": [_t(P, "Jobs, taxes and purchases that support the local economy", "actual", (OWN, UP), "long"), _t(R, "Climate-related costs or disruption reduce financial performance", locs=(OWN, UP, DOWN), horizon="long"),
            _t(O, "New products or markets that grow revenue", locs=(OWN, DOWN), horizon="medium")],
    "202": [_t(P, "Fair local hiring and above-minimum pay lift household incomes", "actual", (OWN,), "medium"), _t(R, "Pay gaps or local-hiring shortfalls damage community relations", locs=(OWN,), horizon="medium")],
    "203": [_t(P, "Roads, utilities or services built for the business also benefit the community", "actual", (OWN, DOWN), "long"), _t(N, "Infrastructure or traffic disrupts nearby communities", "potential", (OWN,), "medium")],
    "204": [_t(P, "Buying locally supports small suppliers", "actual", (UP,), "medium"), _t(R, "Dependence on a few suppliers disrupts operations", locs=(UP,), horizon="medium")],
    "205": [_t(N, "Bribery or corruption harms fair competition and public trust", "potential", (OWN, UP), "medium"), _t(R, "Penalties and loss of licences or contracts after a corruption case", locs=(OWN,), horizon="short"),
            _t(O, "A strong ethics record wins customers and investor confidence", locs=(OWN, DOWN), horizon="long")],
    "206": [_t(N, "Anti-competitive practices harm customers or smaller competitors", "potential", (OWN, DOWN), "medium"), _t(R, "Competition-law fines and legal costs", locs=(OWN,), horizon="medium")],
    "207": [_t(P, "Taxes paid fund public services", "actual", (OWN,), "long"), _t(R, "Tax disputes or rule changes raise costs", locs=(OWN,), horizon="medium")],
    "301": [_t(N, "Heavy use of virgin raw materials depletes natural resources", "actual", (UP, OWN), "long"), _t(R, "Raw-material price spikes or shortages raise costs", locs=(UP,), horizon="medium"),
            _t(O, "Recycled inputs and reclaimed materials cut costs", locs=(OWN, UP), horizon="medium")],
    "302": [_t(N, "High energy use adds to emissions and strains local supply", "actual", (OWN, UP), "medium"), _t(R, "Energy price volatility or supply cuts raise costs and interrupt production", locs=(OWN, UP), horizon="short"),
            _t(O, "Efficiency and renewable energy lower costs and emissions", locs=(OWN,), horizon="medium")],
    "303": [_t(N, "Water withdrawal reduces availability for nearby communities and ecosystems", "potential", (OWN, UP), "medium"), _t(N, "Discharged water harms rivers or groundwater", "potential", (OWN,), "medium"),
            _t(R, "Drought or water-use limits interrupt production", locs=(OWN, UP), horizon="long"), _t(O, "Water recycling cuts costs and permit risk", locs=(OWN,), horizon="medium")],
    "304": [_t(N, "Operations or sourcing damage habitats or protected species", "potential", (OWN, UP), "long"), _t(R, "Permits refused or delayed near protected areas", locs=(OWN,), horizon="medium"),
            _t(O, "Restoration and nature-positive projects earn goodwill and funding", locs=(OWN,), horizon="long")],
    "305": [_t(N, "Greenhouse gas emissions from operations and energy use add to climate change", "actual", (OWN, UP, DOWN), "long"), _t(N, "Air pollutants harm health nearby", "actual", (OWN,), "short"),
            _t(R, "Carbon pricing and border carbon costs raise costs and prices", locs=(OWN, DOWN), horizon="medium"), _t(O, "Low-carbon products earn a price premium or new customers", locs=(DOWN, OWN), horizon="medium")],
    "306": [_t(N, "Waste and hazardous residues pollute soil, water or air", "actual", (OWN, DOWN), "medium"), _t(R, "Waste-disposal costs and tighter rules increase costs", locs=(OWN,), horizon="medium"),
            _t(O, "Selling or reusing by-products turns waste into revenue", locs=(OWN, DOWN), horizon="medium")],
    "308": [_t(N, "Suppliers cause environmental harm that the company is linked to", "potential", (UP,), "medium"), _t(R, "Supplier environmental failures disrupt supply or damage reputation", locs=(UP,), horizon="medium")],
    "401": [_t(P, "Stable, fairly paid jobs support workers and families", "actual", (OWN,), "long"), _t(R, "Losing skilled workers raises hiring costs and reduces output", locs=(OWN,), horizon="medium"), _t(N, "High turnover or insecure contracts harm workers", "potential", (OWN,), "short")],
    "402": [_t(N, "Poor notice or consultation before changes harms workers", "potential", (OWN,), "short"), _t(R, "Labour disputes interrupt operations", locs=(OWN,), horizon="short")],
    "403": [_t(N, "Serious injury or ill health among workers", "potential", (OWN, UP), "short", True), _t(N, "Unsafe conditions at contractors' work", "potential", (UP, OWN), "short", True),
            _t(R, "Accidents cause stoppages, compensation and regulatory action", locs=(OWN,), horizon="short"), _t(O, "A strong safety record lowers insurance cost and wins contracts", locs=(OWN,), horizon="medium")],
    "404": [_t(P, "Training and development improve workers' skills and prospects", "actual", (OWN,), "long"), _t(R, "Skills gaps slow the business and its transition", locs=(OWN,), horizon="medium")],
    "405": [_t(N, "Unequal pay or promotion harms women and minority groups", "actual", (OWN,), "medium"), _t(R, "Diversity gaps hurt hiring, innovation and investor ratings", locs=(OWN,), horizon="medium"),
            _t(O, "A more diverse workforce widens the talent pool", locs=(OWN,), horizon="long")],
    "406": [_t(N, "Discrimination or harassment harms workers", "potential", (OWN,), "short", True), _t(R, "Legal action and reputation damage after incidents", locs=(OWN,), horizon="short")],
    "407": [_t(N, "Workers cannot freely organise or bargain collectively", "potential", (OWN, UP), "medium", True), _t(R, "Labour unrest or supplier disputes interrupt supply", locs=(UP, OWN), horizon="medium")],
    "408": [_t(N, "Child labour in the supply chain", "potential", (UP,), "medium", True), _t(R, "Due-diligence law penalties and lost customers", locs=(UP,), horizon="medium")],
    "409": [_t(N, "Forced or bonded labour in the supply chain", "potential", (UP,), "medium", True), _t(R, "Import bans, penalties and lost customers", locs=(UP,), horizon="medium")],
    "410": [_t(N, "Security staff use excessive force or breach rights", "potential", (OWN,), "short", True), _t(R, "Incidents damage community relations and reputation", locs=(OWN,), horizon="short")],
    "411": [_t(N, "Operations affect the land, culture or rights of Indigenous Peoples", "potential", (OWN, UP), "long", True), _t(R, "Disputes delay projects or revoke permits", locs=(OWN,), horizon="long")],
    "413": [_t(N, "Dust, noise or traffic affect nearby residents", "actual", (OWN,), "short"), _t(P, "Community programmes and local jobs improve livelihoods", "actual", (OWN,), "medium"),
            _t(R, "Protests or blockades interrupt operations", locs=(OWN,), horizon="short")],
    "414": [_t(N, "Suppliers' labour or social practices harm workers", "potential", (UP,), "medium", True), _t(R, "Supplier social failures damage reputation and disrupt supply", locs=(UP,), horizon="medium")],
    "415": [_t(R, "Political contributions or lobbying create reputation or legal risk", locs=(OWN,), horizon="medium"), _t(N, "Lobbying works against public-interest policy", "potential", (OWN,), "medium")],
    "416": [_t(N, "Unsafe products or services harm customers' health", "potential", (DOWN,), "medium", True), _t(R, "Recalls, claims and loss of trust", locs=(DOWN, OWN), horizon="short"), _t(O, "Safer products win customers and premium prices", locs=(DOWN,), horizon="medium")],
    "417": [_t(N, "Misleading labelling or marketing harms consumers' choices", "potential", (DOWN,), "short"), _t(R, "Fines and reputation damage from false claims", locs=(OWN, DOWN), horizon="short")],
    "418": [_t(N, "Customer data lost or misused harms people's privacy", "potential", (OWN, DOWN), "short", True), _t(R, "Data-breach penalties, costs and loss of trust", locs=(OWN,), horizon="short"), _t(O, "Strong data protection builds customer trust", locs=(OWN, DOWN), horizon="medium")],
}

# sector-specific items go first for these (sector, family) pairs
SECTOR: dict[tuple[str, str], list[dict]] = {
    ("steel_metals", "305"): [_t(N, "Blast-furnace and process emissions from steelmaking", "actual", (OWN,), "long"), _t(R, "Border carbon costs on steel exports", locs=(OWN, DOWN), horizon="medium"), _t(O, "Premium for low-carbon or green steel", locs=(DOWN,), horizon="long")],
    ("steel_metals", "306"): [_t(N, "Slag, dust and mill-scale generation and disposal", "actual", (OWN,), "medium"), _t(O, "Selling slag to cement and construction", locs=(OWN, DOWN), horizon="medium")],
    ("steel_metals", "302"): [_t(N, "High energy intensity of reheating furnaces and rolling", "actual", (OWN,), "medium"), _t(R, "Coal and power price volatility", locs=(UP, OWN), horizon="short")],
    ("steel_metals", "303"): [_t(R, "Water shortage interrupts cooling", locs=(OWN, UP), horizon="long")],
    ("cement", "305"): [_t(N, "Process emissions from limestone calcination and kiln fuel", "actual", (OWN,), "long"), _t(R, "Carbon costs on cement and clinker", locs=(OWN, DOWN), horizon="medium"), _t(O, "Blended and low-clinker cement reduces emissions and cost", locs=(OWN, DOWN), horizon="medium")],
    ("cement", "413"): [_t(N, "Dust and blasting from quarries and kilns affect nearby villages", "actual", (OWN,), "short")],
    ("oil_gas", "305"): [_t(N, "Methane leaks, flaring and combustion emissions", "actual", (OWN, DOWN), "long"), _t(R, "Falling demand and stranded assets in the energy transition", locs=(OWN, DOWN), horizon="long")],
    ("mining", "304"): [_t(N, "Land clearing and tailings affect habitats", "actual", (OWN,), "long")],
    ("power_utilities", "305"): [_t(N, "Emissions from thermal generation", "actual", (OWN,), "long"), _t(O, "Growth in renewable generation", locs=(OWN,), horizon="medium")],
    ("textiles", "303"): [_t(N, "Dyeing and finishing use and pollute large volumes of water", "actual", (OWN, UP), "medium")],
    ("textiles", "409"): [_t(N, "Forced labour risk in cotton and garment supply chains", "potential", (UP,), "medium", True)],
    ("agriculture", "303"): [_t(N, "Irrigation depletes groundwater and rivers", "actual", (OWN,), "long")],
    ("fmcg_food", "301"): [_t(N, "Packaging and agricultural raw materials use resources and create waste", "actual", (UP, DOWN), "medium")],
    ("pharma_healthcare", "416"): [_t(N, "Quality failures in medicines or devices harm patients", "potential", (DOWN,), "short", True)],
    ("it_services", "404"): [_t(R, "Shortage of skilled engineers raises costs and limits growth", locs=(OWN,), horizon="medium")],
    ("it_services", "418"): [_t(N, "Client or employee data exposed in a breach", "potential", (OWN, DOWN), "short", True)],
    ("banking_finance", "205"): [_t(N, "Lending or services used for financial crime", "potential", (DOWN,), "medium")],
    ("construction_infra", "403"): [_t(N, "Falls, collapse and machinery accidents on construction sites", "potential", (OWN, UP), "short", True)],
    ("logistics", "305"): [_t(N, "Fuel emissions from road, sea or air transport", "actual", (OWN,), "long"), _t(R, "Fuel and carbon price increases", locs=(OWN,), horizon="medium")],
}


def for_topic(family: str | None, title: str, sector: str | None) -> list[dict]:
    """Starter IROs for a topic: the sector's own first, then the general ones. Sector-standard topics (11.x - 14.x) get two generic prompts."""
    out = list(SECTOR.get((sector or "", family or ""), []))
    base = GENERIC.get(family or "")
    if base is None:
        base = [_t(N, f"{title}: harm to people or the environment from the organisation's activities", "potential", (OWN,), "medium"),
                _t(R, f"{title}: financial loss if the issue is not managed", locs=(OWN,), horizon="medium")]
    seen = {x["title"] for x in out}
    out += [x for x in base if x["title"] not in seen]
    return out
