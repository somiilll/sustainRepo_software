"""Step 7 - checks that decide whether a row is Ready, Needs attention or needs a question answered.

Never fills defaults silently: no facility match -> flagged (the prototype wrote 'Default Facility').
"""
from __future__ import annotations

import re
from datetime import date

from . import environment
from .config import load
from .group import norm_vendor
from .periods import allocate, month_of, month_range, parse_date, plausible_month

PRICE_RANGES = [   # INR per canonical unit: tells a lump sum from a real quantity
    (r"^fuel\.(diesel|petrol)$", "L", 60, 140), (r"^fuel\.lpg$", "kg", 40, 160), (r"^fuel\.natural_gas$", "m3", 25, 130),
    (r"^fuel\.(furnace_oil|kerosene)$", "L", 35, 120), (r"^fuel\.coal", "kg", 2, 30), (r"^elec\.", "kWh", 2.5, 20),
    (r"^water\.", "L", 0.002, 0.25), (r"^refrigerant\.r", "kg", 150, 6000),
]


def _norm(s: str | None) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", (s or "").lower()).split())


def match_facility(item: dict, facilities: list[dict]) -> dict:
    """{'id','name','method','confidence'} - id None when nothing matched."""
    none = {"id": None, "name": None, "method": "none", "confidence": 0.0}
    if not facilities:
        return {**none, "method": "no facilities configured"}
    cn = re.sub(r"[^0-9a-z]", "", (item.get("consumer_number") or "").lower())
    if cn:
        for f in facilities:
            if any(cn == re.sub(r"[^0-9a-z]", "", str(x).lower()) for x in f.get("consumer_numbers", [])):
                return {"id": f["id"], "name": f["name"], "method": "consumer/meter number", "confidence": 0.98}
    hint = _norm(item.get("facility_hint"))
    if hint:
        for f in facilities:
            names = [_norm(f["name"])] + [_norm(a) for a in f.get("aliases", [])]
            if hint in names:
                return {"id": f["id"], "name": f["name"], "method": "facility name", "confidence": 0.97}
        for f in facilities:
            names = [_norm(f["name"])] + [_norm(a) for a in f.get("aliases", [])]
            if any(n and (n in hint or (len(hint) > 3 and hint in n)) for n in names):
                return {"id": f["id"], "name": f["name"], "method": "name in address/text", "confidence": 0.88}
            if any(_norm(k) and _norm(k) in hint for k in f.get("address_keywords", [])):
                return {"id": f["id"], "name": f["name"], "method": "address keyword", "confidence": 0.85}
    gst = (item.get("buyer_gstin") or "").upper().strip()
    if gst:
        hits = [f for f in facilities if gst in [g.upper() for g in f.get("gstins", [])]]
        if len(hits) == 1:
            return {"id": hits[0]["id"], "name": hits[0]["name"], "method": "buyer GSTIN", "confidence": 0.9}
    if len(facilities) == 1 and not hint:
        f = facilities[0]
        return {"id": f["id"], "name": f["name"], "method": "only facility in organisation", "confidence": 0.95}
    return none


def resolve_period(item: dict) -> dict:
    """{'reporting_period','allocation','confidence','method'}; a month with an impossible year is left empty."""
    found = _written_period(item)
    if found["reporting_period"] and not plausible_month(found["reporting_period"]):
        return {"reporting_period": None, "allocation": None, "confidence": 0.3, "method": "none", "impossible": found["reporting_period"]}
    return found


def _months_written(item: dict) -> tuple | None:
    """Two or more months written on the line, or on the title of a bill whose lines carry no date."""
    found = month_range(str(item.get("description") or ""), parse_date(item.get("date")))
    if not found and not item.get("date") and not item.get("period_hint"):
        title = month_range(str(item.get("context") or ""))
        found = title if title and len(allocate(*title)) <= 3 else None      # a whole-year sheet title is not a bill period
    return found if found and len(allocate(*found)) > 1 else None


