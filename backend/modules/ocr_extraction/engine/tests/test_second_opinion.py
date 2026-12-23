"""A lone AI answer below the ready level asks a second model; a remembered confident answer needs no glance."""
from __future__ import annotations

from conftest import FakeProvider, item
from extractor_core.decider.cascade import Classifier
from extractor_core.group import group_items
from extractor_core.memory import Memory
from extractor_core.validate import decision_basis

DIESEL = {"xqz": ("fuel_combustion", "fuel.diesel", "stationary_equipment")}
LPG = {"xqz": ("fuel_combustion", "fuel.lpg", "stationary_equipment")}


def it():
    x = item(description="xqz fuel batch", quantity=100, unit="L")
    x["item_id"] = "d1-0"
    group_items([x])
    return x


def classify(*providers, memory=None):
    return Classifier(memory=memory, providers=list(providers)).classify(it())


def test_two_models_agreeing_make_it_certain():
    d = classify(FakeProvider(DIESEL, name="jev", conf=0.9), FakeProvider(DIESEL, name="other", conf=0.9))
    assert d["source"] == "jev+other" and decision_basis(d)["level"] == "certain" and decision_basis(d)["tags"] == ["two_ai_agree"]


def test_two_models_disagreeing_stay_for_review():
    d = classify(FakeProvider(DIESEL, name="jev", conf=0.9), FakeProvider(LPG, name="other", conf=0.9))
    assert "please check" in d["reason"] and decision_basis(d)["level"] != "certain"


def test_a_lone_model_below_ready_is_still_likely():
    d = classify(FakeProvider(DIESEL, name="jev", conf=0.9))
    assert decision_basis(d)["level"] == "likely"


def test_remembered_confident_answer_needs_no_glance():
    mem = Memory()
    x = it()
    from extractor_core.group import memory_keys
    mem.save_decision("default", memory_keys(x)[0], "fuel.diesel", {"use_context": "stationary_equipment"}, "auto")
    d = Classifier(memory=mem, providers=[]).classify(x)
    assert d["source"] == "memory" and decision_basis(d) == {"level": "certain", "tags": ["remembered_ai_answer"]}


class WttProvider(FakeProvider):
    def __init__(self, pick, conf=0.95):
        super().__init__({}, name="wtt", conf=conf)
        self.pick = pick

    def decide(self, state, questions):
        from extractor_core.decider.base import Answer
        q = questions[0]
        assert q.name == "wtt_factor" and "none" in q.choices
        return {"wtt_factor": Answer(self.pick, self.conf)}, {"provider": "wtt", "cost_usd": 0.0}


CANDS = [{"id": "w1", "name": "Fuel oil"}, {"id": "w2", "name": "Gas oil"}, {"id": "w3", "name": "Burning oil"}]


def test_ai_picks_wtt_factor_from_the_closed_list():
    c = Classifier(providers=[WttProvider("w1")])
    entry, conf = c.pick_wtt({"description": "F.O. (Furnace Oil) 180 CST"}, "Residual Fuel Oil", CANDS)
    assert entry["name"] == "Fuel oil" and conf == 0.95


def test_wtt_none_or_unsure_gives_no_factor():
    assert Classifier(providers=[WttProvider("none")]).pick_wtt({"description": "Captive power"}, None, CANDS)[0] is None
    assert Classifier(providers=[WttProvider("w1", conf=0.4)]).pick_wtt({"description": "x"}, None, CANDS)[0] is None
    assert Classifier(providers=[WttProvider("w9")]).pick_wtt({"description": "x"}, None, CANDS)[0] is None


def test_likely_message_hides_the_two_ai_tag():
    from extractor_core.validate import plain
    assert plain(["two_ai_agree"]) == ["two AI models agree"]
