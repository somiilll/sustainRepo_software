"""Water and waste facts of a line: which Environment record it makes besides (or instead of) an emission.

Water: withdrawal, discharge, consumption or recycled. Waste: always generated; also recovered or disposed only when the
line says so. A fact the line does not show stays empty: waste of no stated type counts in the total only, and water
of no stated source or destination is asked on the line.
"""
from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor

from . import llm
from .decider.profile import facts_text

# option codes are the ones the Environment module uses in its field keys
WASTE_CATEGORIES = ["e_waste", "bio_medical", "battery", "radioactive", "other_hazardous", "plastic", "c_and_d", "other_non_hazardous"]
HAZARDOUS = WASTE_CATEGORIES[:5]
OPTIONS = {
    "water": {"stream": ["withdrawal", "discharge", "consumption", "recycled"],
              "source": ["surface", "ground", "seawater", "produced", "third_party", "others"],
              "destination": ["surface", "ground", "seawater", "third_party", "others"],
              "treatment": ["no_treatment", "with_treatment", "primary", "secondary", "tertiary"],
              "water_stress": ["yes"], "tds": ["freshwater", "other_water"], "sent_to_other_org": ["yes"]},
    "waste": {"category": WASTE_CATEGORIES, "outcome": ["generated_only", "recovered", "disposed"],
              "recovery": ["recycled", "reused", "other_recovery"],
              "disposal": ["incineration_with_energy", "incineration_without_energy", "incineration", "landfilling", "other_disposal"],
              "location": ["onsite", "offsite"]},
}
MUST_BE_WRITTEN = ("treatment", "water_stress", "tds", "sent_to_other_org", "outcome", "location")
SOURCE_OF_SUBCATEGORY = {"Third-party / municipal water": "third_party", "Third-party water - tanker": "third_party",
                         "Groundwater": "ground", "Surface water": "surface", "Rainwater harvested": "others"}
VOLUME_UNITS = {"l": "Litres", "litre": "Litres", "litres": "Litres", "ltr": "Litres", "kl": "KiloLitres", "m3": "KiloLitres",
                "m³": "KiloLitres"}
MASS_UNITS = {"kg": "kg", "kgs": "kg", "mt": "MT", "t": "MT", "ton": "MT", "tonne": "MT", "tonnes": "MT"}
BATCH = 20
NAMES_WATER = re.compile(r"\b(water|waste ?water|effluent|sewage)\b", re.I)
WATER_HSN, ICE_HSN = "2201", "22019010"      # 2201: waters, packaged drinking water included; ice shares the heading
PLACE_LABELS = {"surface": "Surface water", "ground": "Groundwater", "seawater": "Seawater / desalinated", "produced": "Produced water",
                "third_party": "Third party", "others": "Others"}
PARALLEL = 8
RECORD_OF_ACTIVITY = {"water.municipal": ("withdrawal", "third_party"), "water.tanker": ("withdrawal", "third_party"),
                      "water.groundwater": ("withdrawal", "ground"), "water.surface": ("withdrawal", "surface"),
                      "water.rainwater": ("withdrawal", "others"), "water.recycled": ("recycled", None),
                      "wastewater.discharge": ("discharge", None)}

SYSTEM = (
    "You read water and waste lines for environmental reporting. kind: water (the water itself that is supplied, bought, used or "
    "reused, including packaged drinking water in jars, cans or bottles and tanker water, or wastewater sent out, including "
    "effluent or sewage treatment charges), waste (solid or liquid waste other than wastewater, including scrap and used oil) "
    "or neither. Goods and services that only involve water (pumps, filters, coolers, dispensers, empty bottles, treatment "
    "chemicals, pipes, testing, repairs) are neither.\n"
    "Water - stream: withdrawal (water taken or bought), discharge (wastewater or effluent sent out), consumption (water used up "
    "and not returned) or recycled (reused on site). A plain water quantity with nothing saying it is discharged, consumed or recycled is a withdrawal. source: where withdrawn water came from, only when the words (description or supplier) show it: borewell or well is ground; river, lake or canal is surface; water bought or supplied by another party (municipal, water board, industrial estate, tanker, packaged drinking water, a water supplier) is third_party; a bare 'water' or 'water consumption' is unknown. destination: where discharged water "
    "went (a sewer, a CETP or another party's treatment plant is third_party). treatment, water_stress, tds, sent_to_other_org: only if written.\n"
    "Waste - category: the waste type, judged from the material (used oil, chemical sludge or solvent: other_hazardous; metal, "
    "paper, wood or food scrap: other_non_hazardous). outcome: recovered only when the reporting company itself recycles, reuses "
    "or recovers the waste (in-house, its own plant, reused on its site). disposed when the line says the waste is disposed of, or "
    "is handed, sold or sent to another party (recycler, vendor, TSDF, cement plant), even for recycling or co-processing. "
    "generated_only when the line does not say what happens to it. recovery or disposal: the method (other_disposal when another "
    "party recycles or recovers it). location: onsite or offsite only if written.\n"
    "Use unknown whenever the line does not show a value. Never guess. In quotes, copy the words of the line that state each of "
    "treatment, water_stress, tds, sent_to_other_org, outcome and location.")