def _written_period(item: dict) -> dict:
    s, e = parse_date(item.get("period_start")), parse_date(item.get("period_end"))
    if not (s and e) and (written := _months_written(item)):
        s, e = written
    if s and e:
        alloc = allocate(s, e)
        main = max(alloc, key=lambda a: a["share"])["period"]
        return {"reporting_period": main, "allocation": alloc if len(alloc) > 1 else None, "confidence": 0.96,
                "method": "billing period", "period_start": s.isoformat(), "period_end": e.isoformat()}
    if item.get("period_hint"):
        return {"reporting_period": item["period_hint"], "allocation": None, "confidence": 0.95, "method": "period column"}
    d = parse_date(item.get("date"))
    if d:
        # a purchase is booked in the month of its invoice; a utility bill's consumption month may be earlier
        utility = (item.get("doc") or {}).get("document_type") == "utility_bill" or item.get("nature") in ("electricity", "water", "steam_heat")
        return {"reporting_period": month_of(d), "allocation": None, "confidence": 0.8 if utility else 0.93, "method": "invoice date"}
    return {"reporting_period": None, "allocation": None, "confidence": 0.3, "method": "none"}


def doc_key(item: dict) -> str | None:
    inv = (item.get("invoice_number") or "").strip().lower()
    if not inv:
        return None
    who = (item.get("vendor_gstin") or norm_vendor(item.get("vendor")) or "?").lower()
    tot = ((item.get("doc") or {}).get("totals") or {}).get("grand_total") or item.get("amount") or 0
    return f"{who}|{inv}|{round(float(tot or 0))}"


# reading notes and AI number roles that belong to one side of a line
_SIDE_NOTE = {"quantity": re.compile(r"^Unit |^Quantity |for the quantity\b|read as (quantity|count|weight|distance)\b"),
              "amount": re.compile(r"^Currency not stated|for the amount\b|read as amount\b")}
_SIDE_ROLES = {"quantity": {"quantity", "count", "weight", "distance"}, "amount": {"amount"}}
_SIDE_FIELD = {"quantity": ("quantity", "unit"), "amount": ("amount",)}


def unused_side(row: dict) -> str | None:
    """The side of the line the calculation does not read: "quantity" when spend-based, "amount" otherwise, None when unknown."""
    calc = row.get("calc") or {}
    if row["ghg"].get("scope") == "water" or row.get("record") == "waste_kpi":
        return "amount"
    if not calc.get("formula_id"):
        return None
    return "quantity" if calc.get("ef_method") == "spend" else "amount"


def open_notes(row: dict, item: dict) -> list[str]:
    """The reading notes that can change the result of this row."""
    skip = _SIDE_NOTE.get(unused_side(row))
    return [n for n in item.get("read_notes") or [] if not (skip and skip.search(n))]


def _unclear_fields(row: dict, item: dict) -> list[str]:
    skip = _SIDE_FIELD.get(unused_side(row), ())
    return [f for f in item.get("low_confidence_fields") or [] if not any(word in f.lower() for word in skip)]


DISCHARGE_CHECK = "discharge_destination"


def needs_destination(row: dict) -> bool:
    env = row.get("env") or {}
    return not row.get("derived") and env.get("stream") == "discharge" and not env.get("destination") and not env.get("values")


SOURCE_CHECK = "withdrawal_source"


def needs_source(row: dict) -> bool:
    env = row.get("env") or {}
    return not row.get("derived") and env.get("stream") == "withdrawal" and not env.get("source") and not env.get("values")


