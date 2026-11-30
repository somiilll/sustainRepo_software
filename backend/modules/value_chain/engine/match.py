"""Choose a factor for an input by rules. The supplier never picks a factor.

Order: exact (category, key, country, sector) -> same without sector -> same key, global (no country) -> none.
`None` means "no rule matched": the caller flags the line and may ask the AI for a suggestion.
"""


def norm(s: str | None) -> str:
    return " ".join(str(s or "").lower().split())


def pick_factor(factors: list[dict], category: str, key: str, country: str = "", sector: str = "") -> tuple[dict | None, str]:
    """Return (factor, rule). `factors` are the active factors of one customer."""
    pool = [f for f in factors if f.get("active", True) and f["category"] == category and f["key"] == key]
    if not pool:
        return None, "none"
    c, s = norm(country), norm(sector)
    if c:
        hit = [f for f in pool if norm(f.get("country")) == c]
        if hit:
            narrowed = [f for f in hit if norm(f.get("sector")) == s] if s else []
            return (narrowed or hit)[0], "country+sector" if narrowed else "country"
    glob = [f for f in pool if not f.get("country")]
    if glob:
        narrowed = [f for f in glob if norm(f.get("sector")) == s] if s else []
        if narrowed:
            return narrowed[0], "sector"
        # fuels exist per sector: with no matching sector fall back to Manufacturing, then to the first row
        manuf = [f for f in glob if norm(f.get("sector")) == "manufacturing"]
        return (manuf or glob)[0], "global"
    return None, "none"


def pick_grid(factors: list[dict], country: str) -> tuple[dict | None, str]:
    """Grid electricity: the country row, else the world average."""
    f, rule = pick_factor(factors, "electricity", "grid", country)
    if f and norm(f.get("country")) == norm(country) and country:
        return f, "country"
    g, _ = pick_factor(factors, "electricity", "grid_global")
    return (g, "global average") if g else (None, "none")
