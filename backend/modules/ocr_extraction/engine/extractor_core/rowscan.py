"""Row-by-row reader for spreadsheet rows that no table layout could read (unstructured sheets, stray lines, notes).

  1. CODE   finds every number in the row with its unit, currency and distance - never the AI.
  2. AI     says what a number WITHOUT a unit or currency means (quantity? money? passengers? an invoice number?).
  3. CODE   checks the AI answer against the original row. Anything uncertain is left for manual review.
A bare number is never assumed to be money. Currencies, multipliers and units come from mappings/*.json (any country);
number formats ('1,234.56', '1.234,56', "1'234.56") are read per sheet. Every row keeps its Excel row number.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from typing import Callable

from . import facilities as fac_mod
from . import llm
from .periods import parse_date, parse_month
from openpyxl.utils import get_column_letter

from . import schema
from .config import load
from .units import normalize_unit, parse_locale_number

ROLES = ["quantity", "amount", "distance", "weight", "count", "identifier", "unclear"]
BATCH, MAX_AI_ROWS, PARALLEL = 10, 20000, 8      # MAX_AI_ROWS is per sheet
LEVELS = ["certain", "likely", "uncertain", "guess"]
TAGS = ["unit_printed", "currency_printed", "column_pattern", "spec_in_name", "only_number_in_row", "code_or_serial", "unit_assumed", "ambiguous_between_roles", "no_context"]
LEVEL_CAP = {"certain": 0.95, "likely": 0.8}

_NUM = r"\d[\d,.'’]*\d|\d"
DATE_NUM = re.compile(r"\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b")
DATEISH = re.compile(rf"{DATE_NUM.pattern}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-']*\d{{2,4}}\b|\bfy\s*'?\d{{2,4}}(?:\s*[-/]\s*\d{{2,4}})?", re.I)


@dataclass
class Context:
    sheet: str
    source: dict
    hidden: bool = False
    title: str = ""
    fy0: int | None = None
    facilities: list[dict] = field(default_factory=list)
    alias_of: Callable | None = None
    decimal_comma: bool | None = None


@lru_cache(maxsize=1)
def _rx() -> dict:
    """Patterns built from mappings/parsing.json, so a new currency or multiplier needs no code change."""
    p = load().parsing
    cur = "|".join(re.escape(c) for c in sorted(p["currencies"], key=len, reverse=True))
    mult = "|".join(re.escape(m) for m in sorted(p["multipliers"], key=len, reverse=True))
    return {
        "before": re.compile(rf"(?<![A-Za-z])({cur})\.?\s*({_NUM})(?:\s*({mult})\b)?", re.I),
        "after": re.compile(rf"(?<![\w.,])({_NUM})\s*(?:({mult})\s*)?({cur})\.?(?![A-Za-z])", re.I),
        "unit": re.compile(rf"(?<![\w.,/-])({_NUM})\s*([A-Za-z][A-Za-z0-9³²./]{{0,11}})(?![A-Za-z0-9])"),
        "multiplied": re.compile(rf"(?<![\w.,/-])({_NUM})\s*(lakhs?|lacs?|crores?|thousand|million|billion)\b", re.I),
        "bare": re.compile(rf"(?<![\w.,/-])({_NUM})(?![\w/]|[.,'’-]\d)"),
    }


def _currency(token: str) -> str:
    return load().parsing["currencies"][token.lower().rstrip(".") or token.lower()]


def _mult(token: str | None) -> float:
    return float(load().parsing["multipliers"].get((token or "").lower(), 1))


def _cand(kind: str, value: float, text: str, col: int | None, unit: str | None = None, currency: str | None = None) -> dict:
    return {"kind": kind, "value": value, "unit": unit, "currency": currency, "text": text.strip(), "col": col}


def _unit_cand(value: float, unit: str, text: str, col: int | None) -> dict | None:
    n = normalize_unit(unit)
    if not n:
        return None
    if n["dimension"] == "currency":
        return _cand("amount", value, text, col, currency=load().parsing["currencies"].get(unit.lower().strip(". "), None))
    if n["dimension"] == "distance":
        return _cand("distance", value * n["factor"], text, col, unit="km")
    return _cand("quantity", value, text, col, unit=unit)


def extract_numbers(text: str, col: int | None = None, decimal_comma: bool | None = None, strip_bare: bool = True) -> tuple[list[dict], str]:
    """Every number in a text with its currency/unit, plus the text left over once those pieces are taken out. Numbers with no unit
    or currency stay in the leftover text when strip_bare is False, so a description never loses digits ('CTC 72.560M/C')."""
    rx = _rx()
    taken: list[tuple[int, int]] = []
    cands: list[dict] = []

    def free(m) -> bool:
        return not any(m.start() < e and s < m.end() for s, e in taken)

    def take(m, cand) -> None:
        if cand["value"] is not None:
            taken.append((m.start(), m.end()))
            cands.append(cand)

    num = lambda tok: parse_locale_number(tok, decimal_comma)   # noqa: E731
    for m in rx["before"].finditer(text):
        if free(m) and (v := num(m.group(2))) is not None:
            take(m, _cand("amount", v * _mult(m.group(3)), m.group(0), col, currency=_currency(m.group(1))))
    for m in rx["after"].finditer(text):
        if free(m) and (v := num(m.group(1))) is not None:
            take(m, _cand("amount", v * _mult(m.group(2)), m.group(0), col, currency=_currency(m.group(3))))
    for m in rx["multiplied"].finditer(text):
        if free(m) and (v := num(m.group(1))) is not None:
            take(m, _cand("bare", v * _mult(m.group(2)), m.group(0), col))
    for m in rx["unit"].finditer(text):
        if free(m) and (v := num(m.group(1))) is not None and (c := _unit_cand(v, m.group(2), m.group(0), col)):
            take(m, c)
    for m in rx["bare"].finditer(text):
        if free(m) and (v := num(m.group(1))) is not None:
            take(m, _cand("bare", v, m.group(0), col))
    order = sorted(zip(taken, cands), key=lambda x: x[0][0])
    rest, pos = [], 0
    for (s, e), cand in order:
        if cand["kind"] == "bare" and not strip_bare:
            continue
        rest.append(text[pos:s])
        pos = e
    rest.append(text[pos:])
    return [c for _, c in order], re.sub(r"\s+", " ", " ".join(rest)).strip(" -–,;:|()")


@lru_cache(maxsize=1)
def _descriptor_rules() -> list[tuple[re.Pattern, re.Pattern]]:
    out = []
    for d in load().parsing.get("descriptors", []):
        units = "|".join(re.escape(u) for u in d["units"])
        nouns = "|".join(re.escape(n) for n in d["nouns"])
        out.append((re.compile(rf"(?<![\w.,/-])({_NUM})\s*\+?\s*(?:{units})\b", re.I), re.compile(rf"\b(?:{nouns})", re.I)))
    return out


def drop_descriptors(found: list[dict], text: str, decimal_comma: bool | None = None) -> tuple[list[dict], list[str]]:
    """A number is descriptive (a vessel size class such as '8000+ TEU container ship') only when it is directly followed by
    a size-class word AND the same text names the kind of thing being classed. Anything else stays a candidate for the AI."""
    skip: list[float] = []
    names: list[str] = []
    for num_rx, noun_rx in _descriptor_rules():
        for m in num_rx.finditer(text):
            before, after = text[:m.start()].split()[-3:], text[m.end():].split()[:3]
            if after[:1] and after[0].lower() == "of":
                continue                                     # '8000 TEU of containers' states how much moved, not the class
            if not noun_rx.search(" ".join(before + after)):
                continue                                     # the classed thing must sit right beside the size
            if (v := parse_locale_number(m.group(1), decimal_comma)) is not None:
                skip.append(v)
                names.append(m.group(0).strip())
    keep = [c for c in found if not (c["kind"] == "bare" and c["value"] in skip)]
    return keep, names if len(keep) < len(found) else []


def _embedded(text: str, cell: str) -> bool:
    """True when the number sits between words inside a text cell ('CREPE PAPER 22 HCC'): part of the item's name or spec."""
    m = re.search(rf"(?<![\w.,/-]){re.escape(text)}(?![\w])", cell)
    if not m:
        return False
    before, after = cell[:m.start()].rstrip(), cell[m.end():].lstrip()
    return bool(before and after and before[-1].isalpha() and after[0].isalpha())