def row_checks(row: dict, item: dict) -> list[dict]:
    c = []
    calc = row["calc"]
    kpi = row.get("record") == "waste_kpi"
    if calc.get("formula_id") is None and not row.get("no_record") and not kpi:
        if row["ghg"]["scope"] in ("scope_1", "scope_2", "biogenic"):
            c.append({"code": "needs_quantity", "level": "warn", "message": f"{', '.join(calc['missing'])} missing - Scope 1/2 cannot be spend-based"})
        else:
            c.append({"code": "cannot_calculate", "level": "warn", "message": "; ".join(calc["notes"]) or "Missing values"})
    env = row.get("env")
    if needs_destination(row):
        c.append({"code": DISCHARGE_CHECK, "level": "warn", "message": "Choose where this water is discharged"})
    if needs_source(row):
        c.append({"code": SOURCE_CHECK, "level": "warn", "message": "Choose where this water comes from"})
    if missing := environment.question(env):
        c.append({"code": "environment_detail", "level": "error", "message": missing})
    elif env and env["kind"] != "neither" and not environment.unit_for(env, row.get("unit")):
        need = "a volume (litres, kL or m3)" if env["kind"] == "water" else "a weight (kg or MT)"
        c.append({"code": "environment_unit", "level": "warn", "message": f"No {env['kind']} record without {need}"})
    unused = unused_side(row)
    for n in calc.get("notes", []) if unused != "quantity" else []:      # these notes are all about the quantity
        if n and "Spend-based" not in n and "Cannot calculate" not in n:
            c.append({"code": "unit_note", "level": "warn", "message": n})
    for n in calc.get("info", []):
        c.append({"code": "calc_info", "level": "info", "message": n})
    act = load().taxonomy.get(row["activity_id"]) if row.get("activity_id") else None
    dim = row.get("dimension")
    if unused != "quantity" and act and dim and dim not in ("currency", "unknown") and dim not in act["dimensions"]:
        c.append({"code": "unit_dimension", "level": "warn",
                  "message": f"Unit '{item.get('unit')}' ({dim}) does not fit {act['label'][:40]} - check the unit"})
    q = row.get("quantity")
    water = row["ghg"]["scope"] == "water" or kpi      # a water or waste record is a quantity: the amount paid is never checked
    if q is not None and q < 0:
        c.append({"code": "negative", "level": "warn", "message": "Negative quantity (credit note or reversal?)"})
    if unclear := _unclear_fields(row, item):
        c.append({"code": "unclear_on_document", "level": "warn", "message": "Unclear on the document: " + ", ".join(unclear)})
    c += [{"code": "row_read", "level": "warn", "message": n} for n in open_notes(row, item)]
    if not row["facility"]["id"]:
        sug = (row["facility"].get("suggestion") or {}).get("name")
        hint = f" for {item['facility_hint'][:60]!r}" if item.get("facility_hint") else ""
        c.append({"code": "facility_unmatched", "level": "warn",
                  "message": f"Facility{hint} not recognised - did you mean {sug!r}? Confirm it to assign" if sug else f"No facility matched{hint} - choose one"})
    elif row["facility"]["method"] == "only facility in organisation":
        c.append({"code": "facility_assumed", "level": "info", "message": "Assigned to the only facility in the organisation"})
    p = row["period"]
    if not p["reporting_period"]:
        message = f"The date has an impossible year ({p['impossible'][:4]}) - choose the reporting month" if p.get("impossible") else "No billing period or date found"
        c.append({"code": "no_period", "level": "warn", "message": message})
    else:
        try:
            y, m = map(int, p["reporting_period"].split("-"))
            if date(y, m, 1) > date.today():
                c.append({"code": "future_period", "level": "error", "message": f"Period {p['reporting_period']} is in the future"})
        except ValueError:
            pass
        if p["method"] == "invoice date" and (item.get("doc") or {}).get("document_type") == "utility_bill":
            c.append({"code": "period_from_bill_date", "level": "info", "message": "Period taken from the bill date - the consumption month may be earlier"})
    if not item.get("vendor") and item["source"].get("kind") == "document":
        c.append({"code": "no_vendor", "level": "info", "message": "Vendor not found on the document"})
    if item["source"].get("hidden_sheet"):
        c.append({"code": "hidden_sheet", "level": "info", "message": "Row comes from a hidden sheet"})
    if item.get("spend_note") and not water and row.get("amount") is not None:
        c.append({"code": "spend_includes_extras", "level": "info", "message": item["spend_note"]})
    if item.get("spend_warning") and unused != "amount" and not water and row.get("amount") is not None and not row.get("derived"):
        c.append({"code": "amount_uncertain", "level": "warn", "message": item["spend_warning"]})
    c += [{"code": "line_note", "level": "info", "message": n} for n in item.get("line_notes") or [] if not row.get("derived")]
    return c


