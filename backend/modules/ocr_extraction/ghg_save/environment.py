"""Approved OCR water and waste lines -> Environment records (Water: all four; Waste: generated, recovered, disposal)."""
from __future__ import annotations

from extractor_core import environment as env_rules
from modules.esg_records.contracts import CreateRecordRequest, ReportingPeriod
from modules.esg_records.service import esg_records_service
from modules.esg_records.waste_schema import CATS, DISPOSAL_OPS, RECOVERY_OPS, SPILL_TABLE_KEY, STREAMS
from modules.esg_records.water_schema import (D_DESTS, OVERALL_TREATMENT_KEYS, W_SOURCES, apply_water_rules, d_key, d_total_key,
                                              ws_w_key)

from .saver import SaveError
from .water import evidence_files

RECOVERED = "Recovered / Diverted from disposal"
VERBS = {"Generated": "generated", RECOVERED: "recovered", "Disposal": "disposed"}
KILOGRAMS = {"kg": 1, "MT": 1000}


def legacy(rec: dict) -> dict | None:
    """Water lines extracted before environment facts were read: they were always withdrawals."""
    if rec.get("scope") != "water":
        return None
    source = env_rules.SOURCE_OF_SUBCATEGORY.get(rec.get("subcategory"))
    return {"kind": "water", "stream": "withdrawal", **({"source": source} if source else {})}


def _withdrawal(env: dict) -> list[str]:
    keys = ["quantity"]
    source = next((s for s in W_SOURCES if s[0] == env.get("source")), None)
    if source:
        keys.append(source[2])
    if env.get("water_stress"):
        keys.append("water_withdrawal_in_water_stress_area")
        keys += [ws_w_key(source[0])] if source else []
    if env.get("tds"):
        keys.append("freshwater_withdrawal" if env["tds"] == "freshwater" else "other_water_withdrawal")
    return keys


def _discharge(env: dict) -> list[str]:
    keys, treatment, stress = ["quantity"], env.get("treatment"), bool(env.get("water_stress"))
    dest = next((d for d in D_DESTS if d[0] == env.get("destination")), None)
    if dest:
        keys.append(dest[2])
        keys += [d_key(dest[0], treatment, False)] if treatment else []
    elif treatment:
        keys.append(OVERALL_TREATMENT_KEYS[treatment][0])
    if stress:
        keys.append("quantity_discharged_to_water_stress_area")
        if dest:
            keys.append(d_total_key(dest[0], dest[2], True))
            keys += [d_key(dest[0], treatment, True)] if treatment else []
    if env.get("tds"):
        keys.append("freshwater_discharge" if env["tds"] == "freshwater" else "other_water_discharge")
        if stress:
            keys.append("ws_discharge_freshwater" if env["tds"] == "freshwater" else "ws_discharge_other_water")
    if env.get("sent_to_other_org"):
        keys.append("water_sent_for_use_to_other_organization")
    return keys


def _consumption(env: dict) -> list[str]:
    source = {"ground": "ground_water", "surface": "surface_water", "third_party": "third_party_water",
              "seawater": "seawater_desalinated_water"}.get(env.get("source"))
    keys = ["quantity", *([f"water_consumed_through_{source}"] if source else [])]
    return keys + (["quantity_consumed_in_water_stress_area"] if env.get("water_stress") else [])


def _waste(env: dict, verb: str) -> list[str]:
    _code, _label, _letter, hazardous, stem = next(c for c in CATS if c[0] == env["category"])
    total = f"{'' if hazardous else 'non_'}hazardous_waste_{verb}"
    keys = ["quantity", total, f"{stem}_{verb}"]
    if verb == "generated":
        return keys
    method = env.get("recovery" if verb == "recovered" else "disposal")
    if method:
        operation = "incineration" if method.startswith("incineration") else method
        keys.append(next(op[4] for op in (RECOVERY_OPS if verb == "recovered" else DISPOSAL_OPS) if op[0] == operation))
        if method != "incineration":        # the breakdown needs to know whether energy was recovered
            keys.append(f"{total}_{method}")
    return keys + ([f"waste_{verb}_{env['location']}"] if env.get("location") else [])


NOT_A_VOLUME = "discharge_non_compliance_incidents"
TOTAL_KEY = {"recycled": "total_quantity_of_water_recycled"}
LITRES = {"Litres": 1, "KiloLitres": 1000, "MegaLitres": 1_000_000}


