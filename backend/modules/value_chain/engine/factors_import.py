"""Turn source files into factor candidates. Pure functions, no database access.

Fuel workbook (IPCC 2006 fuels by sector + AR6 GWPs):
    kg CO2e per kg fuel = CV (TJ/kg) x ( CO2 + CH4 x GWP_CH4 + N2O x GWP_N2O )     [CO2, CH4, N2O in kg/TJ]
    Biogenic rows: the CO2 term is NOT added. It is kept apart as `biogenic_co2` (kg per kg fuel).
    GWP_CH4 is 29.8 for fossil rows and 27 for biogenic (non-fossil) rows, read from the Fugitive sheet.
Refrigerants: every gas on the Fugitive sheet becomes a factor `refrigerant` with kg CO2e per kg leaked = GWP.
"""
import csv
import io
import re
from pathlib import Path

import openpyxl

from .units import density_to_kg_per_l

DATA = Path(__file__).resolve().parent.parent / "data"
FUEL_SHEET, FUGITIVE_SHEET = "Stationary & Mobile", "Fugitive"
SECTORS = ["Energy", "Manufacturing", "Commercial", "Residential"]
CATEGORIES = ["fuel", "electricity", "material", "transport", "packaging", "waste", "refrigerant"]
FUEL_BASE_UNIT = "kg"


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(text).lower()).strip("_")


def _num(v) -> float | None:
    if v in (None, ""):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def is_fuel_workbook(wb) -> bool:
    return FUEL_SHEET in wb.sheetnames and FUGITIVE_SHEET in wb.sheetnames


def _gwps(wb) -> dict:
    """GWP values for methane (fossil / non-fossil) and N2O from the Fugitive sheet."""
    ws = wb[FUGITIVE_SHEET]
    out = {}
    for r in ws.iter_rows(min_row=2, values_only=True):
        name, gwp = str(r[0] or ""), _num(r[6])
        if gwp is None:
            continue
        low = name.lower()
        if low.startswith("ch4") and "non-fossil" in low:
            out["ch4_nonfossil"] = gwp
        elif low.startswith("ch4") and "fossil" in low:
            out["ch4_fossil"] = gwp
        elif low.startswith("n2o"):
            out["n2o"] = gwp
    missing = {"ch4_nonfossil", "ch4_fossil", "n2o"} - set(out)
    if missing:
        raise ValueError(f"Fugitive sheet has no GWP for: {', '.join(sorted(missing))}")
    return out


def fuel_factors_from_workbook(wb) -> tuple[list[dict], list[str]]:
    gw = _gwps(wb)
    warnings: list[str] = []
    out: list[dict] = []
    ws = wb[FUEL_SHEET]
    for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        name = r[0]
        if not name:
            continue
        sector, scope = str(r[3] or "").strip(), str(r[5] or "").strip().lower()
        cv, co2, ch4, n2o = _num(r[6]), _num(r[8]), _num(r[9]), _num(r[10])
        if None in (cv, co2, ch4, n2o):
            warnings.append(f"Row {i} ({name}): a value is missing, skipped")
            continue
        biogenic = scope == "biogenic"
        ch4_gwp = gw["ch4_nonfossil"] if biogenic else gw["ch4_fossil"]
        fossil = cv * ((0.0 if biogenic else co2) + ch4 * ch4_gwp + n2o * gw["n2o"])
        dens = density_to_kg_per_l(_num(r[11]), r[12])
        out.append({
            "category": "fuel", "key": slug(name), "name": str(name).strip(), "unit": FUEL_BASE_UNIT,
            "co2e": fossil, "biogenic_co2": cv * co2 if biogenic else 0.0, "country": "", "sector": sector,
            "density_kg_per_l": dens, "allowed_units": [u.strip() for u in str(r[15] or "kg, g, t").split(",")],
            "source": str(r[13] or "IPCC 2006"), "year": 2006,
            "notes": f"CV {cv:g} TJ/kg x (CO2 {co2:g}{' biogenic, not added' if biogenic else ''} + CH4 {ch4:g} x {ch4_gwp:g} + N2O {n2o:g} x {gw['n2o']:g}) kg/TJ. Combustion only.",
        })
    return out, warnings


def refrigerant_factors_from_workbook(wb) -> list[dict]:
    ws = wb[FUGITIVE_SHEET]
    out, seen = [], set()
    for r in ws.iter_rows(min_row=2, values_only=True):
        name, gwp = r[0], _num(r[6])
        if not name or gwp is None:
            continue
        clean = str(name).replace("�", "-").strip()
        key = slug(clean)
        if key in seen:                       # the sheet has two rows with the same name (HG-02, HG-03): keep both
            key = f"{key}_gwp{gwp:g}"
        seen.add(key)
        out.append({"category": "refrigerant", "key": key, "name": clean, "unit": "kg", "co2e": gwp,
                    "biogenic_co2": 0.0, "country": "", "sector": "", "source": str(r[9] or "IPCC AR6 2021"),
                    "year": 2021, "notes": "kg CO2e per kg gas leaked (GWP100)."})
    return out