ORDER = ["certain", "likely", "uncertain", "guess"]
FACILITY_LEVEL = {"chosen by you": "certain", "you chose this before": "certain", "default for rows without a facility": "certain",
                  "exact name": "certain", "known alias": "certain", "similar name - please confirm": "uncertain"}
PERIOD_LEVEL = {"billing period": "certain", "period column": "certain", "invoice date": "likely"}


def _worse(a: str, b: str) -> str:
    return max(a, b, key=ORDER.index)


TAG_TEXT = {"remembered_ai_answer": "remembered from an earlier confident answer", "two_ai_agree": "two AI models agree", "unknown_brand": "brand not recognised", "material_inferred": "material guessed from the name", "ambiguous_between_options": "more than one option fits",
            "spend_proxy": "estimated from the amount spent", "no_good_option": "no clear match", "variant_unspecified": "variant not stated", "excluded_by_definition": "industry definition may exclude this item",
            "unit_printed": "unit is printed", "currency_printed": "currency is printed", "column_pattern": "same as the other rows", "spec_in_name": "number is part of the item name",
            "only_number_in_row": "only number on the row", "code_or_serial": "looks like a code or serial number", "unit_assumed": "unit was assumed", "brand_unknown": "brand not recognised", "product_inferred": "product guessed from the name",
            "missing_value": "value is missing", "needs_disposal_route": "disposal route not stated", "ai_read": "read by AI",
            "ambiguous_between_roles": "could be a quantity or an amount", "no_context": "nothing nearby to confirm it"}
TAG_HIDDEN = {"waste_line", "haiku_final", "jev_pick", "org_context_used", "exact_name", "none"}


def plain(tags: list) -> list[str]:
    return list(dict.fromkeys(TAG_TEXT.get(t, t.replace("_", " ")) for t in tags if t not in TAG_HIDDEN))


def decision_basis(d: dict) -> dict:
    """What the classification rests on. Factor decisions carry the AI's own level and tags; the other flows (Jev, OpenAI, memory) are described by method."""
    if d.get("level"):
        return {"level": d["level"], "tags": d.get("tags") or []}
    src, c = d.get("source") or "", d.get("confidence") or 0
    if src == "user" or (src == "memory" and d.get("memory_source") == "user"):
        return {"level": "certain", "tags": ["confirmed_by_you"]}
    if src == "memory":
        return {"level": "certain", "tags": ["remembered_ai_answer"]}
    if src == "none" or not d.get("activity_id"):
        return {"level": "none", "tags": ["no_match"]}
    tags = ["two_ai_agree"] if "+" in src else [SOURCE_NAME.get(src, src)]
    rev = load().policy["review"]
    return {"level": "certain" if c >= rev["ready_threshold"] else "likely" if c >= rev["ask_below"] else "uncertain", "tags": tags}


def read_basis(row: dict, item: dict) -> dict:
    if row["calc"].get("formula_id") is None:
        return {"level": "none", "tags": ["missing_value"]}
    skip = {"identifier"} | _SIDE_ROLES.get(unused_side(row), set())
    ai = [a for a in (item.get("scan") or {}).get("ai_levels") or [] if a.get("role") not in skip]
    level, tags = "certain", ["read_from_row"]
    for a in ai:
        level, tags = _worse(level, a["level"]), (a.get("tags") or ["ai_read"]) if _worse(level, a["level"]) == a["level"] else tags
    if open_notes(row, item):
        level, tags = _worse(level, "uncertain"), tags + ["see_notes"]
    if any("quantity" in f.lower() or f.lower() in ("unit", "amount") for f in _unclear_fields(row, item)):
        level, tags = _worse(level, "uncertain"), tags + ["unclear_on_document"]
    return {"level": level, "tags": tags}


