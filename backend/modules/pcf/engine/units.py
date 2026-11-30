"""Unit conversion into an emission factor's base unit."""

# unit -> (dimension, multiplier to the dimension's reference unit)
STD = {
    "g": ("mass", 0.001), "kg": ("mass", 1.0), "t": ("mass", 1000.0),
    "Wh": ("energy", 0.001), "kWh": ("energy", 1.0), "MWh": ("energy", 1000.0), "GWh": ("energy", 1_000_000.0),
    "MJ": ("energy", 1 / 3.6), "GJ": ("energy", 1000 / 3.6), "TJ": ("energy", 1_000_000 / 3.6),
    "mL": ("volume", 0.001), "L": ("volume", 1.0), "kL": ("volume", 1000.0), "m3": ("volume", 1000.0),
    "kgkm": ("freight", 0.001), "tkm": ("freight", 1.0),
    "piece": ("count", 1.0),
}
UNITS = list(STD)


class UnitError(ValueError):
    pass


def to_base(amount: float, unit: str, ef: dict) -> float:
    """Convert `amount unit` into the factor's base unit. Explicit alt_units win (fuel NCV, density)."""
    base = ef["unit"]
    if unit == base:
        return amount
    alt = ef.get("alt_units") or {}
    if unit in alt:
        return amount * alt[unit]
    if unit in STD and base in STD and STD[unit][0] == STD[base][0]:
        return amount * STD[unit][1] / STD[base][1]
    # Same dimension as one of the alt units (e.g. g of fuel when alt has kg)
    if unit in STD:
        for au, mult in alt.items():
            if au in STD and STD[au][0] == STD[unit][0]:
                return amount * STD[unit][1] / STD[au][1] * mult
    raise UnitError(f"Cannot convert {unit} to {base} for factor '{ef.get('name', ef.get('id'))}'")


def mass_kg(amount: float, unit: str = "kg") -> float:
    if unit not in STD or STD[unit][0] != "mass":
        raise UnitError(f"'{unit}' is not a mass unit")
    return amount * STD[unit][1]