def parse_fuel_workbook(raw: bytes | Path) -> tuple[list[dict], list[str]]:
    wb = openpyxl.load_workbook(io.BytesIO(raw) if isinstance(raw, bytes) else raw, data_only=True, read_only=False)
    if not is_fuel_workbook(wb):
        raise ValueError(f"Not the fuel workbook: sheets '{FUEL_SHEET}' and '{FUGITIVE_SHEET}' are needed")
    fuels, warnings = fuel_factors_from_workbook(wb)
    return fuels + refrigerant_factors_from_workbook(wb), warnings


def parse_grid_csv(path: Path | None = None) -> list[dict]:
    """Country grid factors (tCO2e per MWh = kg per kWh), from the user's Annex II file."""
    path = path or DATA / "grid_annex_ii.csv"
    out = []
    with open(path, encoding="utf-8-sig", newline="") as f:
        for row in csv.reader(f):
            if len(row) < 3 or row[0].startswith("#") or row[0] == "annex":
                continue
            v = _num(row[2])
            if v is None or row[1].lower().startswith("other countries"):
                continue
            row[1] = row[1].replace("Cura�ao", "Curaçao").replace("T�rkiye", "Türkiye")   # damaged characters in the source file
            out.append({"category": "electricity", "key": "grid", "name": f"Grid electricity, {row[1].strip()}", "unit": "kWh",
                        "co2e": v, "country": row[1].strip(), "sector": "", "source": "Impl. Reg. (EU) 2025/2621 Annex II (IEA)",
                        "year": 2025, "notes": "Licence of the source data: non-commercial use only. Replace before commercial use."})
    return out


def parse_public_csv(path: Path | None = None) -> list[dict]:
    path = path or DATA / "public_factors.csv"
    with open(path, encoding="utf-8-sig", newline="") as f:
        return [normalise_row(r, default_source="Public average") for r in csv.DictReader(f)]


def normalise_row(r: dict, default_source: str = "") -> dict:
    cat = str(r.get("category", "")).strip().lower()
    if cat not in CATEGORIES:
        raise ValueError(f"Unknown category '{cat}'. Use one of: {', '.join(CATEGORIES)}")
    co2e = _num(r.get("co2e"))
    if co2e is None or co2e < 0:
        raise ValueError(f"'{r.get('name') or r.get('key')}': co2e must be a number of 0 or more")
    name = str(r.get("name") or r.get("key") or "").strip()
    if not name or not str(r.get("unit") or "").strip():
        raise ValueError("Every factor needs a name and a unit")
    return {"category": cat, "key": slug(r.get("key") or name), "name": name, "unit": str(r["unit"]).strip(), "co2e": co2e,
            "biogenic_co2": _num(r.get("biogenic_co2")) or 0.0, "country": str(r.get("country") or "").strip(),
            "sector": str(r.get("sector") or "").strip(), "source": str(r.get("source") or default_source).strip(),
            "year": int(_num(r.get("year")) or 0) or None, "notes": str(r.get("notes") or "").strip()}


FIELD_ALIASES = {
    "category": ["category", "type", "group"], "key": ["key", "id", "code"], "name": ["name", "description", "fuel_name", "material"],
    "unit": ["unit", "uom", "unit_of_measure"], "co2e": ["co2e", "kgco2e", "ef", "factor", "emission_factor", "value"],
    "country": ["country", "region", "location"], "source": ["source", "reference"], "year": ["year", "ref_year"],
    "notes": ["notes", "comment", "comments"],
}


def suggest_mapping(headers: list[str]) -> dict:
    low = {h.lower().strip().replace(" ", "_"): h for h in headers if h}
    m = {}
    for field, names in FIELD_ALIASES.items():
        for n in names:
            if n in low:
                m[field] = low[n]
                break
    return m


def read_table(raw: bytes, filename: str) -> tuple[list[str], list[dict]]:
    """Read the first sheet of an xlsx, or a csv, as a list of dicts."""
    if filename.lower().endswith((".xlsx", ".xlsm")):
        ws = openpyxl.load_workbook(io.BytesIO(raw), data_only=True).worksheets[0]
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            return [], []
        headers = [str(h).strip() if h is not None else "" for h in rows[0]]
        return headers, [dict(zip(headers, r)) for r in rows[1:] if any(c not in (None, "") for c in r)]
    text = raw.decode("utf-8-sig", errors="replace")
    rd = csv.DictReader(io.StringIO(text))
    return list(rd.fieldnames or []), list(rd)


def rows_with_mapping(rows: list[dict], mapping: dict, defaults: dict) -> tuple[list[dict], list[str]]:
    out, errors = [], []
    for i, r in enumerate(rows, start=2):
        pick = {f: r.get(col) for f, col in mapping.items() if col}
        for k, v in defaults.items():
            if pick.get(k) in (None, ""):
                pick[k] = v
        try:
            out.append(normalise_row(pick, default_source=defaults.get("source", "")))
        except ValueError as e:
            errors.append(f"Row {i}: {e}")
    return out, errors
