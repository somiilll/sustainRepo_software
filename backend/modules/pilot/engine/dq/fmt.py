"""Number and month wording shared by the quantity path."""
from __future__ import annotations

import calendar
import re


def fmt(value: float, unit: str) -> str:
    """Indian digit groups (1,23,456), fixed rounding for each unit, no exponent."""
    digits = 1 if unit == "%" else 0 if unit in ("months", "records") else 4 if 0 < abs(value) < 1 else 3 if abs(value) < 100 else 2
    s = f"{abs(value):.{digits}f}"
    whole, _, frac = s.partition(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        head = ",".join([head[max(i - 2, 0):i] for i in range(len(head), 0, -2)][::-1])
        whole = f"{head},{tail}"
    frac = frac.rstrip("0")
    return f"{'-' if value < 0 and (whole.strip('0,') or frac) else ''}{whole}{'.' + frac if frac else ''}{'' if unit in ('', '%') else ' '}{unit}".replace(" %", "%")


def pretty(key: str) -> str:
    """2026-05 as May 2026; any other key as it is."""
    return f"{calendar.month_name[int(key[5:])]} {key[:4]}" if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", key or "") else key
