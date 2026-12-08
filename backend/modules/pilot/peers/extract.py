"""Reading a peer's KPIs out of its report, each with the page cell it came from.

The AI only points: "this KPI is in passage P3, row 4, column 2, unit as printed here".
Code then reads the cell, checks it against the page, converts the unit and stores the proof.
"""
from __future__ import annotations

import re
from typing import Callable

from ..engine.answer import check_source
from ..engine.checks import squash
from ..engine.search import Index
from .catalog import BY_ID, EXTRACTED, GROUPS, JUMP, PARTS
from .units import CANONICAL, MEANINGS, UNIT_KINDS, meaning_factor, parse_value, read_cell, tidy, unit_factor

PER_KPI = 4      # passages searched per KPI
WIDE_MAX = 36    # most passages sent in the second, wider pass

SYSTEM = """You locate standard sustainability KPIs in an Indian company's BRSR (Business Responsibility and \
Sustainability Report). Your output is used as audit evidence, so you only point at cells; you never type a \
figure yourself.

You get the reporting year, a list of KPIs with where each normally sits in a BRSR, and numbered passages \
(tables shown with r and c numbers, plus a Context line holding the question text above the table).

For each KPI you can find, return one pick:
- passage: the passage label, e.g. P3.
- row: the r number of the KPI's row.
- col_current: the c number of the column for the reporting year.
- col_previous: the c number of the column for the year before, or null when the table has none.
- quote: only for a KPI printed in a sentence instead of a table (text passages): the figure exactly as \
printed, e.g. "4,64,246.96", with row, col_current and col_previous set to null. Use an empty string for \
table picks.
- unit: the unit of measure exactly as printed in that passage (a UoM cell, a column header, the row label, the \
Context line, or inside the cell next to the figure), copied character for character, e.g. "Metric tonnes of CO₂ \
equivalent", "in kilolitres", "GJ", "in Rs.", "KI", "Ton CO₂". A KPI with a unit almost always has it printed near the figure: in a header row above the rows \
("From renewable sources (in Giga Joules)"), a section heading, the Context line, or a neighbouring row of the same table (for example an intensity row such as "(TJ per ₹ Crores)" that states the unit of the totals). Copy that \
text when it applies to the row; leave unit empty only for plain counts, rates and percentages.
- unit_meaning: what that printed unit means, chosen from the list. This only names the unit; you never convert or \
retype a figure. Use "none" for plain counts, rates and percentages, and "unclear" when the printed unit does not \
settle it (including when no unit is printed).
- caveat: leave empty in almost every case. Fill it only when the figure measures something different from the KPI \
(for example it includes workers as well as employees, or it is total revenue where the KPI is revenue from \
operations), One short sentence. Never use \
it to explain how you found the unit or the year, that a cell lists a gas break-up with its Total, or that a table \
has no year columns: those are not differences and the code checks them itself. Printing the same KPI on \
another basis too (standalone next to consolidated, another boundary, a secondary-basis column) is not a \
difference either: the figure you picked is the KPI, so leave caveat empty.
- basis_note: leave empty unless the report also prints this KPI on another basis, as above. Then one short \
sentence saying which basis you used. It is information for the reader and does not make the figure wrong.

When the same KPI is printed in more than one table, prefer the table that follows the BRSR template's own wording \
(its Essential Indicator rows) over a narrative summary table. Leadership Indicator tables and tables for named sites, \
areas or water-stressed locations are subsets, not the company total: do not use them for a company-wide KPI.

Leave a KPI out when the passages do not hold it, when you cannot tell which row or column is right, or when \
the only candidate is a different measure (for example an intensity instead of a total). A missing KPI is \
filled in by a person; a wrong one misleads the comparison.

Consolidated or standalone: when a report prints both, always use the consolidated figures (the whole group). \
Use standalone figures only when no consolidated ones are printed for that KPI.

Printed ratios: the KPIs marked "as printed" (intensities and the renewable share) are only used when the \
report prints that ratio itself. Point at the printed row; never work one out. Copy the unit exactly as printed, \
including what it is per (per rupee, per ₹ crore, per million ₹)."""

SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["picks"],
    "properties": {"picks": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "required": ["kpi", "passage", "row", "col_current", "col_previous", "quote", "unit", "unit_meaning", "caveat", "basis_note"],
        "properties": {
            "kpi": {"type": "string"}, "passage": {"type": "string"}, "row": {"type": ["integer", "null"]},
            "col_current": {"type": ["integer", "null"]}, "col_previous": {"type": ["integer", "null"]},
            "quote": {"type": "string"}, "unit": {"type": "string"},
            "unit_meaning": {"type": "string", "enum": [*MEANINGS, "none", "unclear"]}, "caveat": {"type": "string"},
            "basis_note": {"type": "string"},
        }}}},
}


def candidates(passages: list[dict], group: str, only: set[str] | None = None, wide: bool = False) -> list[dict]:
    """Passages most likely to hold the group's KPIs, best first, without repeats.

    Tables for most KPIs; KPIs marked in_text (printed as a sentence, like turnover) also search running text.
    """
    tables, everything = Index([p for p in passages if p["kind"] == "table"]), Index(passages)
    out, seen = [], set()
    for kpi in (k for k in EXTRACTED if k["group"] == group and (only is None or k["id"] in only)):
        index = everything if (kpi.get("in_text") or wide) else tables
        found = list(index.search(f"{kpi['label']} {kpi['hint']}", PER_KPI * 3 if wide else PER_KPI))
        if kpi.get("aka"):       # other names for the same figure add a few passages, they never push the usual ones out
            found += list(index.search(f"{kpi['label']} {kpi['aka']}", 2))
        for p, _ in found:
            near = [p]
            if wide:        # the passages just before and after: a table's unit or heading often sits beside it
                at = next((i for i, x in enumerate(passages) if x["id"] == p["id"]), None)
                near += [passages[j] for j in (at - 1, at + 1) if at is not None and 0 <= j < len(passages)] if at is not None else []
            for q in near:
                if q["id"] not in seen:
                    seen.add(q["id"])
                    out.append(q)
    return out[:WIDE_MAX] if wide else out


def _passages_block(shown: list[dict]) -> str:
    parts = []
    for i, p in enumerate(shown, start=1):
        if p["kind"] != "table":
            parts.append(f"[P{i}] page {p['page']}, text\n{p['text']}")
            continue
        rows = "\n".join(f"r{r} | " + " | ".join(f"c{c}: {v}" for c, v in enumerate(row)) for r, row in enumerate(p["rows"]))
        parts.append(f"[P{i}] page {p['page']}, table. Context: {p.get('context') or 'none'}\n{rows}")
    return "<passages>\n" + "\n\n".join(parts) + "\n</passages>"


def present(group: str, fy: str, company: str, shown: list[dict], only: set[str] | None = None) -> str:
    kpis = "\n".join(f"- {k['id']}: {k['label']}. {k['where']}" for k in EXTRACTED if k["group"] == group and (only is None or k["id"] in only))
    return f"Company: {company}\nReporting year: {fy}\n\nKPIs to locate:\n{kpis}\n\n{_passages_block(shown)}"


def fy_matches(fy: str, header: str) -> bool:
    """False only when the column header names a year and it is clearly not the reporting year."""
    header = tidy(header)
    digits = re.findall(r"\d{2,4}", header)
    m = re.search(r"(\d{4})\D+(\d{2,4})", fy or "")
    if not digits or not m:
        return True          # "Current Financial Year" or an unparsable FY: nothing to contradict
    start, end = m.group(1), m.group(2)[-2:]
    h = header.replace(" ", "")
    return any(t in h for t in (f"{start}-{end}", f"{start}-20{end}", f"{start[-2:]}-{end}", f"FY{end}", f"20{end}"))


