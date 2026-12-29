"""A fuel row must carry its quantity in a unit its emission factor accepts; energy or mass/volume are bridged with the fuel's own calorific value and density."""
from __future__ import annotations

from .decider.factors import _fit
from .units import to_canonical

KWH_TO_GJ = 0.0036


def _tj_per_kg(value: float, unit: str) -> float | None:
    u = (unit or "TJ/kg").lower().replace(" ", "")
    for key, mult in (("tj/kg", 1.0), ("gj/kg", 1e-3), ("mj/kg", 1e-6), ("kj/kg", 1e-9), ("gj/tonne", 1e-6), ("gj/t", 1e-6), ("mj/tonne", 1e-9), ("mj/t", 1e-9)):
        if key in u:
            return value * mult
    return None


def convert(entry: dict, qty: float, unit: str) -> tuple[str, float | None, str | None, str | None]:
    """('ok'|'mismatch', quantity, unit, note) in a unit the factor allows."""
    allowed = entry.get("allowed_units") or []
    q, cu, dim, _ = to_canonical(qty, unit)
    st, q2, u2 = _fit(allowed, q if cu else qty, cu or unit, dim)
    if st != "mismatch":
        return st, q2, u2, None
    if q is None:
        return "mismatch", None, None, None
    dens = float(entry.get("density") or 0)
    name = entry.get("name")
    kg = None
    if dim == "energy" and entry.get("calorific_value"):
        cv = _tj_per_kg(float(entry["calorific_value"]), entry.get("calorific_value_unit"))
        if cv:
            kg = q * KWH_TO_GJ / (cv * 1000)
            note = f"{qty:,.1f} {unit} = {kg:,.0f} kg using the calorific value of {name}"
    elif dim == "mass" and dens:
        st, q2, u2 = _fit(allowed, q / dens, "L", "volume")
        return (st, q2, u2, f"{q:,.0f} kg / {dens:.4g} kg/L = {q / dens:,.0f} L (density of {name})") if st == "ok" else ("mismatch", None, None, None)
    elif dim == "volume" and dens:
        st, q2, u2 = _fit(allowed, q * dens, "kg", "mass")
        return (st, q2, u2, f"{q:,.0f} L x {dens:.4g} kg/L = {q * dens:,.0f} kg (density of {name})") if st == "ok" else ("mismatch", None, None, None)
    if kg is None:
        return "mismatch", None, None, None
    st, q2, u2 = _fit(allowed, kg, "kg", "mass")
    if st != "ok" and dens:
        st, q2, u2 = _fit(allowed, kg / dens, "L", "volume")
        note += f", then {dens:.4g} kg/L density = {kg / dens:,.0f} L"
    return (st, q2, u2, note) if st == "ok" else ("mismatch", None, None, None)


def apply(row: dict, entry: dict | None) -> None:
    """Put the main fuel quantity of `row` into a unit its factor accepts, or mark the line as needing input."""
    calc = row.get("calc") or {}
    f = calc.get("fields") or {}
    if not entry or not entry.get("allowed_units") or f.get("qty") is None or not f.get("qty_unit"):
        return
    st, q2, u2, note = convert(entry, float(f["qty"]), f["qty_unit"])
    if st == "ok":
        calc["fields"] = {**f, "qty": q2, "qty_unit": u2}
        if (q2, u2) != (f["qty"], f["qty_unit"]):
            row["quantity"], row["unit"] = q2, u2
            row["dimension"] = to_canonical(q2, u2)[2]
        if note:
            calc["info"] = [*(calc.get("info") or []), note]
        return
    allowed = ", ".join(entry["allowed_units"])
    calc.update(fields={}, formula_id=None, status="incomplete", missing=[f"Quantity in {allowed}"],
                notes=[*(calc.get("notes") or []), f"Unit '{f['qty_unit']}' does not fit '{entry['name']}' - allowed: {allowed}"])