def prefill(env: dict, quantity: float | None, unit: str | None) -> dict:
    """The water form's starting values: the line's volume in every field the line's facts point to."""
    record_unit = env_rules.unit_for(env, unit)
    if not record_unit or quantity is None:
        return {}
    keys = [k for k in _streams(env)[0][2] if k != "water_sent_for_use_to_other_organization"]      # not on the Environment form
    return {k: v for key in keys for k, v in ((key, quantity), (f"{key}_unit", record_unit))}


def checked_values(stream: str, values: dict) -> dict:
    """The reviewer's water form, under the Environment module's own total rules."""
    typed = {}
    for key, value in values.items():
        if key.endswith("_unit") or value in (None, ""):
            continue
        try:
            typed[key] = float(value)
        except (TypeError, ValueError):
            raise ValueError(f"'{value}' is not a number") from None
        if key != NOT_A_VOLUME:
            typed[f"{key}_unit"] = values.get(f"{key}_unit") or "Litres"
    if not typed:
        raise ValueError("Enter at least one water value")
    return apply_water_rules("Water", stream.capitalize(), typed)


def described(env: dict) -> dict:
    """The source or destination shown for the line: only when the values name exactly one."""
    values, stream = env["values"], env["stream"]
    if stream == "withdrawal":
        found = ("source", [code for code, _l, key, *_ in W_SOURCES if values.get(key)])
    elif stream == "discharge":
        found = ("destination", [code for code, _l, key, *_ in D_DESTS if values.get(key)])
    else:
        return env
    out = {k: v for k, v in env.items() if k != found[0]}
    return {**out, found[0]: found[1][0]} if len(found[1]) == 1 else out


def total_litres(env: dict) -> float | None:
    key = TOTAL_KEY.get(env["stream"], "quantity")
    value = env["values"].get(key)
    return None if value is None else value * LITRES.get(env["values"].get(f"{key}_unit"), 1)


def planned(env: dict) -> list[str]:
    """The waste subcategories the line's own words point to."""
    extra = {"recovered": [RECOVERED], "disposed": ["Disposal"]}.get(env.get("outcome"), [])
    return ["Generated", *extra]


def prefill_waste(env: dict, quantity: float | None, unit: str | None) -> dict:
    """{subcategory: starting values} of the waste forms, from the line's weight."""
    record_unit = env_rules.unit_for(env, unit)
    if not record_unit or quantity is None:
        return {}
    out = {}
    for subcategory, verb in VERBS.items():
        keys = _waste(env, verb) if env.get("category") else ["quantity"]
        out[subcategory] = {k: v for key in keys for k, v in ((key, quantity), (f"{key}_unit", record_unit))}
    return out


def checked_records(records: dict) -> dict:
    """The reviewer's waste forms without empty fields."""
    out = {}
    for subcategory, values in records.items():
        if subcategory not in (*STREAMS, "Spills"):
            raise ValueError(f"Unknown waste subcategory '{subcategory}'")
        typed = {}
        for key, value in (values or {}).items():
            if key.endswith("_unit") or value in (None, "", []):
                continue
            if key != SPILL_TABLE_KEY:
                try:
                    value = float(value)
                except (TypeError, ValueError):
                    raise ValueError(f"'{value}' is not a number") from None
            typed[key] = value
            if unit := values.get(f"{key}_unit"):
                typed[f"{key}_unit"] = unit
        if typed:
            out[subcategory] = typed
    if not out:
        raise ValueError("Enter at least one waste value")
    return out


def described_waste(env: dict) -> dict:
    """The waste type and outcome shown for the line, read from the forms."""
    records = env["records"]
    keys = {key for values in records.values() for key in values}
    found = [code for code, _l, _r, _h, stem in CATS if any(key.startswith(f"{stem}_") for key in keys)]
    out = {**env, "outcome": "recovered" if RECOVERED in records else "disposed" if "Disposal" in records else "generated_only"}
    if found and env.get("category") not in found:
        out["category"] = found[0]
    return out


def total_kg(env: dict) -> float | None:
    records = env.get("records") or {}
    values = records.get("Generated") or next((v for v in records.values() if v.get("quantity") is not None), {})
    value = values.get("quantity")
    return None if value is None else value * KILOGRAMS.get(values.get("quantity_unit"), 1000)


def _shared(values: dict, share: float, first: bool) -> dict:
    """One month's part of the form; counts are not volumes and are written once."""
    out = {}
    for key, value in values.items():
        if key.endswith("_unit"):
            continue
        if key != NOT_A_VOLUME and f"{key}_unit" in values:
            out[key], out[f"{key}_unit"] = round(value * share, 6), values[f"{key}_unit"]
        elif first:
            out[key] = value
    return out


