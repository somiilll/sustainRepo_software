"""When does "except ..." rule a line out?

A rule belongs to the product or product class it names, so single words are not filtered blindly: a one-word exclusion
applies to what the item is (its head noun) or is made of, never to a modifier. "Office Supplies (except Paper)" keeps
paper clips, and rules out a paper folder.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .decider.factors import words

_EXCEPT = re.compile(r"\(\s*except\s+((?:[^()]|\([^()]*\))*)\)", re.I)
_LIST = re.compile(r",|\band\b|\bor\b")
_MAKING = words("manufacturing making producing")          # says how, not which product


@dataclass(frozen=True)
class ItemWords:
    every: frozenset                     # all words that describe the line
    classes: frozenset = frozenset()     # what it is (head noun) and what it is made of


@dataclass(frozen=True)
class Exclusion:
    product: frozenset
    unless: frozenset = frozenset()      # "vacuum pumps (except laboratory)" does not exclude a laboratory pump

    def applies(self, item: ItemWords) -> bool:
        if not self.product or self.unless & item.every:
            return False
        return self.product <= (item.classes if len(self.product) == 1 else item.every)


def included_text(text: str) -> str:
    """The text without its "(except ...)" parts, so that an excluded product never counts as a match."""
    return " ".join(_EXCEPT.sub(" ", text).split())


def listed(text: str) -> list[Exclusion]:
    """Exclusions written as "(except copper and aluminum)" in a title or product description."""
    return [Exclusion(words(part)) for group in _EXCEPT.findall(text) for part in _LIST.split(group) if words(part)]


def activity(text: str) -> Exclusion:
    """One cross-referenced activity, such as "Manufacturing vacuum pumps (except laboratory)"."""
    unless = frozenset().union(*(words(g) for g in _EXCEPT.findall(text)))
    head = re.split(r",? such as ", re.sub(r"\([^()]*\)", " ", included_text(text)))[0]      # examples are qualified by the head
    return Exclusion(words(head) - _MAKING, unless)