def _is_blank(v) -> bool:
    return v is None or (isinstance(v, str) and not v.strip())


def _facility_cell(s: str, ctx: Context) -> tuple[str, str] | None:
    return fac_mod.detect_in_text(s, ctx.facilities, ctx.alias_of) if ctx.facilities else None


def read_cells(cells: list, ctx: Context) -> dict:
    """The code step: pull numbers, facility, date/period and description text out of one row."""
    cands: list[dict] = []
    texts: list[str] = []
    tcols: list[int] = []
    out = {"facility": None, "date": None, "period": None, "facility_col": None, "descriptors": []}
    prev: dict | None = None
    for col, v in enumerate(cells):
        if _is_blank(v) or isinstance(v, bool):
            continue
        if hasattr(v, "strftime"):
            out["date"], prev = getattr(v, "date", lambda: v)(), None
            continue
        if isinstance(v, (int, float)):
            prev = _cand("bare", float(v), str(v), col)
            cands.append(prev)
            continue
        s = str(v).strip()
        if prev and prev["kind"] == "bare" and not any(ch.isdigit() for ch in s) and len(s) <= 12:
            merged = _unit_cand(prev["value"], s, f"{prev['text']} {s}", prev["col"])
            if merged:
                cands[cands.index(prev)] = prev = merged
                continue
        prev = None
        if (f := _facility_cell(s, ctx)) and not out["facility"]:
            out["facility"], s = f
            out["facility_col"] = col
            if not s:
                continue
        if (pm := parse_month(s, ctx.fy0)) and not pm.startswith("????"):
            out["period"] = pm
            continue
        for m in DATE_NUM.finditer(s):
            out["date"] = out["date"] or parse_date(m.group(0))
        found, rest = extract_numbers(DATEISH.sub(" ", s), col, ctx.decimal_comma, strip_bare=False)
        found, desc = drop_descriptors(found, s, ctx.decimal_comma)
        out.setdefault("descriptors", []).extend(desc)
        for c in found:
            if c["kind"] == "bare" and _embedded(c["text"], s):
                c["emb"] = True
        cands += found
        if rest:
            texts.append(rest)
            tcols.append(col)
    if any(c["kind"] in ("amount", "quantity") and not c.get("emb") for c in cands):
        out["descriptors"] += [c["text"] for c in cands if c.get("emb")]       # the row already has its value: these describe the item
        cands = [c for c in cands if not c.get("emb")]
    for i, c in enumerate(cands, start=1):
        c["id"] = i
    out.update(cands=cands, text=" ".join(texts), text_cols=tcols)
    return out