def fy_loose(fy: str, header: str, header_row: list[str]) -> bool:
    """A header naming one year only ('FY 2025') is read as the reporting year when that year is its start or end year
    and no column of the same table names a different year. A table with several years must match exactly."""
    m = re.search(r"(\d{4})\D+(\d{2,4})", fy or "")
    year = r"(?<!\d)(?:19|20)\d{2}(?!\d)"
    mine = set(re.findall(year, tidy(header)))
    if not m or len(mine) != 1 or re.search(r"\d{4}\s*[-/–]\s*\d{2}", tidy(header)):
        return False
    others = {y for h in header_row for y in re.findall(year, tidy(h))}
    return others <= mine and mine <= {m.group(1), "20" + m.group(2)[-2:]}


def _cell(shown: list[dict], label: str, row: int, col: int, page_words: Callable) -> dict:
    """The cited cell, checked against the page with the same rules Repo-Pilot answers use."""
    m = re.fullmatch(r"P(\d+)", (label or "").strip())
    idx = int(m.group(1)) - 1 if m else -1
    rows = shown[idx]["rows"] if 0 <= idx < len(shown) else []
    text = rows[row][col] if 0 <= row < len(rows) and 0 <= col < len(rows[row]) else ""
    return check_source({"passage": label, "quote": text, "row": row, "col": col}, shown, page_words)


def _words(*texts: str | None) -> set[str]:
    """Lower-case words of the row label, column header and KPI name, with plurals folded: what a cell may repeat."""
    out: set[str] = set()
    for t in texts:
        for w in re.findall(r"[a-z]+", tidy(t).lower()):
            out.update({w, w.rstrip("s")})
    return out


def _factor_for(kind: str, unit: str, printed: str, meaning: str | None) -> tuple[float | None, bool, str]:
    """(factor to the canonical unit, whether the AI's reading of the unit was used, conflict text).

    The code's own unit list decides first. When the printed unit is outside that list the AI's named meaning is used,
    but only for a unit that is actually printed. When both know the unit and disagree, nothing is used.
    """
    if kind not in UNIT_KINDS:
        return 1.0, False, ""
    own = unit_factor(kind, unit) or (unit_factor(kind, printed) if printed else None)
    ai = meaning_factor(kind, meaning) if unit else None
    if own is not None and ai is not None and abs(own - ai) > 1e-9 * max(own, ai):
        return None, False, f"The unit '{unit}' reads differently to the code and to the AI; a person should check it"
    if own is not None:
        return own, False, ""
    return (ai, True, "") if ai is not None else (None, False, "")


def _printed_elsewhere(shown: list[dict], at: int, row: int, label: str, header: str, value: float) -> list[tuple[int, str]]:
    """Other shown tables that print the same row (same long label, same column header) with a LARGER figure.

    BRSR prints some totals twice: the company total, and a subset for named sites or water-stressed areas. A subset can
    never exceed the whole, so the figure picked is doubtful only when another table prints more. Which one is meant is
    then a person's call, so the figure is not ranked on its own.
    """
    wanted = squash(label)
    if len(wanted) < 20 or not squash(header):
        return []
    found = []
    for i, p in enumerate(shown):
        rows = p.get("rows") or []
        if p["kind"] != "table" or i == at or not rows:
            continue
        cols = [c for c, h in enumerate(rows[0]) if squash(h) == squash(header)]
        for r in rows[1:]:
            name = squash(r[0]) if r else ""
            if len(name) >= 20 and (wanted in name or name in wanted):
                for c in cols[:1]:
                    other = parse_value(r[c]) if c < len(r) else None
                    if other is not None and other > value * 1.005:
                        found.append((p["page"], r[c]))
    return found


