"""Spelled-out unit names read the same as their symbols."""
import pytest

from extractor_core.units import normalize_unit


@pytest.mark.parametrize("raw,unit,factor", [
    ("Kilowatt Hour", "kWh", 1), ("KILOWATT HOURS", "kWh", 1), ("Kilowatt-hour", "kWh", 1), ("kW-hr", "kWh", 1), ("Kw/h", "kWh", 1),
    ("Megawatt hour", "kWh", 1000), ("Metric Tonne", "kg", 1000), ("Standard Cubic Metre", "m3", 1), ("Kilo Litre", "L", 1000), ("Giga Joule", "kWh", 277.778),
])
def test_spelled_units(raw, unit, factor):
    n = normalize_unit(raw)
    assert n and n["unit"] == unit and n["factor"] == pytest.approx(factor)


def test_unknown_stays_unknown():
    assert normalize_unit("Kilowatt") is None
