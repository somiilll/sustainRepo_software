// Same keys as backend engine/units.py. The backend converts them.
export const NCV_UNITS = { "TJ/unit": "TJ per activity unit", "TJ/t": "TJ/t", "GJ/t": "GJ/t", "MJ/kg": "MJ/kg", "kcal/kg": "kcal/kg", "TJ/m3": "TJ/m³", "GJ/m3": "GJ/m³", "MJ/m3": "MJ/m³", "MJ/L": "MJ/L" };
export const ENERGY_EF_UNITS = { "tCO2/TJ": "tCO₂/TJ", "kgCO2/GJ": "kgCO₂/GJ", "gCO2/MJ": "gCO₂/MJ", "kgCO2/TJ": "kgCO₂/TJ" };
export const ACTIVITY_EF_UNITS = { "tCO2/unit": "tCO₂ per activity unit", "tCO2/t": "tCO₂/t", "kgCO2/kg": "kgCO₂/kg", "kgCO2/t": "kgCO₂/t", "tCO2/m3": "tCO₂/m³", "kgCO2/m3": "kgCO₂/m³", "kgCO2/L": "kgCO₂/L" };
export const EF_UNITS = { ...ENERGY_EF_UNITS, ...ACTIVITY_EF_UNITS };
export const CC_UNITS = { "tC/unit": "tC per activity unit", "tC/t": "tC/t", "%": "% of mass", "tC/m3": "tC/m³", "kgC/m3": "kgC/m³", "kgC/L": "kgC/L" };
export const FUEL_METHODS = { ncv_ef: "NCV × EF", mass_balance: "Mass balance" };
export const BIOMASS_CRITERIA = { met: "Criteria met", not_met: "Not confirmed" };
export const OWN_KEYS = ["ncv", "ncv_unit", "ef", "ef_unit", "of", "carbon_content", "cc_unit"];