def _ref(col: int | None, row: int) -> str | None:
    return f"{get_column_letter(col + 1)}{row}" if col is not None else None


def _put(item: dict, role: str, c: dict, unit: str | None, currency: str | None) -> bool:
    """Fill one value slot of the item. False when the slot is already taken (two values for one role)."""
    if _ref(c["col"], item["source"]["row"]):
        item["source"].setdefault("cells", {})["amount" if role == "amount" else "distance_km" if role == "distance" else "quantity"] = _ref(c["col"], item["source"]["row"])
    if role == "amount":
        if item["amount"] is not None:
            return False
        item["amount"], item["currency"] = c["value"], currency
    elif role == "distance":
        if item["distance_km"] is not None:
            return False
        n = normalize_unit(unit)
        item["distance_km"] = c["value"] * (n["factor"] if n and n["dimension"] == "distance" else 1)
    else:
        if item["quantity"] is not None:
            return False
        item["quantity"], item["unit"] = c["value"], unit
        if (n := normalize_unit(unit)) and n["dimension"] == "mass":
            item["weight_kg"] = c["value"] * n["factor"]
    return True


def _item(row_no: int, cells: list, ctx: Context) -> dict | None:
    r = read_cells(cells, ctx)
    d = r["date"]
    item = schema.new_item(
        {**ctx.source, "sheet": ctx.sheet, "row": row_no, "hidden_sheet": ctx.hidden, "scan": "row"},
        description=r["text"], facility_hint=r["facility"], date=d.isoformat() if d else None,
        period_hint=r["period"] or (f"{d.year:04d}-{d.month:02d}" if d else None), context=" | ".join(x for x in [ctx.sheet, ctx.title] if x),
        line_confidence=0.97, raw={"row": " | ".join(str(v).strip() for v in cells if not _is_blank(v))},
        scan={"candidates": r["cands"], "pending": [], "ai_resolved": False, "descriptors": r["descriptors"]})
    cells_ref = {"description": [_ref(c, row_no) for c in r["text_cols"]], "facility": _ref(r["facility_col"], row_no)}
    item["source"]["cells"] = {k: v for k, v in cells_ref.items() if v}
    live = [c for c in r["cands"] if c["value"] != 0]
    if not r["cands"] and not r["facility"]:
        item.update(read_state="unreadable", read_notes=["No number found in this row"])
        item["description"] = item["description"] or item["raw"]["row"]
        return item
    if r["cands"] and not live:
        return None                                              # an all-zero row records nothing; the caller lists it as a zero row
    for kind in ("amount", "quantity", "distance"):
        same = [c for c in live if c["kind"] == kind]
        if len(same) == 1:
            _put(item, kind, same[0], same[0]["unit"], same[0]["currency"])
        else:
            item["scan"]["pending"] += [c["id"] for c in same]
    item["scan"]["pending"] += [c["id"] for c in live if c["kind"] == "bare"]
    return item