def _streams(env: dict) -> list[tuple[str, str, list[str]]]:
    """[(category, subcategory, field keys that receive the line's quantity)]."""
    if env["kind"] == "water":
        stream = env["stream"]
        keys = {"withdrawal": _withdrawal, "discharge": _discharge, "consumption": _consumption,
                "recycled": lambda _e: ["total_quantity_of_water_recycled"]}[stream](env)
        return [("Water", stream.capitalize(), keys)]
    out = [("Waste", "Generated", _waste(env, "generated"))]
    if env.get("outcome") == "recovered":
        out.append(("Waste", RECOVERED, _waste(env, "recovered")))
    elif env.get("outcome") == "disposed":
        out.append(("Waste", "Disposal", _waste(env, "disposed")))
    return out


def _measure(rec: dict) -> tuple[float | None, str | None]:
    """The physical quantity: a water formula's own (converted) value, else what the line shows."""
    fields = rec["fields"]
    return (fields["qty"], fields.get("qty_unit")) if fields.get("qty") is not None else (rec.get("quantity"), rec.get("unit"))


def plan(rec: dict, env: dict | None) -> list[tuple[str, str, dict]]:
    """[(category, subcategory, field values)] to write, checked before anything is saved. Empty when there is nothing to write.

    A line that also has an emission (Scope 3) is not held back by a unit the Environment record cannot take.
    """
    if not env or env.get("kind") == "neither":
        return []
    if missing := env_rules.question(env):
        raise SaveError(f"{missing} Answer it under Records on this line.")
    if env.get("values"):
        return [("Water", env["stream"].capitalize(), env["values"])]
    if env.get("records"):
        return [("Waste", subcategory, values) for subcategory, values in env["records"].items()]
    quantity, printed_unit = _measure(rec)
    unit = env_rules.unit_for(env, printed_unit)
    if unit and quantity is not None:
        return [(category, subcategory, {k: v for key in keys for k, v in ((key, quantity), (f"{key}_unit", unit))})
                for category, subcategory, keys in _streams(env)]
    if rec.get("scope") == "water":
        raise SaveError("Water needs a volume in litres, kL, m3 or ML (enter it in Edit).")
    return []


async def save(db, org: str, user: dict, rec: dict, env: dict, file_key: str | None, cache: dict) -> list[str]:
    records = plan(rec, env)
    if not records:
        return []
    if not rec.get("facility_id"):
        raise SaveError("Needs a facility before it can be saved")
    facility = await db.facilities.find_one({"id": rec["facility_id"], "organization_id": org, "is_deleted": {"$ne": True}}, {"_id": 0, "id": 1})
    if not facility:
        raise SaveError("The facility on this row no longer exists. Pick another in Edit.")
    categories = {}
    for category, subcategory, _values in records:
        cat = await db.esg_record_categories.find_one({"section": "environment", "category": category, "subcategory": subcategory}, {"_id": 0, "id": 1})
        if not cat:
            raise SaveError(f"{category} > {subcategory} is not set up in this system")
        categories[category, subcategory] = cat["id"]
    evidence = await evidence_files(db, org, user, file_key, (rec.get("evidence") or {}).get("file") or "document", cache)
    is_admin = user.get("role") in ("admin", "super_admin")
    ids = []
    for index, part in enumerate(rec.get("period_allocation") or [{"period": rec["reporting_period"], "share": 1.0}]):
        year, month = (int(x) for x in part["period"].split("-"))
        for category, subcategory, values in records:
            fields = _shared(values, part["share"], index == 0)
            data = CreateRecordRequest(
                facility_id=facility["id"], record_level="facility", category_id=categories[category, subcategory], category=category,
                subcategory=subcategory, reporting_period=ReportingPeriod(reporting_type="monthly", year=year, month=str(month)),
                field_values=fields, evidence_files=evidence, source_of_information="OCR Invoice Upload",
                notes=f"OCR extraction row {rec['row_id']}. {rec.get('description') or ''}".strip(), status="completed")
            try:
                record = await esg_records_service.create_record(section="environment", org_id=org, user_id=user.get("id"), data=data,
                                                                 allow_without_assignment=is_admin, is_admin=is_admin)
            except ValueError as e:
                raise SaveError(str(e)) from e
            except Exception as e:  # noqa: BLE001
                raise SaveError(getattr(e, "detail", None) or str(e)) from e
            ids.append(record["id"])
    return ids
