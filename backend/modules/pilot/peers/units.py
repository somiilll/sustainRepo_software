"""Turning a printed value and its printed unit into one canonical unit per kind of KPI.

An unrecognised unit returns None: the value is then shown as printed and left out of the
comparison, instead of being compared on a guess.

Units are matched by family (every spelling of "tonne", of "kilolitre" ...), and a scale word
("million", "lakh") is part of the unit, so a cell like "14.23 million tCO2e" needs no special case.
"""
from __future__ import annotations

import re
import unicodedata

CANONICAL = {"money": "₹ crore", "ghg": "tCO2e", "energy": "GJ", "water": "kL", "mass": "tonnes",
             "count": "", "rate": "", "percent": "%",
             "ghg_int": "tCO2e per ₹ crore", "energy_int": "GJ per ₹ crore", "water_int": "kL per ₹ crore", "waste_int": "tonnes per ₹ crore"}

# What an intensity is per: factor from "per <this>" to "per ₹ crore". The numerator is read separately (INTENSITY_NUMERATOR).
_PER_TURNOVER = [(r"millions?|\bmn\b", 10.0), (r"lakhs?|lacs?", 100.0), (r"crores?|\bcr\b", 1.0), (r"₹|\brs\b|\brs\.|inr|rupees?", 1e7)]
INTENSITY_NUMERATOR: dict[str, list[tuple[str, float]]] = {
    "ghg_int": [(r"\bkg\b", 1e-3), (r"kilo ?tonnes?|\bkt\b", 1e3)],
    "energy_int": [(r"\bpj\b", 1e6), (r"\btj\b", 1e3), (r"\bgwh\b", 3600.0), (r"\bmwh\b", 3.6), (r"\bkwh\b", 0.0036), (r"\bmj\b", 1e-3)],
    "water_int": [(r"mega ?lit\w*|\bml\b", 1e3), (r"\blit(re|er)s?\b", 1e-3)],
    "waste_int": [(r"\bkg\b", 1e-3), (r"kilo ?tonnes?|\bkt\b", 1e3)],
}

# Per kind: (pattern, factor to the canonical unit), first match wins. Text is lower-cased with spaces collapsed.
_RULES: dict[str, list[tuple[str, float]]] = {
    "money": [(r"crores?|\bcr\b", 1.0), (r"lakhs?|lacs?\b", 0.01), (r"billions?|\bbn\b", 100.0), (r"millions?|\bmn\b", 0.1),
              (r"thousands?|'000|000s", 1e-4), (r"₹|rs\.?|inr|rupees?", 1e-7)],
    "ghg": [(r"millions?|\bmmt|\bmn\b", 1e6), (r"thousands?|'000|kilo ?tonnes?|\bkt", 1e3), (r"\bkg\w*", 1e-3),
            (r"tco2e?|\btons?\b|tonnes?|\bmt\b|metric|\bt\b", 1.0)],
    "energy": [(r"millions? (gj|giga ?joules?)|\bmn gj", 1e6), (r"\bpj\b|peta\w*", 1e6), (r"\btj\b|tera\w*", 1e3),
               (r"\bgj\b|giga ?joules?", 1.0), (r"\bmj\b|mega ?joules?", 1e-3), (r"\bgwh", 3600.0), (r"\bmwh", 3.6), (r"\bkwh", 0.0036)],
    "water": [(r"millions? (kilo ?lit\w*|kl\b|ki\b|m3|cubic\w*)", 1e6), (r"millions? lit\w*", 1e3), (r"thousands?|'000|\btkl", 1e3),
              (r"\bml\b|mega ?lit\w*", 1e3), (r"\bk[li]\b|kilo ?lit\w*|m3|cubic met\w*", 1.0), (r"\blit(re|er)s?\b", 1e-3)],
    "mass": [(r"millions?|\bmmt", 1e6), (r"thousands?|'000|kilo ?tonnes?|\bkt", 1e3), (r"\bkg\w*", 1e-3),
             (r"\btons?\b|tonnes?|\bmt\b|metric|\bt\b", 1.0)],
}
_RULES.update({k: _PER_TURNOVER for k in INTENSITY_NUMERATOR})
UNIT_KINDS = tuple(_RULES)

# The meanings the AI may name for a printed unit. Code turns a meaning into a factor; the AI never converts a number.
MEANINGS: dict[str, tuple[str, float]] = {          # name -> (dimension, factor to the canonical unit of that dimension)
    "kg": ("mass", 1e-3), "tonnes": ("mass", 1.0), "thousand_tonnes": ("mass", 1e3), "million_tonnes": ("mass", 1e6),
    "litres": ("water", 1e-3), "kl": ("water", 1.0), "megalitres": ("water", 1e3), "thousand_kl": ("water", 1e3), "million_kl": ("water", 1e6),
    "mj": ("energy", 1e-3), "kwh": ("energy", 0.0036), "mwh": ("energy", 3.6), "gwh": ("energy", 3600.0),
    "gj": ("energy", 1.0), "tj": ("energy", 1e3), "pj": ("energy", 1e6),
    "inr": ("money", 1e-7), "inr_thousand": ("money", 1e-4), "inr_lakh": ("money", 1e-2), "inr_million": ("money", 0.1),
    "inr_crore": ("money", 1.0), "inr_billion": ("money", 100.0),
}
DIMENSION = {"ghg": "mass", "mass": "mass", "water": "water", "energy": "energy", "money": "money"}
SCALE_WORDS = ("million", "billion", "lakh", "lac", "crore", "thousand", "mn", "bn", "cr")


