"""Built-in emission factor library (free / public sources), GWP100 IPCC AR6.

Every factor carries a `quality` flag:
- "calculated":  derived here from published constants (IPCC 2006 defaults x AR6 GWPs, stoichiometry). Reproducible.
- "official":    a published national / regulatory value.
- "indicative":  a rounded public industry-average value used as a starting point. Replace with your own,
                 a supplier-specific PCF, or a licensed database before external disclosure (ISO 14067 6.3.5).

Fields: id, name, category, unit (base unit of the factor), co2e (kg CO2e per unit, fossil + LUC, excludes
biogenic CO2), biogenic_co2 (kg biogenic CO2 emitted per unit, reported separately), biogenic_c (kg biogenic
carbon contained per kg of material, for removals), luc (kg CO2e dLUC per unit, included in co2e),
region, year, source, quality, alt_units ({unit: base units per 1 unit}), material_class (materials only).
"""
from functools import lru_cache

GWP_AR6 = {"CO2": 1.0, "CH4_fossil": 29.8, "CH4_non_fossil": 27.0, "N2O": 273.0}
GWP_SET = "IPCC AR6 GWP100"


# ------------------------------------------------------------------ fuels (IPCC 2006 Vol.2 defaults)
# (name, CO2 t/TJ, CH4 kg/TJ, N2O kg/TJ, NCV GJ/t, density kg/L or None, biogenic?)
_FUELS = [
    ("fuel-diesel", "Diesel / gas oil", 74.1, 3, 0.6, 43.0, 0.84, False),
    ("fuel-petrol", "Motor gasoline (petrol)", 69.3, 3, 0.6, 44.3, 0.74, False),
    ("fuel-lpg", "Liquefied petroleum gas (LPG)", 63.1, 1, 0.1, 47.3, 0.54, False),
    ("fuel-fo", "Residual fuel oil (furnace oil)", 77.4, 3, 0.6, 40.4, 0.98, False),
    ("fuel-ng", "Natural gas", 56.1, 1, 0.1, 48.0, None, False),
    ("fuel-coal", "Coal – other bituminous", 94.6, 10, 1.5, 25.8, None, False),
    ("fuel-petcoke", "Petroleum coke", 97.5, 3, 0.6, 32.5, None, False),
    ("fuel-wood", "Wood / wood waste (biomass)", 112.0, 30, 4, 15.6, None, True),
]


def _fuels() -> list[dict]:
    out = []
    for fid, name, co2, ch4, n2o, ncv, dens, bio in _FUELS:
        ch4_gwp = GWP_AR6["CH4_non_fossil" if bio else "CH4_fossil"]
        non_co2 = (ch4 * ch4_gwp + n2o * GWP_AR6["N2O"]) / 1000  # kg CO2e / GJ
        per_gj = non_co2 if bio else co2 + non_co2
        alt = {"MJ": 0.001, "kWh": 0.0036, "MWh": 3.6, "TJ": 1000, "kg": ncv / 1000, "t": ncv}
        if dens:
            alt["L"] = ncv / 1000 * dens
            alt["m3"] = ncv * dens
        if fid == "fuel-ng":
            alt["m3"] = 0.0356  # GJ per Nm3 (NCV 35.6 MJ/Nm3, as used in SustainRepo GHG logs)
        out.append({
            "id": fid, "name": f"{name} – combustion", "category": "fuel", "unit": "GJ", "co2e": round(per_gj, 4),
            "biogenic_co2": co2 if bio else 0.0, "region": "Global", "year": 2006,
            "source": "IPCC 2006 Guidelines Vol.2 Tab. 1.2/1.4/2.3 defaults × AR6 GWP100 (combustion only, excl. upstream)",
            "quality": "calculated", "alt_units": alt,
            "notes": f"CO2 {co2} t/TJ, CH4 {ch4} kg/TJ, N2O {n2o} kg/TJ, NCV {ncv} GJ/t" + (f", density {dens} kg/L" if dens else ""),
        })
    return out


