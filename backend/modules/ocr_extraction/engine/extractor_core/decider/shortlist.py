"""How many of the ranked factor names the final model sees: enough to cover most of the first model's probability."""
from __future__ import annotations


def shortlist(choice: str | None, probabilities: dict[str, float], keys: list[str], *, coverage: float, minimum: int, maximum: int) -> list[str]:
    """The first model's choice, then by probability until `coverage` of the mass on real names is reached.

    `keys` are the real names (never "none") in retrieval order; they fill the list up to `minimum`.
    """
    mass = {k: probabilities[k] for k in keys if probabilities.get(k)}
    target = coverage * sum(mass.values())
    picked = [choice] if choice in keys else []
    covered = mass.get(choice, 0.0) if picked else 0.0
    for key in sorted(mass, key=lambda k: -mass[k]):
        if len(picked) >= maximum or (len(picked) >= minimum and covered >= target):
            break
        if key not in picked:
            picked.append(key)
            covered += mass[key]
    for key in keys:
        if len(picked) >= minimum:
            break
        if key not in picked:
            picked.append(key)
    return picked