def tidy(text: str | None) -> str:
    """One spelling for the characters that differ between PDFs: every dash is '-', subscripts are digits, spaces are single."""
    t = unicodedata.normalize("NFKC", text or "")
    t = re.sub(r"[‐‑‒–—―−]", "-", t)
    return " ".join(t.replace(" ", " ").split())


def parse_value(text: str | None) -> float | None:
    """'55,13,044' -> 5513044.0, '(40)' -> -40.0, '0.423%' -> 0.423. None when the text is not one number."""
    t = tidy(text)
    if t.lower() in ("nil", "zero"):      # how Indian reports print a zero count. A dash is left alone: it can mean "not reported".
        return 0.0
    neg = bool(re.fullmatch(r"\(.*\)", t)) or t.startswith("-")
    m = re.sub(r"[(),₹$%\s]", "", t).lstrip("-+")
    if not re.fullmatch(r"\d+(\.\d+)?", m):
        return None
    return (-1 if neg else 1) * float(m)


def _factor(kind: str, unit: str) -> float | None:
    raw = tidy(unit)
    # "MtCO2e" (capital M, small t) is megatonnes; "MT CO2e" / "MTCO2e" is metric tonnes. Only the case tells them apart.
    if kind in ("ghg", "mass") and re.search(r"(?<![A-Za-z])Mt(?![a-z])", raw):
        return 1e6
    text = raw.lower()
    if kind in INTENSITY_NUMERATOR:
        per = re.split(r"\bper\b|/", text, maxsplit=1)
        den = next((f for p, f in _PER_TURNOVER if re.search(p, per[1] if len(per) > 1 else text)), None)
        num = next((f for p, f in INTENSITY_NUMERATOR[kind] if re.search(p, per[0])), 1.0)
        return None if den is None else num * den
    for pattern, factor in _RULES.get(kind, []):
        if re.search(pattern, text):
            return factor
    return None


def unit_factor(kind: str, unit_text: str | None) -> float | None:
    """The factor to the kind's canonical unit for a printed unit, or None when the unit is not recognised."""
    if kind in ("count", "rate", "percent"):
        return 1.0
    return _factor(kind, unit_text or "")


def meaning_factor(kind: str, meaning: str | None) -> float | None:
    """The factor for a unit meaning named by the AI, or None when it is unknown or of another dimension than the KPI."""
    dim_factor = MEANINGS.get(meaning or "")
    if not dim_factor or DIMENSION.get(kind) != dim_factor[0]:
        return None
    return dim_factor[1]


def to_canonical(kind: str, value: float | None, unit_text: str | None) -> float | None:
    """The value in the kind's canonical unit, or None when the value or the unit cannot be used."""
    if value is None:
        return None
    factor = unit_factor(kind, unit_text)
    return None if factor is None else value * factor


# ---------- a cell that holds one number plus words ----------

_NUMBER = re.compile(r"(?<![A-Za-z])\(?-?\d[\d,]*(?:\.\d+)?\)?")   # digits glued to letters (the 2 of "tCO2e") are not a figure


def read_cell(text: str | None, kind: str, label_words: set[str] | None = None) -> tuple[float, str] | None:
    """(value, unit written in the cell) for a cell holding exactly one number plus a unit, a scale word or a repeated label word.

    '60,25,64,791.69 GJ' -> (6025647916.9..., 'GJ'); 'Employee 0.22' -> (0.22, ''); '14.23 million tCO2e' -> (14.23, 'million tCO2e').
    None when the cell holds two numbers, or any other words ('approx. 4.2', '4.2 (restated)').
    """
    t = tidy(text)
    tokens = list(_NUMBER.finditer(t))
    if len(tokens) != 1:
        return None
    value = parse_value(tokens[0].group(0))
    if value is None:
        return None
    rest = (t[:tokens[0].start()] + " " + t[tokens[0].end():]).strip(" ,:;-")
    if not rest:
        return value, ""
    leftover = rest.lower()
    if kind in UNIT_KINDS:
        if _factor(kind, rest) is None:
            return None
        for pattern, _ in _RULES[kind]:
            leftover = re.sub(pattern, " ", leftover)
        leftover = re.sub(r"\bco2e?\b|\bco2 ?eq\w*|\bequivalent\b|\bof\b|\bin\b|\bper\b|[₹$%/.,:;-]", " ", leftover)
        for w in SCALE_WORDS:
            leftover = re.sub(rf"\b{w}s?\b", " ", leftover)
    else:
        leftover = re.sub(r"[%₹$/.,:;-]", " ", leftover)
    allowed = {w.lower() for w in (label_words or set())}
    if any(w not in allowed for w in re.findall(r"[a-z]+", leftover)):
        return None
    return value, (rest if kind in UNIT_KINDS else "")
