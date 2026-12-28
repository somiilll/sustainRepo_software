"""Product profile of a purchased item and the key that says which lines are the same product.

Two lines are the same product only when name, material, form, function, unit type and HSN chapter all agree. Sizes, grades,
brands and quantities are left out of the profile. Anything unclear stays alone.
"""
from __future__ import annotations

from .decider import describe
from .decider.factors import words
from .group import UNREADABLE_KEY, dimension, norm_text

NOT_GROUPED = {"service", "fuel_or_energy"}      # their factor depends on who did what where, which each line must show itself
# line facts that can change the factor even when the product is the same
CONTEXT_FIELDS = ("nature", "disposal_method", "waste_type", "used_in", "freight_mode", "travel_mode")


def profile_of(reading: dict) -> dict:
    return {k: reading[k] for k in describe.PROFILE if reading.get(k)}


def family_key(item: dict, reading: dict | None = None) -> str | None:
    reading = reading or item.get("profile") or describe.lookup(describe.text_of(item))
    if not reading or reading.get("unknown") or reading.get("function") in (*NOT_GROUPED, None):
        return None
    named = words(reading.get("product") or "")
    if not named & words(describe.text_of(item)):      # a name the line itself does not support could merge unrelated lines
        return None
    name = " ".join(sorted(named))
    form = (reading.get("form") or "").split()
    context = " ".join(norm_text(str(item.get(k) or "")) for k in CONTEXT_FIELDS).strip()
    return "|".join([name, reading.get("material") or "unknown", " ".join(sorted(words(form[-1]))) if form else "",       # "threaded fitting" and "fitting" are one form
                     " ".join(sorted(words(reading.get("qualifier") or ""))), reading["function"], dimension(item), str(item.get("hsn") or "")[:4], context])


def match_key(item: dict) -> str | None:
    """Lines that may share a reviewer's answer: the same product, or else exactly the same wording."""
    group = item.get("group_key")
    if item.get("read_state") == "unreadable" or group == UNREADABLE_KEY:
        return None
    return item.get("family") or (f"g:{group}" if group else None)


def tag(items: list[dict], representative: dict) -> None:
    """Keep the profile and product key on every line of a group; only its representative line was read by the AI."""
    reading = describe.lookup(describe.text_of(representative))
    if not reading:
        return
    for item in items:
        item["profile"] = profile_of(reading)
        item["family"] = family_key(item, reading)