def check_pick(pick: dict, shown: list[dict], fy: str, page_words: Callable[[str, int], list[dict]]) -> dict | None:
    """One KPI value record from one pick, or None when the pick names an unknown KPI."""
    kpi = BY_ID.get(pick.get("kpi"))
    if not kpi:
        return None
    in_text = pick.get("row") is None or pick.get("col_current") is None
    if in_text:   # a figure printed in a sentence: the quote itself is checked against the page
        cur = check_source({"passage": pick["passage"], "quote": pick.get("quote") or "", "row": None, "col": None}, shown, page_words)
        cell, text = {}, (pick.get("quote") or "").strip()
    else:
        cur = _cell(shown, pick["passage"], pick["row"], pick["col_current"], page_words)
        cell = cur.get("cell") or {}
        text = cell.get("value", "")
    kind = kpi["kind"]
    words = _words(cell.get("label"), cell.get("header"), kpi["label"])
    value, cell_unit = None, ""
    if (plain := parse_value(text)) is not None:
        value = plain
    elif (read := read_cell(text, kind, words)) is not None:
        value, cell_unit = read
    note = ""
    dash = value is None and bool(kpi.get("dash_zero")) and bool(re.fullmatch(r"[-–—]", tidy(text)))
    if dash:
        value, note = 0.0, "Printed as '-' (nothing reported), counted as zero."
    if value is None and (m_total := re.search(r"\bTotal\s*[:=-]?\s*(\d[\d,]*(?:\.\d+)?)", text or "", re.I)):
        value = parse_value(m_total.group(1))          # a gas break-up cell that also prints its own total
        note = "The figure is the 'Total' printed in a cell that also lists the gas break-up."
    if value is None and (m_net := re.search(r"\bNet\b[^\d\n]{0,40}(\d[\d,]*(?:\.\d+)?)", text or "", re.I)):
        value = parse_value(m_net.group(1))            # a cell that prints Gross and Net: the Net figure is used (house rule)
        note = "The cell printed both Gross and Net figures; the Net figure is used."
    printed = (pick.get("unit") or "").strip()
    m = re.fullmatch(r"P(\d+)", (pick.get("passage") or "").strip())
    passage = shown[int(m.group(1)) - 1] if m and 0 < int(m.group(1)) <= len(shown) else None
    unit_ok = not printed or (passage is not None and squash(printed) in squash(passage["text"]))
    unit = cell_unit or (printed if unit_ok else "")
    factor, by_ai, conflict = _factor_for(kind, unit, printed if unit_ok else "", pick.get("unit_meaning"))
    canonical = None if value is None or factor is None else value * factor
    reasons = []
    if cur["status"] != "verified" and not dash:
        reasons.append(cur.get("reason") or "The cell could not be confirmed on the page")
    if value is None:
        reasons.append(f"The cell does not hold a single number ({text or 'empty'})")
    if value is not None and kind != "percent" and value < 0:
        reasons.append("The value is negative")
    if printed and not unit_ok and not cell_unit:
        reasons.append("The unit is not printed in the cited table")
    elif conflict:
        reasons.append(conflict)
    elif value is not None and factor is None:
        reasons.append(f"Unit not recognised: {unit or 'none printed'}")
    if not fy_matches(fy, cell.get("header", "")):
        header_row = (passage.get("rows") or [[]])[0] if passage is not None and passage.get("rows") else []
        if fy_loose(fy, cell.get("header", ""), header_row):
            note = f"{note} The column header ('{cell.get('header')}') names one year only; it is read as {fy}.".strip()
        else:
            reasons.append(f"The column header ({cell.get('header')}) does not show {fy}")
    if not in_text and value is not None and not reasons and passage is not None:
        twin = _printed_elsewhere(shown, shown.index(passage), pick["row"], cell.get("label", ""), cell.get("header", ""), value)
        if twin:
            reasons.append(f"Another table prints a different figure for this row: {twin[0][1]} on page {twin[0][0]}")
    caveat = (pick.get("caveat") or "").strip()
    if caveat:
        reasons.append(f"Not exactly this KPI: {caveat}")
    out = {
        "kpi": kpi["id"], "status": "check" if reasons else "verified", "reason": "; ".join(reasons),
        "text": text, "value": value, "unit_text": unit, "canonical": canonical, "canonical_unit": CANONICAL[kind],
        "label": cell.get("label", ""), "header": cell.get("header", ""), "source": cur, "previous": None,
    }
    if note:
        out["note"] = note
    if by_ai and canonical is not None:
        out["unit_by_ai"] = True       # the unit was not in the code's own list: the AI named its meaning, the code applied it
    if caveat:
        out["caveat"] = caveat
    if basis_note := (pick.get("basis_note") or "").strip():
        out["note"] = f"{out['note']} {basis_note}".strip() if out.get("note") else basis_note
        out["other_basis"] = True
    if not in_text and pick.get("col_previous") is not None:
        prev = _cell(shown, pick["passage"], pick["row"], pick["col_previous"], page_words)
        ptext = (prev.get("cell") or {}).get("value", "")
        pvalue, punit = parse_value(ptext), ""
        if pvalue is None and (pread := read_cell(ptext, kind, words)) is not None:
            pvalue, punit = pread
        pdash = pvalue is None and bool(kpi.get("dash_zero")) and bool(re.fullmatch(r"[-–—]", tidy(ptext)))
        if pdash:
            pvalue = 0.0
        if (prev["status"] == "verified" or pdash) and pvalue is not None:
            pfactor = unit_factor(kind, punit) if punit else factor
            out["previous"] = {"text": ptext, "value": pvalue, "header": (prev.get("cell") or {}).get("header", ""),
                               "canonical": None if pfactor is None else pvalue * pfactor, "source": prev}
    return out


