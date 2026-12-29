"""Water and waste facts: only what the line states, and a question when the record cannot do without it."""
from extractor_core import environment


def _answer(**values):
    return {"quotes": {}, **values}


def test_recovered_or_disposed_needs_the_words_on_the_line():
    claimed = _answer(kind="waste", category="other_non_hazardous", outcome="recovered", recovery="recycled", quotes={"outcome": "sent for recycling"})
    assert environment.checked(claimed, "MS metal scrap") == {"kind": "waste", "category": "other_non_hazardous", "outcome": "generated_only"}
    assert environment.checked(claimed, "MS scrap sent for  recycling")["outcome"] == "recovered"


def test_unknown_type_is_asked():
    assert environment.question(environment.checked(_answer(kind="water", stream="unknown"), "water"))
    assert environment.question({"kind": "waste", "outcome": "generated_only"}) is None      # counted in the total only
    assert environment.question({"kind": "water", "stream": "discharge"}) is None


def test_classification_alone_gives_a_stream_but_no_waste_type():
    ghg = {"subcategory": "Third-party / municipal water"}
    picked = environment.for_row({}, {"source": "user"}, "water.municipal", ghg)
    assert picked == {"kind": "water", "stream": "withdrawal", "source": "third_party"}
    guess = environment.for_row({}, {"source": "jev", "confidence": 1.0}, "water.municipal", ghg)
    assert guess == {"kind": "water", "stream": "withdrawal"}
    waste = environment.for_row({}, {"factor_match": {"category": "C5 - Waste Generated in Operations"}}, None, {})
    assert waste == {"kind": "waste", "outcome": "generated_only"}


def test_record_units():
    assert environment.unit_for({"kind": "water"}, "KL") == "KiloLitres"
    assert environment.unit_for({"kind": "waste"}, "Tonnes") == "MT"
    assert environment.unit_for({"kind": "waste"}, "Nos") is None


def test_each_distinct_line_is_read_once(monkeypatch):
    sent = []

    def fake(_task, _system, content, _schema, **_kw):
        sent.append(content)
        return {"lines": [{"i": 0, "kind": "water", "stream": "withdrawal", "quotes": {}}]}, {"provider": "fake"}

    monkeypatch.setattr(environment.llm, "call_json", fake)
    items = [{"description": "Water tanker", "unit": "KL", "group_key": "w"} for _ in range(500)]
    spent = environment.read(items, {"w": {"activity_id": "water.tanker"}})
    assert len(sent) == 1 and len(spent) == 1
    assert all(it["env"] == {"kind": "water", "stream": "withdrawal"} for it in items)


def test_hsn_2201_is_water_but_ice_is_not():
    jar = {"description": "Drinking water jar 20 Ltr", "hsn": "22011010", "group_key": "j"}
    ice = {"description": "Ice blocks", "hsn": "22019010", "group_key": "i"}
    decisions = {"j": {"factor_match": {"category": "C1 - Purchased Goods"}}, "i": {"factor_match": {"category": "C1 - Purchased Goods"}}}
    environment.route_water([jar, ice], decisions)
    assert decisions["j"]["activity_id"] == "water.municipal" and jar["env"]["stream"] == "withdrawal"
    assert "activity_id" not in decisions["i"] and "env" not in ice


def test_a_purchase_that_only_names_water_stays_a_purchase(monkeypatch):
    def fake(*_a, **_kw):
        return {"lines": [{"i": 0, "kind": "waste", "category": "plastic", "quotes": {}}]}, {"provider": "fake"}

    monkeypatch.setattr(environment.llm, "call_json", fake)
    pump = {"description": "Water pump", "group_key": "p"}
    decisions = {"p": {"factor_match": {"category": "C2 - Capital Goods"}}}
    environment.read([pump], decisions)
    environment.route_water([pump], decisions)
    assert "env" not in pump and "activity_id" not in decisions["p"]


def test_a_model_guess_does_not_name_the_water_source():
    line = {"description": "Water KL", "group_key": "w", "env": {"kind": "water", "stream": "withdrawal"}}
    decisions = {"w": {"activity_id": "water.municipal", "confidence": 1.0, "source": "jev"}}
    environment.route_water([line, dict(line, env=dict(line["env"]))], decisions)
    assert "source" not in line["env"] and decisions["w"]["question"] is None
