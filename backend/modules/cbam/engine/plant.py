"""Electricity made by a power plant of the installation and taken by other processes (Guidance 3, Eq. 38)."""


def supplier_by_consumer(inst: dict) -> dict[str, str]:
    """Process that takes electricity from a power plant, by the production route links drawn from the plant."""
    plants = {p["id"] for p in inst.get("processes", []) if p.get("energy_only")}
    out: dict[str, str] = {}
    for route in inst.get("routes") or []:
        process_of = {n["id"]: n.get("process_id") for n in route.get("nodes") or []}
        for link in route.get("links") or []:
            source, target = process_of.get(link.get("from")), process_of.get(link.get("to"))
            if source in plants and target:
                out[target] = source
    return out


def takes_plant_electricity(proc: dict) -> bool:
    """True when every electricity input is private supply without an emission factor of its own."""
    rows = [i for i in proc.get("inputs") or [] if i.get("type") == "electricity"]
    return bool(rows) and all(i.get("source") == "private" and i.get("ef") in (None, "") and i.get("ef_source") != "cea" for i in rows)


def electricity_factor(stream_emissions: float, waste_gas_tj: float, ef_natural_gas: float, produced_mwh: float) -> float | None:
    """EF_El = (fuel emissions + flue gas cleaning + imported waste gas energy x natural gas factor) / electricity produced."""
    return (stream_emissions + waste_gas_tj * ef_natural_gas) / produced_mwh if produced_mwh else None
