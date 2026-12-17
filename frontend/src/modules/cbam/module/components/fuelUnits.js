// Same keys as backend engine/units.py. The backend converts them.
export const NCV_UNITS = { "TJ/unit": "TJ per activity unit", "TJ/t": "TJ/t", "GJ/t": "GJ/t", "MJ/kg": "MJ/kg", "kcal/kg": "kcal/kg", "TJ/m3": "TJ/m³", "GJ/m3": "GJ/m³", "MJ/m3": "MJ/m³", "MJ/L": "MJ/L" };
export const ENERGY_EF_UNITS = { "tCO2/TJ": "tCO₂/TJ", "kgCO2/GJ": "kgCO₂/GJ", "gCO2/MJ": "gCO₂/MJ", "kgCO2/TJ": "kgCO₂/TJ" };
export const QUANTITY_EF_UNITS = { "tCO2/unit": "tCO₂ per quantity unit", "tCO2/t": "tCO₂/t", "kgCO2/kg": "kgCO₂/kg", "kgCO2/t": "kgCO₂/t", "tCO2/m3": "tCO₂/m³", "kgCO2/m3": "kgCO₂/m³", "kgCO2/L": "kgCO₂/L" };
export const CC_UNITS = { "%": "% of mass", "tC/t": "tC/t", "tC/unit": "tC per quantity unit" };
export const FUEL_METHODS = { ncv_ef: "NCV × EF (per energy)", ef_quantity: "EF per quantity of fuel", mass_balance: "Mass balance" };
export const MASS_UNITS = ["kg", "g", "t"];
export const BIOMASS_CRITERIA = { met: "Criteria met", not_met: "Not confirmed" };
export const OWN_KEYS = ["ncv", "ncv_unit", "ef", "ef_unit", "of", "carbon_content", "cc_unit"];
