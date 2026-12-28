"""Approving a line teaches the organisation's memory which factor or activity that line takes, for later uploads."""
from __future__ import annotations

from .group import memory_keys, norm_text

MIXED = "mixed"      # approvals disagreed: nothing is reused for this key until a person sets it by editing a line
BY_APPROVAL = "by_approval"


def answer_of(row: dict) -> tuple[str | None, bool]:
    """(remembered value, chosen by hand) of an approved row."""
    review, decision = row.get("review") or {}, row.get("decision") or {}
    chosen = (review.get("override") or {}).get("factor") or review.get("factor")
    if chosen:
        return f"factor:{chosen['id']}", True
    match = decision.get("factor_match")
    value = f"factor:{match['id']}" if match else row.get("activity_id")
    return value, decision.get("source") == "user"


def _keys_of(item: dict) -> list[str]:
    if item.get("read_state") == "unreadable" or not norm_text(item.get("description_en") or item.get("description")):
        return []
    return [memory_keys(item)[0], *(["f:" + item["family"]] if item.get("family") else [])]


def _typed_by_person(decision: dict | None) -> bool:
    """A correction made through Edit or a question, as opposed to one learnt from an approval."""
    return bool(decision) and decision["source"] == "user" and not (decision.get("context") or {}).get(BY_APPROVAL)


def _new_memory(earlier: dict | None, answers: list[tuple[str, bool, dict]]) -> tuple[str, dict] | None:
    """(value, context) to store, or None to leave the memory as it is."""
    by_hand = {value for value, hand, _ in answers if hand}
    if not by_hand and _typed_by_person(earlier):
        return None
    values = by_hand or {value for value, _, _ in answers}
    if not by_hand and earlier and earlier["source"] == "user":
        values.add(earlier["activity_id"])
    value = next(iter(values)) if len(values) == 1 else MIXED
    context = next((c for v, _, c in answers if v == value), {})
    return value, context if by_hand else {**context, BY_APPROVAL: True}


def learn_from_approvals(memory, org: str, approved: list[tuple[dict, dict]]) -> None:
    """`approved` is [(main row, its item)]."""
    found: dict[str, list[tuple[str, bool, dict]]] = {}
    for row, item in approved:
        value, by_hand = answer_of(row)
        if not value or (row.get("review") or {}).get("no_learn"):
            continue
        for key in _keys_of(item):
            found.setdefault(key, []).append((value, by_hand, (row.get("decision") or {}).get("context") or {}))
    for key, answers in found.items():
        if learnt := _new_memory(memory.get_decision(org, key), answers):
            memory.save_decision(org, key, learnt[0], learnt[1], "user")