_FIELDS = {k: {"type": "string", "enum": [*v, "unknown"]} for options in OPTIONS.values() for k, v in options.items()}
SCHEMA = llm.obj({"lines": {"type": "array", "items": llm.obj({
    "i": {"type": "integer"}, "kind": {"type": "string", "enum": ["water", "waste", "neither"]}, **_FIELDS,
    "quotes": llm.obj({k: {"type": "string"} for k in MUST_BE_WRITTEN})})}})


def candidate(decision: dict, activity_id: str | None = None) -> str | None:
    """'water' or 'waste' when the classification says the line may belong to the Environment module."""
    aid = activity_id or decision.get("activity_id") or ""
    domain = aid.split(".")[0] or decision.get("domain") or ""
    if domain in ("water", "wastewater"):
        return "water"
    category = str((decision.get("factor_match") or {}).get("category") or "")
    return "waste" if domain == "waste" or category.startswith("C5") else None


def water_by_code(item: dict) -> bool:
    """The HSN code says the line is water."""
    code = re.sub(r"\D", "", str(item.get("hsn") or ""))
    return code.startswith(WATER_HSN) and code != ICE_HSN and not re.search(r"\bice\b", _description(item), re.I)


def _description(item: dict) -> str:
    return f"{item.get('description') or ''} {item.get('description_en') or ''}"


def may_be_water(item: dict) -> bool:
    """Lines to read even when the classification took them for a purchase."""
    return water_by_code(item) or bool(NAMES_WATER.search(_description(item)))


def clean(values: dict) -> dict | None:
    """Keeps only known options of the line's kind."""
    options = OPTIONS.get(values.get("kind"))
    if not options:
        return None
    out = {"kind": values["kind"], **{k: values[k] for k, allowed in options.items() if values.get(k) in allowed}}
    if values["kind"] == "water" and values.get("values"):      # the reviewer's water form
        out["values"] = values["values"]
    if values["kind"] == "waste":
        outcome = out.setdefault("outcome", "generated_only")
        if outcome != "recovered":
            out.pop("recovery", None)
        if outcome != "disposed":
            out.pop("disposal", None)
        if values.get("records"):      # the reviewer's waste forms, by subcategory
            out["records"] = values["records"]
    return out


def checked(answer: dict, text: str) -> dict | None:
    """The model's reading without facts whose words are not on the line."""
    quotes, line = answer.get("quotes") or {}, " ".join(text.lower().split())
    values = dict(answer)
    for key in MUST_BE_WRITTEN:
        quote = " ".join(str(quotes.get(key) or "").lower().split())
        if not quote or quote not in line:
            values.pop(key, None)
    return clean(values)


def _read_batch(texts: list[str]) -> tuple[list[dict], dict | None]:
    content = "Lines:\n" + "\n".join(f"{i}: {t}" for i, t in enumerate(texts))
    try:
        data, usage = llm.call_json("classify_fallback", SYSTEM, content, SCHEMA, max_tokens=6000)
    except llm.AIUnavailable:
        return [], None
    return [{**a, "text": texts[a["i"]]} for a in data.get("lines", []) if 0 <= a["i"] < len(texts)], {**usage, "step": "environment"}


def _reading_text(item: dict) -> str:
    extra = (("supplier", item.get("vendor")), ("what happens to it", item.get("route")))
    return " | ".join([facts_text(item), *(f"{label}: {value}" for label, value in extra if value)])


def read(items: list[dict], decisions: dict, cache: dict | None = None) -> list[dict]:
    """Sets item['env'] on water and waste lines, reading each distinct line once; returns the usage record of each model call.

    A line classified as something else is read when it may be water, and only a water answer is kept for it."""
    cache = {} if cache is None else cache      # line text -> answer, so a later call does not ask again
    todo: dict[str, list[dict]] = {}
    for it in items:
        if candidate(decisions.get(it.get("group_key"), {})) or may_be_water(it):
            todo.setdefault(_reading_text(it), []).append(it)
    texts = [t for t in todo if t not in cache]
    with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
        results = list(ex.map(_read_batch, [texts[k:k + BATCH] for k in range(0, len(texts), BATCH)]))
    for answers, _usage in results:
        for answer in answers:
            cache[answer["text"]] = checked(answer, answer["text"]) or {"kind": "neither"}
    for text, lines in todo.items():
        env = cache.get(text)
        for it in lines if env else []:
            if env["kind"] == "water" or candidate(decisions.get(it.get("group_key"), {})):
                it["env"] = dict(env)
    return [usage for _answers, usage in results if usage]


