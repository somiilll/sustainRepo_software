"""Water and waste facts of a line: which Environment record it makes besides (or instead of) an emission.

Water: withdrawal, discharge, consumption or recycled. Waste: always generated; also recovered or disposed only when the
line says so. A fact the line does not show stays empty, and the reviewer is asked when the record cannot do without it.
"""
from __future__ import annotations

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
                "m³": "KiloLitres", "ml": "MegaLitres"}
MASS_UNITS = {"kg": "kg", "kgs": "kg", "mt": "MT", "t": "MT", "ton": "MT", "tonne": "MT", "tonnes": "MT"}
BATCH = 20
PLACE_LABELS = {"surface": "Surface water", "ground": "Groundwater", "seawater": "Seawater / desalinated", "produced": "Produced water",
                "third_party": "Third party", "others": "Others"}
PARALLEL = 4

SYSTEM = (
    "You read water and waste lines for environmental reporting. kind: water (water taken in, used up, reused, or wastewater "
    "sent out, including effluent or sewage treatment charges), waste (solid or liquid waste other than wastewater, including "
    "scrap and used oil) or neither.\n"
    "Water - stream: withdrawal (water taken or bought), discharge (wastewater or effluent sent out), consumption (water used up "
    "and not returned) or recycled (reused on site). source: where withdrawn water came from. destination: where discharged water "
    "went (a treatment plant or sewer of another party is third_party). treatment, water_stress, tds, sent_to_other_org: only if written.\n"
    "Waste - category: the waste type, judged from the material (used oil, chemical sludge or solvent: other_hazardous; metal, "
    "paper, wood or food scrap: other_non_hazardous). outcome: recovered or disposed only if the line says what happens to the "
    "waste (sent for recycling, sold to a recycler, landfill, incineration); otherwise generated_only. recovery or disposal: the "
    "method. location: onsite or offsite only if written.\n"
    "Use unknown whenever the line does not show a value. Never guess. In quotes, copy the words of the line that state each of "
    "treatment, water_stress, tds, sent_to_other_org, outcome and location.")

_FIELDS = {k: {"type": "string", "enum": [*v, "unknown"]} for options in OPTIONS.values() for k, v in options.items()}
SCHEMA = llm.obj({"lines": {"type": "array", "items": llm.obj({
    "i": {"type": "integer"}, "kind": {"type": "string", "enum": ["water", "waste", "neither"]}, **_FIELDS,
    "quotes": llm.obj({k: {"type": "string"} for k in MUST_BE_WRITTEN})})}})


def candidate(decision: dict, activity_id: str | None = None) -> str | None:
    """'water' or 'waste' when the classification says the line may belong to the Environment module."""
    aid = activity_id or decision.get("activity_id") or ""
    domain = aid.split(".")[0]
    if domain in ("water", "wastewater"):
        return "water"
    category = str((decision.get("factor_match") or {}).get("category") or "")
    return "waste" if domain == "waste" or category.startswith("C5") else None


def clean(values: dict) -> dict | None:
    """Keeps only known options of the line's kind."""
    options = OPTIONS.get(values.get("kind"))
    if not options:
        return None
    out = {"kind": values["kind"], **{k: values[k] for k, allowed in options.items() if values.get(k) in allowed}}
    if values["kind"] == "waste":
        outcome = out.setdefault("outcome", "generated_only")
        if outcome != "recovered":
            out.pop("recovery", None)
        if outcome != "disposed":
            out.pop("disposal", None)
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


def read(items: list[dict], decisions: dict) -> list[dict]:
    """Sets item['env'] on water and waste lines, reading each distinct line once; returns the usage record of each model call."""
    todo: dict[str, list[dict]] = {}
    for it in items:
        if candidate(decisions.get(it.get("group_key"), {})):
            todo.setdefault(facts_text(it), []).append(it)
    texts = list(todo)
    with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
        results = list(ex.map(_read_batch, [texts[k:k + BATCH] for k in range(0, len(texts), BATCH)]))
    for answers, _usage in results:
        for answer in answers:
            env = checked(answer, answer["text"]) or {"kind": "neither"}
            for it in todo[answer["text"]]:
                it["env"] = dict(env)
    return [usage for _answers, usage in results if usage]


def _water_activity(env: dict) -> str:
    return "wastewater.discharge" if env.get("stream") == "discharge" else "water.municipal"


def route_water(items: list[dict], decisions: dict) -> None:
    """A line read as water that was classified as waste becomes a water line: water is never a Scope 3 emission."""
    for it in items:
        env, decision = it.get("env"), decisions.get(it.get("group_key"), {})
        if env and env["kind"] == "water" and candidate(decision) == "waste":
            decisions[it["group_key"]] = {"activity_id": _water_activity(env), "factor_match": None, "confidence": None, "level": "likely",
                                          "tags": ["water_line"], "source": "environment", "context": {}, "alternatives": [], "question": None,
                                          "reason": "Water is reported as a Water KPI, not as a Scope 3 emission"}


def labelled(ghg: dict, env: dict) -> dict:
    """The classification shown for a water line: its record, and its source or destination."""
    stream = env.get("stream")
    if ghg.get("scope") != "water" or not stream:
        return ghg
    place = env.get("destination" if stream == "discharge" else "source")
    detail = PLACE_LABELS.get(place) or (ghg.get("subcategory_label") if stream == "withdrawal" else "")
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
    if env and env.get("stream") == "withdrawal" and ghg.get("subcategory") in SOURCE_OF_SUBCATEGORY:
        env.setdefault("source", SOURCE_OF_SUBCATEGORY[ghg["subcategory"]])
    return env


def question(env: dict | None) -> str | None:
    if not env:
        return None
    if env["kind"] == "water" and not env.get("stream"):
        return "Is this water withdrawal, discharge, consumption or recycled water?"
    if env["kind"] == "waste" and not env.get("category"):
        return "What type of waste is this? It decides hazardous or non-hazardous."
    return None


def unit_for(env: dict, unit: str | None) -> str | None:
    """The record's unit, or None when the line's unit cannot go into this record."""
    return (VOLUME_UNITS if env["kind"] == "water" else MASS_UNITS).get(str(unit or "").strip().lower())