# ------------------------------------------------------------------------------- AI: what does an unlabelled number mean?
SYSTEM = (
    "You interpret numbers in rows of an unstructured Excel sheet from an Indian company, for a greenhouse-gas inventory. "
    "Code has already found every number; you never change, add or compute numbers. For each listed number id give its role: "
    "quantity (amount of a fuel, material, energy, water or waste), amount (money spent), distance, weight, count (passengers, rooms, nights, items), "
    "identifier (invoice/phone/code/year/serial) or unclear. A number written inside the item's name or spec (a vessel's '8000+ TEU' or '500 DWT', paper '22 HCC 76 micron', 'M12 bolt') "
    "describes the item, it is not an activity amount: answer identifier. A number with no currency is NOT money unless the row clearly says it is a cost. "
    "Give a unit only when the row prints it or it is unmistakable; put unit_printed=true only if the unit text appears in the row. "
    "Give a currency only when the row prints one. For every number also give a level - certain (the row states it outright), likely (strong evidence from the row or its column), "
    "uncertain (plausible but could be another role) or guess - and short evidence tags from the allowed list. Never use a numeric score. Use the hint about the same column in other rows as evidence, not proof. "
    "A number beside a description that has no other value is more likely a quantity or an amount than an identifier. If you are not sure, answer unclear.")


def _schema() -> dict:
    S, I, B = {"type": "string"}, {"type": "integer"}, {"type": "boolean"}
    num = llm.obj({"id": I, "role": {"type": "string", "enum": ROLES}, "unit": S, "unit_printed": B, "currency": S,
                   "level": {"type": "string", "enum": LEVELS}, "tags": {"type": "array", "items": {"type": "string", "enum": TAGS}}})
    return llm.obj({"rows": {"type": "array", "items": llm.obj({"row": I, "numbers": {"type": "array", "items": num}})}})


def column_hints(items: list[dict]) -> dict[int, str]:
    """What the numbers that code could read with certainty look like in each column, over the whole sheet: a signal for the
    AI (and the reader) about what an unlabelled number in the same column probably is."""
    seen: dict[int, Counter] = {}
    for it in items:
        for c in it["scan"]["candidates"]:
            if c["kind"] != "bare" and c["col"] is not None:
                seen.setdefault(c["col"], Counter())[f"{c['kind']} ({c['currency'] or c['unit'] or 'no unit'})"] += 1
    return {col: ", ".join(f"{k} x{n}" for k, n in cnt.most_common(2)) for col, cnt in seen.items()}


def _prompt(items: list[dict], hints: dict[int, str]) -> str:
    lines = []
    for it in items:
        by_id = {c["id"]: c for c in it["scan"]["candidates"]}
        nums = "; ".join(f"#{i} = {by_id[i]['value']:g} (as written: '{by_id[i]['text']}', kind from code: {by_id[i]['kind']}"
                         + (f", other rows with a number in this same column hold: {hints[by_id[i]['col']]}" if by_id[i]["col"] in hints else "") + ")"
                         for i in it["scan"]["pending"])
        lines.append(f"row {it['source']['row']} (sheet {it['source']['sheet']}): \"{it['raw']['row']}\" -> numbers to interpret: {nums}")
    return "\n".join(lines)