# ------------------------------------------------------------------ electricity (location-based, generation)
# kg CO2e / kWh at generation; td = default transmission & distribution loss share.
_GRID = [
    ("India", 0.727, 0.15, 2024, "CEA CO2 Baseline Database for the Indian Power Sector (v20, FY 2023-24), weighted average", "official"),
    ("United Kingdom", 0.20705, 0.0895, 2024, "UK DESNZ GHG conversion factors 2024 – electricity generation; T&D share from DESNZ T&D factor", "official"),
    ("China", 0.58, 0.05, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("United States", 0.38, 0.05, 2023, "Indicative national average (US EPA eGRID / EIA, rounded)", "indicative"),
    ("Germany", 0.38, 0.04, 2023, "Indicative national average (UBA / public grid statistics, rounded)", "indicative"),
    ("France", 0.056, 0.06, 2023, "Indicative national average (RTE / public grid statistics, rounded)", "indicative"),
    ("Italy", 0.33, 0.06, 2023, "Indicative national average (ISPRA / public grid statistics, rounded)", "indicative"),
    ("Spain", 0.17, 0.08, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Poland", 0.66, 0.06, 2023, "Indicative national average (KOBiZE / public grid statistics, rounded)", "indicative"),
    ("Netherlands", 0.32, 0.05, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Japan", 0.48, 0.04, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("South Korea", 0.43, 0.035, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Viet Nam", 0.47, 0.065, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Indonesia", 0.68, 0.09, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Thailand", 0.55, 0.06, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Malaysia", 0.60, 0.06, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Bangladesh", 0.58, 0.10, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Türkiye", 0.44, 0.10, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Brazil", 0.10, 0.15, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Mexico", 0.42, 0.13, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("South Africa", 0.71, 0.09, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Australia", 0.55, 0.05, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Canada", 0.13, 0.07, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Saudi Arabia", 0.57, 0.07, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("United Arab Emirates", 0.42, 0.07, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Egypt", 0.47, 0.12, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("Sri Lanka", 0.50, 0.09, 2023, "Indicative national average (public grid statistics, rounded)", "indicative"),
    ("EU-27", 0.24, 0.06, 2023, "Indicative EU-27 average (EEA / public grid statistics, rounded)", "indicative"),
    ("Global", 0.48, 0.08, 2023, "Indicative world average (public grid statistics, rounded)", "indicative"),
]


def grid_id(country: str) -> str:
    return "elec-" + "".join(ch.lower() if ch.isalnum() else "-" for ch in country).strip("-")


def _grid() -> list[dict]:
    return [{
        "id": grid_id(c), "name": f"Grid electricity – {c}", "category": "electricity", "unit": "kWh", "co2e": v,
        "td_loss": td, "region": c, "year": y, "source": src, "quality": q, "alt_units": {"MWh": 1000, "GJ": 277.778, "MJ": 0.277778},
        "notes": "Location-based, generation only. T&D losses are added on top using the line's loss share.",
    } for c, v, td, y, src, q in _GRID]


# ------------------------------------------------------------------ materials (cradle-to-gate, per kg)
# (id, name, kgCO2e/kg, material_class, biogenic C kg/kg, region, year, source, eol_incineration id)
_MATERIALS = [
    ("mat-steel-avg", "Steel – global average (crude steel)", 1.92, "metal", 0, "Global", 2023, "worldsteel Sustainability Indicators (global CO2 intensity)", None),
    ("mat-steel-bof", "Steel – BF-BOF route, hot-rolled", 2.33, "metal", 0, "Global", 2021, "worldsteel LCI data, BF-BOF route (rounded)", None),
    ("mat-steel-eaf", "Steel – EAF route (scrap based)", 0.70, "metal", 0, "Global", 2021, "worldsteel LCI data, EAF route (rounded)", None),
    ("mat-steel-stainless", "Stainless steel – austenitic (304)", 2.90, "metal", 0, "Global", 2021, "ISSF stainless steel LCI (rounded)", None),
    ("mat-al-primary", "Aluminium – primary ingot, global average", 16.0, "metal", 0, "Global", 2022, "International Aluminium Institute (cradle-to-gate, incl. electricity, rounded)", None),
    ("mat-al-recycled", "Aluminium – secondary (recycled) ingot", 0.60, "metal", 0, "Global", 2022, "International Aluminium Institute / European Aluminium (rounded)", None),
    ("mat-copper", "Copper cathode", 4.10, "metal", 0, "Global", 2023, "International Copper Association LCA (rounded)", None),
    ("mat-brass", "Brass (CuZn37)", 3.00, "metal", 0, "Global", 2020, "Public LCA literature average (rounded)", None),
    ("mat-zinc", "Zinc – special high grade", 3.60, "metal", 0, "Global", 2022, "International Zinc Association (rounded)", None),
    ("mat-pp", "Polypropylene (PP) granulate", 1.63, "plastic", 0, "Europe", 2014, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pe-pp"),
    ("mat-hdpe", "High-density polyethylene (HDPE) granulate", 1.80, "plastic", 0, "Europe", 2014, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pe-pp"),
    ("mat-ldpe", "Low-density polyethylene (LDPE) granulate / film", 1.87, "plastic", 0, "Europe", 2014, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pe-pp"),
    ("mat-pet", "PET – bottle grade granulate", 2.15, "plastic", 0, "Europe", 2017, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pet"),
    ("mat-pvc", "PVC – suspension polymer", 1.99, "plastic", 0, "Europe", 2015, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pvc"),
    ("mat-ps", "Polystyrene (GPPS)", 3.40, "plastic", 0, "Europe", 2015, "PlasticsEurope Eco-profile (rounded)", "eol-incin-ps"),
    ("mat-abs", "Acrylonitrile butadiene styrene (ABS)", 3.76, "plastic", 0, "Europe", 2015, "PlasticsEurope Eco-profile (rounded)", "eol-incin-abs"),
    ("mat-pc", "Polycarbonate (PC)", 3.40, "plastic", 0, "Europe", 2019, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pc"),
    ("mat-pmma", "PMMA (acrylic) sheet / granulate", 3.80, "plastic", 0, "Europe", 2015, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pmma"),
    ("mat-pa6", "Polyamide 6 (PA6 / nylon)", 6.70, "plastic", 0, "Europe", 2014, "PlasticsEurope Eco-profile (rounded)", "eol-incin-pa"),
    ("mat-rubber-synth", "Synthetic rubber (SBR)", 3.00, "plastic", 0, "Global", 2020, "Public LCA literature average (rounded)", "eol-incin-pe-pp"),
    ("mat-glass-container", "Glass – container", 0.85, "glass", 0, "Europe", 2016, "FEVE container glass LCA (rounded)", None),
    ("mat-glass-flat", "Glass – flat / float", 1.20, "glass", 0, "Europe", 2018, "Glass for Europe (rounded)", None),
    ("mat-corrugated", "Corrugated board (cardboard boxes)", 0.60, "paper", 0.40, "Europe", 2021, "FEFCO European corrugated board LCA (rounded)", None),
    ("mat-kraft", "Kraft paper / paper bags", 0.90, "paper", 0.40, "Europe", 2020, "CEPI / public LCA literature (rounded)", None),
    ("mat-paper-graphic", "Paper – virgin graphic paper", 1.10, "paper", 0.40, "Europe", 2020, "CEPI / public LCA literature (rounded)", None),
    ("mat-wood-softwood", "Sawn softwood (kiln dried)", 0.11, "wood", 0.50, "Europe", 2020, "Public EPD averages (fossil part, rounded)", None),
    ("mat-wood-pallet", "Wooden pallet (EUR)", 0.12, "wood", 0.50, "Europe", 2020, "Public EPD averages (fossil part, rounded)", None),
    ("mat-cement-cem1", "Cement – Portland CEM I", 0.83, "mineral", 0, "Global", 2022, "GCCA GNR (rounded)", None),
    ("mat-concrete", "Ready-mix concrete C30/37", 0.13, "mineral", 0, "Global", 2022, "Public EPD averages (rounded)", None),
    ("mat-ammonia", "Ammonia (natural gas SMR)", 2.40, "other", 0, "Global", 2021, "IEA Ammonia Technology Roadmap (rounded)", None),
    ("mat-hydrogen-grey", "Hydrogen – grey (SMR, natural gas)", 10.5, "other", 0, "Global", 2021, "IEA Global Hydrogen Review (rounded)", None),
]


def _materials() -> list[dict]:
    return [{
        "id": i, "name": n, "category": "material", "unit": "kg", "co2e": v, "material_class": cls, "biogenic_c": bc,
        "region": r, "year": y, "source": s, "quality": "indicative", "alt_units": {"g": 0.001, "t": 1000},
        "eol_incineration": inc,
    } for i, n, v, cls, bc, r, y, s, inc in _MATERIALS]


# ------------------------------------------------------------------ transport (kg CO2e / tonne-km, WTW)
_TRANSPORT = [
    ("tr-road-artic", "Road – articulated truck >33 t, average laden", 0.080, "road"),
    ("tr-road-hgv", "Road – HGV, all types average laden", 0.107, "road"),
    ("tr-road-rigid", "Road – rigid truck 7.5–17 t", 0.200, "road"),
    ("tr-road-van", "Road – light commercial van (<3.5 t)", 0.600, "road"),
    ("tr-rail", "Rail – freight train (average)", 0.028, "rail"),
    ("tr-sea-container", "Sea – container ship (average)", 0.016, "sea"),
    ("tr-sea-bulk", "Sea – bulk carrier (average)", 0.0035, "sea"),
    ("tr-inland", "Inland waterway – barge", 0.030, "inland"),
    ("tr-air-long", "Air freight – long haul (excl. radiative forcing)", 0.600, "air"),
    ("tr-air-short", "Air freight – short haul (excl. radiative forcing)", 1.150, "air"),
]


def _transport() -> list[dict]:
    return [{
        "id": i, "name": n, "category": "transport", "unit": "tkm", "co2e": v, "mode": m, "region": "Global", "year": 2024,
        "source": "UK DESNZ 2024 freighting goods / GLEC Framework defaults (well-to-wheel, rounded)", "quality": "indicative",
        "alt_units": {"kgkm": 0.001},
    } for i, n, v, m in _TRANSPORT]


# ------------------------------------------------------------------ end of life & waste (per kg treated)
# Incineration of plastics: fossil carbon content x 44/12, computed here (stoichiometry) + 0.02 transport/handling.
_POLYMER_C = {"pe-pp": ("PE / PP", 0.857), "pet": ("PET", 0.625), "pvc": ("PVC", 0.384), "ps": ("PS", 0.923),
              "abs": ("ABS", 0.850), "pc": ("PC", 0.756), "pmma": ("PMMA", 0.600), "pa": ("PA6 / nylon", 0.637)}


def _eol() -> list[dict]:
    rows = [
        ("eol-landfill-inert", "Landfill – inert (metals, glass, minerals, plastics)", 0.009, "indicative", "UK DESNZ 2024 waste disposal (rounded)", 0),
        ("eol-landfill-paper", "Landfill – paper & cardboard (degradable)", 1.04, "indicative", "UK DESNZ 2024 waste disposal (rounded; includes landfill CH4)", 0),
        ("eol-landfill-mixed", "Landfill – mixed commercial & industrial waste", 0.47, "indicative", "UK DESNZ 2024 waste disposal (rounded)", 0),
        ("eol-recycling", "Recycling – collection & sorting (cut-off, no credit)", 0.021, "indicative", "UK DESNZ 2024 open-loop / closed-loop recycling (rounded)", 0),
        ("eol-incin-inert", "Incineration – inert fraction (metals, glass)", 0.021, "indicative", "UK DESNZ 2024 combustion (transport & handling only)", 0),
        ("eol-incin-paper", "Incineration – paper, cardboard, wood (biogenic CO2 reported separately)", 0.021, "indicative",
         "UK DESNZ 2024 combustion; biogenic CO2 = carbon content x 44/12", 1.47),
    ]
    out = [{"id": i, "name": n, "category": "waste", "unit": "kg", "co2e": v, "quality": q, "source": s, "biogenic_co2": b,
            "region": "Global", "year": 2024, "alt_units": {"g": 0.001, "t": 1000}} for i, n, v, q, s, b in rows]
    for key, (label, c) in _POLYMER_C.items():
        out.append({"id": f"eol-incin-{key}", "name": f"Incineration – {label} (fossil carbon)", "category": "waste", "unit": "kg",
                    "co2e": round(c * 44 / 12 + 0.021, 3), "quality": "calculated", "region": "Global", "year": 2024,
                    "source": f"Stoichiometric: carbon content {c:.3f} kg C/kg × 44/12, + 0.021 handling (DESNZ)",
                    "alt_units": {"g": 0.001, "t": 1000}, "biogenic_co2": 0})
    return out


# ------------------------------------------------------------------ water & refrigerants
def _other() -> list[dict]:
    rows = [
        {"id": "water-supply", "name": "Water supply (mains)", "category": "water", "unit": "m3", "co2e": 0.149, "quality": "indicative",
         "source": "UK DESNZ water supply (rounded)", "alt_units": {"L": 0.001, "kL": 1}},
        {"id": "water-treatment", "name": "Wastewater treatment", "category": "water", "unit": "m3", "co2e": 0.272, "quality": "indicative",
         "source": "UK DESNZ water treatment (rounded)", "alt_units": {"L": 0.001, "kL": 1}},
    ]
    for rid, name, gwp in [("r134a", "R-134a", 1530), ("r410a", "R-410A (50% R-32 / 50% R-125)", 2255.5),
                           ("r32", "R-32", 771), ("r404a", "R-404A (44% R-125 / 52% R-143a / 4% R-134a)", 4728.4),
                           ("sf6", "SF6", 25200)]:
        rows.append({"id": f"ref-{rid}", "name": f"Refrigerant / gas leakage – {name}", "category": "refrigerant", "unit": "kg",
                     "co2e": gwp, "quality": "calculated", "source": "IPCC AR6 WG1 Ch.7 GWP100 (blends by mass fraction)",
                     "alt_units": {"g": 0.001}})
    for r in rows:
        r.setdefault("region", "Global"); r.setdefault("year", 2024 if r["category"] == "water" else 2021)
    return rows


@lru_cache
def builtin() -> tuple[dict, ...]:
    rows = _fuels() + _grid() + _materials() + _transport() + _eol() + _other()
    for r in rows:
        r.setdefault("biogenic_co2", 0.0)
        r.setdefault("biogenic_c", 0.0)
        r.setdefault("luc", 0.0)
        r.setdefault("alt_units", {})
        r["builtin"] = True
    return tuple(rows)


def builtin_by_id() -> dict[str, dict]:
    return {r["id"]: r for r in builtin()}


CATEGORIES = ("material", "electricity", "fuel", "transport", "waste", "water", "refrigerant", "custom")

# Default end-of-life treatment shares by material class (cut-off approach: recycling carries only collection/sorting).
DEFAULT_EOL_MIX = {
    "metal": {"recycling": 0.80, "landfill": 0.20, "incineration": 0.0},
    "plastic": {"recycling": 0.30, "landfill": 0.30, "incineration": 0.40},
    "paper": {"recycling": 0.70, "landfill": 0.15, "incineration": 0.15},
    "glass": {"recycling": 0.70, "landfill": 0.30, "incineration": 0.0},
    "wood": {"recycling": 0.30, "landfill": 0.30, "incineration": 0.40},
    "mineral": {"recycling": 0.50, "landfill": 0.50, "incineration": 0.0},
    "other": {"recycling": 0.0, "landfill": 1.0, "incineration": 0.0},
}
