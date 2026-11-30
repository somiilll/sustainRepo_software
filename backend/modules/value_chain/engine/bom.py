"""Read a bill of materials in any layout and propose material lines. The supplier checks every row before it is used.

Rules first (header aliases, unit conversion to kg, keyword -> material). The AI is asked only for rows the rules cannot map.
"""
import re

from .factors_import import read_table
from .units import MASS

ALIASES = {
    "name": ["name", "description", "component", "part", "part name", "material", "item", "bezeichnung", "benennung"],
    "mass": ["mass", "weight", "net weight", "qty", "quantity", "amount", "gewicht", "menge"],
    "unit": ["unit", "uom", "einheit", "weight unit"],
    "material": ["material", "material type", "werkstoff", "grade"],
}
# keyword -> material key (public starter keys). First match wins, so specific words come first.
KEYWORDS: list[tuple[str, list[str]]] = [
    ("stainless_steel", ["stainless", "inox", "edelstahl", "1.4301", "304", "316"]),
    ("steel_recycled", ["recycled steel", "eaf steel"]),
    ("cast_iron", ["cast iron", "gray iron", "grey iron", "ductile", "gusseisen", "gg20", "gjs"]),
    ("steel_primary", ["steel", "stahl", "s235", "s355", "c45", "42crmo4"]),
    ("aluminium_recycled", ["recycled alumin", "secondary alumin"]),
    ("aluminium_primary", ["alumin", "alu ", "alu-", "almg", "al6061", "al 6061", "adc12"]),
    ("brass", ["brass", "messing", "cuzn"]),
    ("copper", ["copper", "kupfer", "cu-"]),
    ("zinc", ["zinc", "zink"]),
    ("pa66", ["pa66", "pa 66", "nylon 66", "nylon 6.6"]),
    ("pa6", ["pa6", "pa 6", "nylon", "polyamide"]),
    ("pp", ["polypropylene", " pp", "pp-", "pp "]),
    ("pe_hd", ["hdpe", "pe-hd", "pe hd"]),
    ("pe_ld", ["ldpe", "pe-ld", "pe film"]),
    ("pvc", ["pvc"]),
    ("pet", ["pet ", "polyester"]),
    ("abs", ["abs"]),
    ("pc", ["polycarbonate", " pc "]),
    ("pu_foam", ["polyurethane", "pu foam", "foam"]),
    ("rubber_synthetic", ["epdm", "nbr", "sbr", "synthetic rubber"]),
    ("rubber_natural", ["natural rubber", "rubber", "gummi"]),
    ("glass_laminated", ["laminated glass", "windshield", "windscreen"]),
    ("glass_flat", ["glass", "glas"]),
    ("paper_cardboard", ["cardboard", "paper", "karton"]),
    ("wood", ["wood", "holz", "plywood"]),
    ("cement", ["cement", "concrete"]),
    ("paint", ["paint", "coating", "lacquer", "lack"]),
]


def guess_material(text: str) -> str:
    t = f" {str(text or '').lower()} "
    for key, words in KEYWORDS:
        if any(w in t for w in words):
            return key
    return ""


def _find(headers: list[str], field: str) -> str | None:
    low = {h.lower().strip(): h for h in headers if h}
    for a in ALIASES[field]:
        if a in low:
            return low[a]
    for h in headers:                      # partial match as a second chance
        if h and any(a in h.lower() for a in ALIASES[field]):
            return h
    return None


def _number(v) -> float | None:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r"-?\d+(?:[.,]\d+)?", str(v))
    return float(m.group().replace(",", ".")) if m else None


def parse_bom(raw: bytes, filename: str) -> dict:
    headers, rows = read_table(raw, filename)
    if not headers or not rows:
        return {"lines": [], "message": "The file has no rows."}
    c_name, c_mass, c_unit, c_mat = (_find(headers, k) for k in ("name", "mass", "unit", "material"))
    if c_mass is None:
        return {"lines": [], "message": "No weight column found. Name the column 'weight' or 'mass'.", "headers": headers}
    out, notes = [], []
    for i, r in enumerate(rows[:300], start=2):
        mass = _number(r.get(c_mass))
        if mass is None or mass <= 0:
            continue
        unit = str(r.get(c_unit) or "").strip() if c_unit else ""
        if not unit:                                      # unit may be written in the weight cell: "250 g"
            m = re.search(r"[A-Za-z]+\s*$", str(r.get(c_mass) or ""))
            unit = m.group().strip() if m else "kg"
        factor = MASS.get(unit.lower() if unit.lower() in ("kg", "g", "t", "lb") else unit)
        if factor is None:
            notes.append(f"Row {i}: unit '{unit}' is not a weight, row skipped")
            continue
        text = " ".join(str(r.get(c) or "") for c in (c_mat, c_name) if c)
        out.append({"name": str(r.get(c_name) or r.get(c_mat) or f"Row {i}").strip()[:160], "mass_kg": round(mass * factor, 6),
                    "material_key": guess_material(text), "source_text": text.strip()[:160], "source_unit": unit or "kg", "row": i})
    return {"lines": out, "message": "; ".join(notes[:5]), "headers": headers}