def _apply_answer(item: dict, answers: list[dict]) -> None:
    """The validation step: AI roles are only accepted when they agree with what the row actually says."""
    by_id = {c["id"]: c for c in item["scan"]["candidates"]}
    row_text = item["raw"]["row"].lower()
    notes = item["read_notes"]
    answered: set[int] = set()
    for a in answers:
        c = by_id.get(a["id"])
        if c is None or a["id"] not in item["scan"]["pending"] or a["id"] in answered:
            continue
        answered.add(a["id"])
        role, unit = a["role"], (a["unit"] or c["unit"] or "").strip() or None
        level, tags = a.get("level") or "uncertain", a.get("tags") or []
        item["scan"].setdefault("ai_levels", []).append({"id": a["id"], "text": c["text"], "role": role, "level": level, "tags": tags})
        if role == "identifier":
            item["scan"].setdefault("as_identifier", []).append(c["text"])
            continue
        n = normalize_unit(unit) if unit else None
        ok = (role in ("count", "unclear") or c["kind"] == "bare" or role == c["kind"]) and role != "unclear"
        ok = ok and not (role == "distance" and n and n["dimension"] != "distance") and not (role == "weight" and n and n["dimension"] != "mass")
        ok = ok and not (role in ("quantity", "count") and n and n["dimension"] in ("currency", "distance"))
        if not ok or unit and not n or level == "guess":
            notes.append(f"Could not confirm what {c['text']!r} means - please check")
            continue
        if level == "uncertain":
            notes.append(f"{c['text']!r} read as {role}, but the AI is not sure ({', '.join(tags) or 'no evidence'}) - confirm it")
        item["line_confidence"] = min(item["line_confidence"], LEVEL_CAP.get(level, 0.6))
        currency = (a["currency"] or c["currency"] or "").upper() or None
        currency = currency if currency in set(load().parsing["currencies"].values()) else None
        if role == "amount" and not currency:
            notes.append(f"Currency not stated for {c['text']!r} - confirm it")
        if role in ("quantity", "weight", "count") and (unit is None or not re.search(rf"\b{re.escape(unit.lower())}\b", row_text)):
            notes.append(f"Unit {'assumed as ' + repr(unit) if unit else 'missing'} for {c['text']!r} - confirm it")
        if role == "count" and not unit:
            unit = "nos"
        item["scan"]["ai_resolved"] = True
        if role in ("quantity", "amount", "distance", "weight", "count"):
            item["description"] = re.sub(r"\s+", " ", item["description"].replace(c["text"], " ", 1)).strip(" -–,;:|")
        field = "distance" if role == "distance" else "amount" if role == "amount" else "quantity"
        if not _put(item, field, c, unit, currency):
            notes.append(f"Two values for the {field} in this row ({c['text']!r}) - choose which to use")
    left = [i for i in item["scan"]["pending"] if i not in answered and by_id[i]["kind"] == "bare"]
    notes += [f"Could not tell what {by_id[i]['text']!r} means - please check" for i in left]


def _finalise(item: dict) -> None:
    if item["read_state"] == "unreadable":
        return
    has_value = any(item[k] is not None for k in ("quantity", "amount", "distance_km"))
    if not has_value and item["scan"].get("as_identifier"):
        item["read_notes"].append(f"{', '.join(item['scan']['as_identifier'])} was read as an identifier, not a value - confirm whether it is a quantity or an amount")
    if item["processing_error"]:
        item["read_state"] = "failed"
    elif not has_value and not item["read_notes"]:
        item.update(read_state="unreadable", read_notes=["No quantity, amount or distance could be identified"])
    elif item["read_notes"] or not has_value:
        item["read_state"] = "needs_attention"
        item["line_confidence"] = 0.6
    if not item["description"]:
        item["description"] = item["raw"]["row"]


def interpret(items: list[dict], metrics: dict, use_ai: bool = True) -> None:
    """AI step for the rows that still hold unlabelled numbers, then validate and settle every row's read state."""
    todo = [i for i in items if i["scan"]["pending"] and i["read_state"] != "unreadable"]
    if not use_ai:
        for it in todo:
            it["read_notes"].append("AI is switched off, so the meaning of the unlabelled numbers needs your confirmation")
        todo = []
    hints = column_hints(items)
    def ask(chunk: list[dict]) -> None:
        try:
            if not llm.enabled():
                raise llm.AIUnavailable("No AI provider is configured", "auth")
            data, usage = llm.call_json("interpret", SYSTEM, _prompt(chunk, hints), _schema(), max_tokens=16000, effort="medium")
            metrics.setdefault("llm_calls", []).append({"step": "interpret", **usage})
            metrics.setdefault("ai_failures", []).extend(usage.get("failures", []))
            answers = {r["row"]: r["numbers"] for r in data["rows"]}
            for it in chunk:
                _apply_answer(it, answers.get(it["source"]["row"], []))
        except llm.AIUnavailable as e:
            metrics.setdefault("ai_failures", []).extend(e.failures)
            for it in chunk:
                it["processing_error"] = f"AI could not interpret this row ({e.kind.replace('_', ' ')}) - the numbers found are kept for review"
    with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
        list(ex.map(ask, [todo[at:at + BATCH] for at in range(0, min(len(todo), MAX_AI_ROWS), BATCH)]))
    for it in todo[MAX_AI_ROWS:]:
        it["read_notes"].append("Too many unstructured rows in this sheet for AI to interpret - please check the numbers")
    for it in items:
        _finalise(it)
        schema.validate_item(it)


def scan_rows(rows: list[tuple[int, list]], ctx: Context) -> tuple[list[dict], list[int]]:
    """(items, zero row numbers) for [(excel row number, cells)]. One item per row, except rows holding only zeros,
    which record nothing and are reported by number so they are never silently dropped."""
    items = [(no, _item(no, cells, ctx)) for no, cells in rows]
    return [i for _, i in items if i], [no for no, i in items if i is None]
