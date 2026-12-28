"""Approvals teach the organisation's memory."""
from extractor_core.group import memory_keys
from extractor_core.learning import MIXED, learn_from_approvals
from extractor_core.memory import Memory

ITEM = {"description": "Inner carton", "unit": "Piece", "vendor": "Alpha", "family": "carton|x"}
KEY, FAMILY = memory_keys(ITEM)[0], "f:carton|x"


def _row(factor="a", **review):
    return {"decision": {"factor_match": {"id": factor}, "source": "claude"}, "review": review}


def _value(memory, key):
    return memory.get_decision("o", key)["activity_id"]


def test_approval_remembers_the_wording_and_the_product():
    memory = Memory()
    learn_from_approvals(memory, "o", [(_row(), ITEM), (_row(), ITEM)])
    assert _value(memory, KEY) == _value(memory, FAMILY) == "factor:a"
    assert memory.get_decision("o", KEY)["source"] == "user"


def test_disagreeing_approvals_are_not_reused_even_across_batches():
    memory = Memory()
    learn_from_approvals(memory, "o", [(_row("a"), ITEM)])
    learn_from_approvals(memory, "o", [(_row("b"), ITEM)])
    assert _value(memory, FAMILY) == MIXED


def test_a_factor_chosen_by_hand_wins():
    memory = Memory()
    learn_from_approvals(memory, "o", [(_row("a"), ITEM)])
    learn_from_approvals(memory, "o", [({**_row("a"), "review": {"factor": {"id": "b"}}}, ITEM), (_row("c"), ITEM)])
    assert _value(memory, KEY) == "factor:b"


def test_nothing_is_learnt_when_the_reviewer_unticked_remember_or_the_line_has_no_text():
    memory = Memory()
    learn_from_approvals(memory, "o", [(_row(no_learn=True), ITEM), (_row(), {**ITEM, "description": ""})])
    assert memory.get_decision("o", KEY) is None


def test_approvals_never_undo_a_typed_correction():
    memory = Memory()
    memory.save_decision("o", KEY, "factor:z", {}, "user")
    learn_from_approvals(memory, "o", [(_row("a"), ITEM)])
    assert _value(memory, KEY) == "factor:z"