ROWS_SYSTEM = """You read the waste-generated table of a company's sustainability report (BRSR, GRI 306 or any other format). Your output \
is used as audit evidence, so you only point at cells; you never type a figure yourself.

List every category row of the waste GENERATED table for the reporting year (the table of waste generated by type or \
category, not waste recovered, recycled or disposed, and not a table for named sites). Leave out total and sub-total rows.

For each row return:
- passage, row, col_current, col_previous: the passage label, the r number of the row, the c number of the reporting-year \
column and of the previous-year column (null when none), as in the passages.
- unit, unit_meaning: the unit printed for the figures (copied exactly), and what it means, chosen from the list. Use \
"unclear" when no unit is printed.
- hazard_class: "hazardous" when the row, its section heading or the report itself says the waste is hazardous, or the \
waste is hazardous by its nature (for example bio-medical, radioactive or e-waste, used oil, chemical or ETP sludge); \
"non_hazardous" when it says or clearly is not; "unclear" when you cannot tell. Never guess: a wrong class misleads the comparison.
- basis: at most twelve words saying why (the wording you relied on).

Consolidated or standalone: when a report prints both, use the consolidated columns. Return an empty list when the \
passages do not hold a waste-generated table by category."""

ROWS_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["rows"],
    "properties": {"rows": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "required": ["passage", "row", "col_current", "col_previous", "unit", "unit_meaning", "hazard_class", "basis"],
        "properties": {
            "passage": {"type": "string"}, "row": {"type": "integer"}, "col_current": {"type": "integer"},
            "col_previous": {"type": ["integer", "null"]}, "unit": {"type": "string"},
            "unit_meaning": {"type": "string", "enum": [*MEANINGS, "none", "unclear"]},
            "hazard_class": {"type": "string", "enum": ["hazardous", "non_hazardous", "unclear"]}, "basis": {"type": "string"},
        }}}},
}
BASIS_TEXT = {
    "consolidated": "Consolidated or standalone: when a report prints both, always use the consolidated figures (the whole group). "
                    "Use standalone figures only when no consolidated ones are printed for that KPI.",
    "standalone": "Consolidated or standalone: when a report prints both, always use the standalone figures (the company alone, not the group). "
                  "Use consolidated figures only when no standalone ones are printed for that KPI.",
}
ROWS_BASIS = {"consolidated": "Consolidated or standalone: when a report prints both, use the consolidated columns.",
              "standalone": "Consolidated or standalone: when a report prints both, use the standalone columns."}


def system_for(text: str, table: dict[str, str], basis: str) -> str:
    return text.replace(table["consolidated"], table.get(basis, table["consolidated"]))


HAZARD_CLASSES = ("hazardous", "non_hazardous", "unclear")
TOTAL_ROW = re.compile(r"\btotal\b|sub-?total", re.I)
SUM_TOLERANCE = 0.01


def _fmt(x: float) -> str:
    return f"{x:.2f}".rstrip("0").rstrip(".")