def disagreed(decision: dict) -> bool:
    return "please check" in (decision.get("reason") or "")


def finish(row: dict, item: dict) -> dict:
    pol = load().policy["review"]
    fm, pm = row["facility"].get("method") or "", row["period"].get("method") or ""
    plevel = PERIOD_LEVEL.get(pm, "none")
    if pm == "invoice date" and (row["period"].get("confidence") or 1) < 0.9:
        plevel = "uncertain"
    basis = {"classification": decision_basis(row["decision"]), "quantity": read_basis(row, item),
             "facility": {"level": FACILITY_LEVEL.get(fm, "none") if row["facility"].get("id") else "none", "tags": [fm] if fm else []},
             "period": {"level": plevel, "tags": [pm] if pm and pm != "none" else []}}
    for v in basis.values():
        v["notes"] = plain(v.get("tags") or [])
    row["basis"] = basis
    row["read_tags"] = (item.get("scan") or {}).get("ai_levels") or []
    levels = {c["level"] for c in row["checks"]}
    good = lambda k: basis[k]["level"] in ("certain", "likely")      # noqa: E731
    if row["decision"].get("question") or basis["classification"]["level"] in ("uncertain", "guess", "none"):
        row["review_status"] = "ask"
    elif not disagreed(row["decision"]) and good("classification") and good("quantity") and basis["facility"]["level"] != "none" and basis["period"]["level"] != "none" \
            and not ({"warn", "error"} & levels if pol["ready_requires_no_warnings"] else {"error"} & levels):
        row["review_status"] = "ready"
    else:
        row["review_status"] = "needs_attention"
    row["trust"] = trust(row)
    return row


TRUST_LABEL = {"high": "High", "check": "Check", "needs_you": "Needs you"}


def trust(row: dict) -> dict:
    """A plain label with reasons, no percentages: {'level': high | check | needs_you, 'label', 'reasons': [..]}.

    High      identified (exact name, your confirmation, or the AI says certain or likely) and nothing looks odd.
    Check     the two models disagreed, or there is a warning.
    Needs you a question is open, a value is missing, or a check failed."""
    d, b, checks = row["decision"], row["basis"], row.get("checks") or []
    needs: list[str] = []
    look: list[str] = []
    good: str | None = None
    cl = b["classification"]
    tags = ", ".join(plain(cl["tags"])[:3])

    if row.get("review_status") == "ask":
        needs.append(d.get("question") or "We are not sure what this item is")
    if row["calc"].get("formula_id") is None and not row.get("no_record"):
        needs.append("A quantity or value is missing, so it cannot be calculated")
    if not row["period"].get("reporting_period"):
        needs.append("No period found")
    needs += [c["message"] for c in checks if c["level"] == "error"]
    if disagreed(d):
        look.append("Two methods gave different answers")

    if cl["level"] == "certain":
        good = "Matched exactly" if "exact_name" in cl["tags"] else "You confirmed this item before" if "confirmed_by_you" in cl["tags"] else f"Clearly identified ({tags})" if tags else "Clearly identified"
    look += [c["message"] for c in checks if c["level"] == "warn" and c["code"] != "facility_unmatched"]
    if b["quantity"]["level"] in ("uncertain", "guess"):
        look.append("A value used in the calculation was hard to read")
    if b["period"]["level"] in ("likely", "uncertain") and row["period"].get("reporting_period"):
        look.append("The period is a best guess")

    if needs:
        level, reasons = "needs_you", needs
    elif look:
        level, reasons = "check", look
    else:
        level, reasons = "high", [good or "Nothing looks odd"]
    return {"level": level, "label": TRUST_LABEL[level], "reasons": reasons[:4]}


SOURCE_NAME = {"jev": "Jev", "claude": "Claude", "openai_decisions": "OpenAI"}
