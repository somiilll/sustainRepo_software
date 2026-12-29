"""Number and unit parsing for Indian bills and registers (lakh separators, Ltrs, KL, MT, SCM, kVAh...)."""
from __future__ import annotations

import re

from .config import load

_NUM = re.compile(r"[-+]?\d[\d,]*\.?\d*(?:[eE][-+]?\d+)?")


def parse_number(val) -> float | None:
    """'1,50,000.50' -> 150000.5 ; '₹ 436' -> 436 ; '(120)' -> -120 ; '12.5 KL' -> 12.5 ; '' / '-' / 'NA' -> None."""
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s or s.lower() in {"-", "--", "na", "n/a", "nil", "none", "null", "#n/a", "#value!"}:
        return None
    neg = s.startswith("(") and s.endswith(")")
    m = _NUM.search(s.replace(" ", ""))
    if not m:
        return None
    try:
        v = float(m.group(0).replace(",", ""))
    except ValueError:
        return None
    return -v if neg else v


def parse_locale_number(token: str, decimal_comma: bool | None = None) -> float | None:
    """'1,50,000.50' / '1.234,56' / "1'234.56" / '1,234' -> a float. `decimal_comma` (from detect_decimal_comma) settles the
    one truly ambiguous case, a single separator followed by three digits ('1,234' is 1234 or 1.234)."""
    t = str(token).strip().replace("'", "").replace("’", "")
    if not t or not t[0].isdigit():
        return None
    has_c, has_d = "," in t, "." in t
    if has_c and has_d:
        dec = "," if t.rfind(",") > t.rfind(".") else "."
    elif has_c or has_d:
        sep = "," if has_c else "."
        parts = t.split(sep)
        three = len(parts) == 2 and len(parts[1]) == 3
        if len(parts) > 2 or (three and (decimal_comma is False or (decimal_comma is None and sep == ","))):
            dec = None                                       # repeated, or 'x,yyy' in an English-style file: grouping
        elif three and decimal_comma is True and sep == ".":
            dec = None
        else:
            dec = sep
    else:
        dec = None
    t = t.replace(",", "").replace(".", "") if dec is None else "".join(ch for ch in t if ch.isdigit() or ch == dec).replace(dec, ".")
    try:
        return float(t)
    except ValueError:
        return None


def detect_decimal_comma(texts) -> bool | None:
    """True/False when all the sheet's numbers show one convention ('1.234,56' vs '1,234.56'); None when mixed or unknown.
    A mixed sheet never lets one European number change how '14,800' is read."""
    eu = en = 0
    for s in texts:
        s = re.sub(r"\d{1,2}[./-]\d{1,2}[./-]\d{2,4}", " ", s)      # dates are not numbers
        eu += len(re.findall(r"\d\.\d{3},\d|\d,\d{1,2}(?!\d)", s))
        en += len(re.findall(r"\d,\d{3}\.\d|\d\.\d{1,2}(?![\d,])", s))
    return True if eu and not en else False if en and not eu else None


def _clean(u: str) -> str:
    u = str(u).strip().lower().replace("³", "3").replace("²", "2")
    u = re.sub(r"^(in|per)\s+", "", u)
    u = u.strip(" .()[]")
    u = re.sub(r"\s+", " ", u)
    return _spelled_out(u)


_SPELLED = [
    (r"\b(kilo|mega|giga)[\s\-]*watt[\s\-]*(?:hours?|hrs?|h)\b", lambda m: {"kilo": "kwh", "mega": "mwh", "giga": "gwh"}[m.group(1)]),
    (r"\bk[\s\-]*w[\s\-/]*(?:hours?|hrs?|h)\b", lambda m: "kwh"),
    (r"\bm[\s\-]*w[\s\-/]*(?:hours?|hrs?|h)\b", lambda m: "mwh"),
    (r"\bgiga[\s\-]*joules?\b", lambda m: "gj"),
    (r"\bmetric[\s\-]*tonnes?\b", lambda m: "tonne"),
    (r"\b(?:standard|normal)[\s\-]*cubic[\s\-]*met(?:re|er)s?\b", lambda m: "scm"),
    (r"\bcubic[\s\-]*met(?:re|er)s?\b", lambda m: "cubic metre"),
    (r"\bkilo[\s\-]*(?:litre|liter)s?\b", lambda m: "kl"),
]


def _spelled_out(u: str) -> str:
    """'Kilowatt Hour', 'kw-hr', 'Metric Tonne' -> the short forms the alias table knows."""
    for rx, fn in _SPELLED:
        u = re.sub(rx, fn, u)
    return u


def normalize_unit(raw) -> dict | None:
    """Raw unit -> {'unit': canonical, 'factor': x, 'dimension': d, 'warning': str|None} or None if unknown."""
    if raw is None:
        return None
    cfg = load().units
    u = _clean(raw)
    if not u:
        return None
    warn = None
    for k, msg in cfg["warn_units"].items():
        if k in u:
            warn = msg
    aliases = cfg["aliases"]
    cand = [u, u.replace(".", ""), u.rstrip("s"), u.replace(" ", ""), u.replace(".", "").rstrip("s")]
    for c in cand:
        if c in aliases:
            canon, factor = aliases[c]
            return {"unit": canon, "factor": factor, "dimension": cfg["canonical"][canon]["dimension"], "warning": warn}
    if warn:
        return {"unit": "nos", "factor": 1, "dimension": "count", "warning": warn}
    return None


def to_canonical(qty: float | None, raw_unit) -> tuple[float | None, str | None, str | None, str | None]:
    """(quantity in canonical unit, canonical unit, dimension, warning)."""
    n = normalize_unit(raw_unit)
    if qty is None or n is None:
        return qty, (n or {}).get("unit"), (n or {}).get("dimension"), (n or {}).get("warning")
    return qty * n["factor"], n["unit"], n["dimension"], n["warning"]


def emergent_unit(canonical: str | None) -> str | None:
    if not canonical:
        return None
    return load().units["canonical"].get(canonical, {}).get("emergent_unit", canonical)


UNIT_IN_HEADER = re.compile(r"[\(\[]\s*([A-Za-z₹.$/ 0-9³]{1,12})\s*[\)\]]|\bin\s+([A-Za-z.]{1,8})\b", re.I)


def unit_from_header(header: str) -> str | None:
    """'Diesel (Ltrs)' -> 'Ltrs' ; 'Qty in KL' -> 'KL' ; 'Amount (Rs.)' -> 'Rs.'"""
    if not header:
        return None
    for m in UNIT_IN_HEADER.finditer(str(header)):
        u = (m.group(1) or m.group(2) or "").strip()
        if normalize_unit(u):
            return u
    return None