def hazardous_record(rows: list[dict], total: float | None) -> dict | None:
    """The 'hazardous waste' value from classified category rows: the sum of the hazardous ones, never a typed figure.

    Needs a check when a hazardous row was not read cleanly, when a row could not be classified, or when the categories do not add up
    to the report's total waste generated. None when no row is hazardous.
    """
    counted = [r for r in rows if r["hazard_class"] == "hazardous"]
    if not counted:
        return None
    reasons = []
    if unclear := [r["label"] for r in rows if r["hazard_class"] == "unclear"]:
        reasons.append(f"Could not tell whether these are hazardous: {', '.join(unclear)}")
    if bad := [r["label"] for r in counted if r.get("canonical") is None or r.get("status") not in ("verified", "confirmed")]:
        reasons.append(f"These hazardous rows were not read cleanly: {', '.join(bad)}")
    values = [r.get("canonical") for r in rows]
    if total and all(v is not None for v in values) and abs(sum(values) - total) > SUM_TOLERANCE * total:
        reasons.append(f"The categories add up to {_fmt(sum(values))} tonnes but the report's total waste generated is {_fmt(total)}: a category may be missing or counted twice")
    cur = sum(r["canonical"] for r in counted if r.get("canonical") is not None)
    prevs = [(r.get("previous") or {}).get("canonical") for r in counted]
    prev = sum(prevs) if all(p is not None for p in prevs) else None
    return {"kpi": "hazardous_waste", "status": "check" if reasons else "verified", "reason": "; ".join(reasons),
            "text": _fmt(cur), "value": cur, "unit_text": "tonnes", "canonical": cur, "canonical_unit": CANONICAL["mass"],
            "label": "Sum of the hazardous categories", "header": "", "source": None,
            "previous": None if prev is None else {"text": _fmt(prev), "value": prev, "header": "", "canonical": prev, "source": None},
            "method": "sum_of_categories", "rows": rows}


async def hazardous_from_rows(passages: list[dict], company: str, fy: str, page_words: Callable, call_json: Callable,
                              usage: dict, total: float | None, basis: str = "consolidated") -> dict | None:
    """Hazardous waste when the report prints no hazardous total: read each waste category, let the AI classify it, add up in code."""
    shown = candidates(passages, "resources", {"hazardous_waste", "waste_generated"}, True)
    if not shown:
        return None
    content = f"Company: {company}\nReporting year: {fy}\n\n{_passages_block(shown)}"
    try:
        raw, u = await call_json(system_for(ROWS_SYSTEM, ROWS_BASIS, basis), content, ROWS_SCHEMA)
    except Exception as exc:
        usage["errors"].append(f"waste categories: {exc}")
        return None
    usage["calls"] += 1
    usage["input_tokens"] += u.get("input_tokens", 0)
    usage["output_tokens"] += u.get("output_tokens", 0)
    rows, seen = [], set()
    for r in raw.get("rows") or []:
        key = (r["passage"], r["row"])
        if key in seen or r.get("hazard_class") not in HAZARD_CLASSES:
            continue
        seen.add(key)
        rec = check_pick({"kpi": "hazardous_waste", "passage": r["passage"], "row": r["row"], "col_current": r["col_current"],
                          "col_previous": r["col_previous"], "quote": "", "unit": r["unit"], "unit_meaning": r["unit_meaning"],
                          "caveat": "", "basis_note": ""}, shown, fy, page_words)
        if not rec or TOTAL_ROW.search(rec.get("label") or ""):
            continue
        rows.append({"label": rec["label"], "text": rec["text"], "unit_text": rec["unit_text"], "canonical": rec["canonical"],
                     "status": rec["status"], "reason": rec["reason"], "hazard_class": r["hazard_class"], "basis": r["basis"][:120],
                     "source": rec["source"], "previous": rec["previous"]})
    return hazardous_record(rows, total)