def _water_activity(env: dict) -> str:
    return "wastewater.discharge" if env.get("stream") == "discharge" else "water.municipal"


def water_decision(env: dict, by_person: bool = False) -> dict:
    basis = {"source": "user", "confidence": 0.99, "reason": "Set as water by reviewer"} if by_person else {
        "source": "environment", "confidence": None, "level": "likely", "tags": ["water_line"],
        "reason": "Water is reported as a Water KPI, not as a Scope 3 emission"}
    return {"activity_id": _water_activity(env), "factor_match": None, "context": {}, "alternatives": [], "question": None, **basis}


def chosen(decision: dict) -> bool:
    """Only a person's pick names a water source; the classification models guess it even for a line that just says 'Water'."""
    return decision.get("source") == "user" or decision.get("memory_source") == "user"


def _one_record(env: dict, decision: dict) -> bool:
    """True when the line's reading, or every model's pick, leads to one record, so there is nothing to ask."""
    if env.get("stream") and (env["stream"] != "withdrawal" or env.get("source")):
        return True
    picks = [decision.get("activity_id")]
    if "please check" in (decision.get("reason") or ""):      # the second model's different pick
        picks += [a.get("activity_id") for a in decision.get("alternatives", [])[:1]]
    records = {RECORD_OF_ACTIVITY.get(p) for p in picks}
    if env.get("stream"):      # a pick that contradicts what the line says is not a real choice
        records = {r for r in records if r and r[0] == env["stream"]}
    if len(records) != 1 or None in records:
        return env.get("stream") == "withdrawal"      # the record is known; only the source is asked
    stream, source = records.pop()
    env["stream"] = stream
    if source and chosen(decision):
        env.setdefault("source", source)
    return True


def _megalitres(item: dict, env: dict | None, decision: dict) -> None:
    """On a water line "ML" is a million litres; millilitres are written "ml" or "mL"."""
    is_water = (env or {}).get("kind") == "water" or candidate(decision) == "water"
    if is_water and str(item.get("unit") or "").strip() in ("ML", "Ml"):
        item["unit"] = "million litre"


def route_water(items: list[dict], decisions: dict) -> None:
    """Water is never a Scope 3 emission: a line read as water, or coded as water, becomes a water line."""
    for it in items:
        key = it.get("group_key")
        if key not in decisions:
            continue
        env = it.get("env")
        _megalitres(it, env, decisions[key])
        if water_by_code(it) and (env or {}).get("kind") != "water":
            env = it["env"] = {"kind": "water", "stream": "withdrawal", "source": "third_party"}
        if env and env["kind"] == "water" and candidate(decisions[key]) != "water":
            decisions[key] = water_decision(env)
        elif env and env["kind"] == "water" and _one_record(env, decisions[key]):
            decisions[key] = {**decisions[key], "level": "likely", "tags": ["water_line"], "question": None, "alternatives": [],
                              "reason": "The water record is the same whichever water type the models picked"}


def labelled(ghg: dict, env: dict) -> dict:
    """The classification shown for a water line: its record, and its source or destination."""
    stream = env.get("stream")
    if ghg.get("scope") != "water" or not stream:
        return ghg
    place = env.get("destination" if stream == "discharge" else "source")
    detail = PLACE_LABELS.get(place, "")
    return {**ghg, "category": f"water_{stream}", "category_label": f"Water {stream}", "subcategory_label": detail}


def for_row(item: dict, decision: dict, activity_id: str | None, ghg: dict) -> dict | None:
    """The environment facts of a main row: the line's reading, else what the classification alone shows."""
    kind = candidate(decision, activity_id)
    if not kind:
        return None
    env = item.get("env")
    if env is None or (kind == "water" and env.get("kind") != "water"):
        stream = "discharge" if str(activity_id or "").startswith("wastewater") else "withdrawal"
        env = {"kind": kind, **({"stream": stream} if kind == "water" and activity_id else {})}
    env = clean(env)
    if env and env.get("stream") == "withdrawal" and ghg.get("subcategory") in SOURCE_OF_SUBCATEGORY and chosen(decision):
        env.setdefault("source", SOURCE_OF_SUBCATEGORY[ghg["subcategory"]])
    return env


def question(env: dict | None) -> str | None:
    if not env:
        return None
    if env["kind"] == "water" and not env.get("stream"):
        return "Is this water withdrawal, discharge, consumption or recycled water?"
    return None


def unit_for(env: dict, unit: str | None) -> str | None:
    """The record's unit, or None when the line's unit cannot go into this record."""
    return (VOLUME_UNITS if env["kind"] == "water" else MASS_UNITS).get(str(unit or "").strip().lower())
