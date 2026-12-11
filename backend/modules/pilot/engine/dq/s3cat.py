"""Scope 3 category numbers (GHG Protocol): a question naming one the organisation has no records for is answered by code, with no AI call."""
from __future__ import annotations

import re

from ..scoped import OrgDB

NAMES = {1: "Purchased Goods and Services", 2: "Capital Goods", 3: "Fuel and Energy-Related Activities", 4: "Upstream Transportation and Distribution", 5: "Waste Generated in Operations",
         6: "Business Travel", 7: "Employee Commuting", 8: "Upstream Leased Assets", 9: "Downstream Transportation and Distribution", 10: "Processing of Sold Products",
         11: "Use of Sold Products", 12: "End-of-Life Treatment of Sold Products", 13: "Downstream Leased Assets", 14: "Franchises", 15: "Investments"}
_MENTION = re.compile(r"(?<![A-Za-z0-9])(?:c|cat(?:egory)?\.?\s*)(\d{1,2})(?![A-Za-z0-9])", re.I)


async def missing(org_id: str, question: str) -> str | None:
    """An answer when the question names a Scope 3 category with no records, otherwise None."""
    wanted = [n for n in dict.fromkeys(int(m) for m in _MENTION.findall(question)) if n in NAMES]
    if not wanted:
        return None
    have: set[int] = set()
    async for r in OrgDB(org_id).find("emission_records", {"scope": "scope3"}, {"category": 1}):
        m = re.match(r"\s*C(\d{1,2})\b", r.get("category") or "")
        if m:
            have.add(int(m.group(1)))
    gone = [n for n in wanted if n not in have]
    if not gone:
        return None
    named = ", ".join(f"C{n} {NAMES[n]}" for n in gone)
    covered = ", ".join(f"C{n} {NAMES[n]}" for n in sorted(have) if n in NAMES)
    return (f"No {named} emissions are recorded in SustainRepo. " + (f"Your Scope 3 data covers {covered}." if covered else "No Scope 3 emissions are recorded yet.")
            + " Scope 1 and Scope 2 sources such as Mobile Combustion, Stationary Combustion and Purchased Electricity are not Scope 3 categories.")
