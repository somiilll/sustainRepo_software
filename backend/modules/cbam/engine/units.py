"""Units a user may enter fuel parameters in, and their conversion to what the calculation uses.
The keys are the same strings as the UI's option lists in frontend fuelUnits.js."""

# activity unit -> (dimension, size of one unit in the base unit: t for mass, m3 for volume)
QUANTITY = {"t": ("mass", 1.0), "kg": ("mass", 1e-3), "g": ("mass", 1e-6), "L": ("volume", 1e-3), "kl": ("volume", 1.0), "m3": ("volume", 1.0), "Nm3": ("volume", 1.0)}

# unit -> (dimension, factor to the base: TJ per base unit, tCO2 per base unit, tC per base unit). Dimension None: already per activity unit.
NCV = {"TJ/unit": (None, 1.0), "TJ/t": ("mass", 1.0), "GJ/t": ("mass", 1e-3), "MJ/kg": ("mass", 1e-3), "kcal/kg": ("mass", 4.1868e-6),
       "TJ/m3": ("volume", 1.0), "GJ/m3": ("volume", 1e-3), "MJ/m3": ("volume", 1e-6), "MJ/L": ("volume", 1e-3)}
EF_PER_ACTIVITY = {"tCO2/unit": (None, 1.0), "tCO2/t": ("mass", 1.0), "kgCO2/kg": ("mass", 1.0), "kgCO2/t": ("mass", 1e-3),
                   "tCO2/m3": ("volume", 1.0), "kgCO2/m3": ("volume", 1e-3), "kgCO2/L": ("volume", 1.0)}
CARBON_CONTENT = {"%": ("mass", 0.01)}
# unit -> factor to tCO2/TJ (needs an NCV)
EF_PER_ENERGY = {"tCO2/TJ": 1.0, "kgCO2/GJ": 1.0, "gCO2/MJ": 1.0, "kgCO2/TJ": 1e-3}


def per_activity_unit(value: float, table: dict, unit: str | None, activity_unit: str) -> float | None:
    """The value as it is for one activity unit (t, L, m3 ...). A missing unit means the first in the table. None when the unit's dimension does not fit the activity unit."""
    dim, factor = table.get(unit) or next(iter(table.values()))
    if dim is None:
        return value * factor
    activity_dim, size = QUANTITY.get(activity_unit, (None, 1.0))
    return value * factor * size if dim == activity_dim else None

# unit of an own electricity emission factor -> factor to tCO2 per MWh
EF_ELECTRICITY = {"tCO2/MWh": 1.0, "kgCO2/MWh": 1e-3, "kgCO2/kWh": 1.0, "gCO2/kWh": 1e-3}


# Units a quantity may be entered in -> factor to the unit the calculation uses (t, MWh, TJ).
MASS = {"t": 1.0, "kg": 1e-3, "g": 1e-6}
ELECTRICITY = {"MWh": 1.0, "kWh": 1e-3, "GWh": 1e3}
HEAT = {"TJ": 1.0, "GJ": 1e-3, "MJ": 1e-6, "MWh": 0.0036}
MASS_TYPES = ("raw_material", "intermediate_product", "precursor_product", "final_product", "co_product", "by_product")


def quantity_table(io_type: str) -> dict | None:
    """The unit table of an input or output type. None when the quantity has one fixed unit."""
    return MASS if io_type in MASS_TYPES else ELECTRICITY if io_type == "electricity" else HEAT if io_type == "heat" else None


def in_base_unit(io: dict) -> dict:
    """The row with its quantity (and any quantity used outside the route) in the unit the calculation uses."""
    table = quantity_table(io.get("type"))
    factor = table.get(io.get("unit"), 1.0) if table else 1.0
    if factor == 1.0:
        return io
    scaled = {k: float(io[k]) * factor for k in ("quantity", "outside_quantity") if io.get(k) not in (None, "")}
    return {**io, **scaled, "unit": next(iter(table))}


def shared_in_tonnes(quantities: dict | None, unit_of: dict | None) -> dict:
    """Run-level totals of shared inputs in tonnes, whatever unit each was entered in."""
    return {k: (float(v) * MASS.get((unit_of or {}).get(k), 1.0) if v not in (None, "") else v) for k, v in (quantities or {}).items()}


# Emission factor units on an energy basis -> tCO2/TJ.
EF_PER_ENERGY = {"tCO2/TJ": 1.0, "kgCO2/GJ": 1.0, "gCO2/MJ": 1.0, "kgCO2/TJ": 1e-3}
