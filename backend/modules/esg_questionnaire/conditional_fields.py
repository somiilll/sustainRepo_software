"""Drops answers to follow-up fields whose controlling answer no longer shows them (e.g. agency name once 'No')."""
import copy
from typing import Any, Dict, List, Optional, Tuple

Rule = Tuple[str, str, Any]  # (dependent key, controlling key, value that shows it)


def _same(left: Any, right: Any) -> bool:
    return str(left).strip().lower() == str(right).strip().lower()


def _field_rules(config: Dict[str, Any]) -> List[Rule]:
    fields = (config.get("field_config") or {}).get("fields") or []
    return [(f["key"], f["conditional_on"]["field"], f["conditional_on"]["value"]) for f in fields if f.get("conditional_on")]


def _rules_for(config: Dict[str, Any]) -> List[Rule]:
    rules = _field_rules(config)
    if config.get("type") == "yes_no_with_text":
        rules.append(("text", "answer", "yes"))
    return rules


def _prune(node: Any, rules: List[Rule]) -> None:
    if isinstance(node, list):
        for item in node:
            _prune(item, rules)
    elif isinstance(node, dict):
        for key, controller, shown_when in rules:
            if key in node and controller in node and not _same(node[controller], shown_when):
                del node[key]
        for child in node.values():
            _prune(child, rules)


def prune_inactive_dependents(config: Optional[Dict[str, Any]], value: Any) -> Any:
    rules = _rules_for(config or {})
    if not rules or not isinstance(value, (dict, list)):
        return value
    pruned = copy.deepcopy(value)
    _prune(pruned, rules)
    return pruned
