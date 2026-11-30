"""Unit conversion. Every quantity is converted to the factor's base unit (kg, kWh, tkm, ...)."""

MASS = {"kg": 1.0, "g": 1e-3, "t": 1e3, "tonne": 1e3, "lb": 0.45359237}
VOLUME_L = {"L": 1.0, "l": 1.0, "mL": 1e-3, "kL": 1e3, "m3": 1e3, "cm3": 1e-3}          # to litres
ENERGY_KWH = {"kWh": 1.0, "MWh": 1e3, "GWh": 1e6, "MJ": 1 / 3.6, "GJ": 1e3 / 3.6, "TJ": 1e6 / 3.6}
DISTANCE_KM = {"km": 1.0, "m": 1e-3, "mi": 1.609344}

MASS_UNITS = list(MASS)
VOLUME_UNITS = ["L", "mL", "kL", "m3", "cm3"]
ENERGY_UNITS = list(ENERGY_KWH)


class UnitError(ValueError):
    pass


def to_kg(qty: float, unit: str, density_kg_per_l: float | None = None) -> float:
    """Mass in kg from a mass or (with density) a volume."""
    if unit in MASS:
        return qty * MASS[unit]
    if unit in VOLUME_L:
        if not density_kg_per_l:
            raise UnitError(f"No density known: cannot convert {unit} to kg")
        return qty * VOLUME_L[unit] * density_kg_per_l
    raise UnitError(f"Unit {unit} is not a mass or volume unit")


def to_kwh(qty: float, unit: str) -> float:
    if unit not in ENERGY_KWH:
        raise UnitError(f"Unit {unit} is not an energy unit")
    return qty * ENERGY_KWH[unit]


def to_km(qty: float, unit: str) -> float:
    if unit not in DISTANCE_KM:
        raise UnitError(f"Unit {unit} is not a distance unit")
    return qty * DISTANCE_KM[unit]


def density_to_kg_per_l(density: float | None, unit: str | None) -> float | None:
    """The workbook gives density as kg/L or kg/m3."""
    if not density:
        return None
    if unit in (None, "", "kg/L"):
        return float(density)
    if unit == "kg/m3":
        return float(density) / 1000.0
    raise UnitError(f"Density unit {unit} not supported")