async def extract(passages: list[dict], company: str, fy: str, page_words: Callable, call_json: Callable,
                  only: set[str] | None = None, basis: str = "consolidated") -> tuple[dict, dict]:
    """The extracted KPIs for one report (all of them, or only the ids in `only`). Returns ({kpi_id: value record}, usage totals).

    `call_json(system, content, schema)` is the AI call; it may raise, in which case that group stays missing.
    """
    values: dict[str, dict] = {}
    usage = {"calls": 0, "input_tokens": 0, "output_tokens": 0, "errors": []}
    async def run(group: str, wanted: set[str], wide: bool) -> None:
        shown = candidates(passages, group, wanted, wide)
        if not shown:
            return
        try:
            raw, u = await call_json(system_for(SYSTEM, BASIS_TEXT, basis), present(group, fy, company, shown, wanted), SCHEMA)
        except Exception as exc:   # the AI wrapper raises AIUnavailable; any failure leaves the group for a person
            usage["errors"].append(f"{group}: {exc}")
            return
        usage["calls"] += 1
        usage["input_tokens"] += u.get("input_tokens", 0)
        usage["output_tokens"] += u.get("output_tokens", 0)
        for pick in raw.get("picks") or []:
            if pick.get("kpi") in wanted and pick["kpi"] not in values:
                rec = check_pick(pick, shown, fy, page_words)
                if rec:
                    if wide:
                        rec["wider_search"] = True
                    values[rec["kpi"]] = rec

    for group in GROUPS:
        wanted = {k["id"] for k in EXTRACTED if k["group"] == group and (only is None or k["id"] in only)}
        if wanted:
            await run(group, wanted, False)
    for group in GROUPS:     # second chance for what the first pass left blank: more passages, text too, and each one's neighbours
        left = {k["id"] for k in EXTRACTED if k["group"] == group and (only is None or k["id"] in only) and k["id"] not in values}
        if left:
            await run(group, left, True)
    if only is None or "hazardous_waste" in only:     # no printed hazardous total: add up the hazardous categories
        if (values.get("hazardous_waste") or {}).get("status") != "verified":
            wg = values.get("waste_generated") or {}
            rec = await hazardous_from_rows(passages, company, fy, page_words, call_json, usage,
                                            wg.get("canonical") if wg.get("status") in ("verified", "confirmed") else None, basis)
            if rec and (rec["status"] == "verified" or "hazardous_waste" not in values):
                values["hazardous_waste"] = rec
    for k in (k for k in EXTRACTED if only is None or k["id"] in only):
        values.setdefault(k["id"], {"kpi": k["id"], "status": "missing", "reason": "Not found in the report",
                                    "text": "", "value": None, "unit_text": "", "canonical": None,
                                    "canonical_unit": CANONICAL[k["kind"]], "source": None, "previous": None})
    return values, usage


def plausibility(values: dict[str, dict]) -> None:
    """Send figures that cannot be right to 'needs a check', whichever company they come from.

    A part larger than the whole it belongs to, and a jump of more than JUMP times since the previous year (usually a unit slip).
    Only verified figures are touched: a person's confirmation is never overridden.
    """
    def flag(rec: dict, why: str) -> None:
        rec["status"] = "check"
        rec["reason"] = "; ".join(t for t in (rec.get("reason"), why) if t)

    for part, whole in PARTS:
        a, b = values.get(part), values.get(whole)
        if a and b and a["status"] == "verified" and b["status"] in ("verified", "confirmed") \
                and a["canonical"] is not None and b["canonical"] is not None and a["canonical"] > b["canonical"] * 1.001:
            flag(a, f"Larger than {BY_ID[whole]['label'].lower()} ({b['text']}), which it is part of")
    for rec in values.values():
        prev = (rec.get("previous") or {}).get("canonical")
        kind = BY_ID[rec["kpi"]]["kind"] if rec.get("kpi") in BY_ID else ""
        if rec.get("status") == "verified" and kind in UNIT_KINDS and rec.get("canonical") and prev \
                and not (1 / JUMP <= rec["canonical"] / prev <= JUMP):
            flag(rec, f"More than {JUMP} times different from the previous year ({rec['previous']['text']}): possible unit slip")
