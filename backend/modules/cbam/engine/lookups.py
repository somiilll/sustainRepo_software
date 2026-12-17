"""Default value and benchmark selection (Guidance 4, Figure 2-4)."""
import re
from dataclasses import dataclass

from ..reference.countries import iso_of
from ..reference.loader import ANNEX_IV, OTHER, BMOption, ReferenceData, digits
from .guards import CbamError

# CN prefixes for goods the DV file does not tabulate.
EXTRA_SECTORS = {"271600": "Electricity", "28041000": "Hydrogen"}


@dataclass
class DVHit:
    country_table: str  # which table the value came from
    code: str
    description: str
    sector: str
    direct: float | None
    indirect: float | None
    total: float
    route: str
    mk: dict | None = None  # stored published columns with mark-up, by year band


def marked(hit: "DVHit", year: int, sector: str, mu: float) -> tuple[float, float, float]:
    """(direct, indirect, total) with mark-up. Uses the stored published column when the mark-up is the Regulation's; otherwise rounds the same way."""
    from ..reference.loader import REG_MARKUP, REG_MARKUP_FERTILISERS, marked_up
    band = min(max(year, 2026), 2028)
    reg = REG_MARKUP_FERTILISERS if sector == "Fertilisers" else REG_MARKUP[band]
    if hit.mk and abs(mu - reg) < 1e-12 and band in hit.mk:
        d, i, t = hit.mk[band]
    else:
        d, i, t = marked_up(hit.direct, mu), marked_up(hit.indirect, mu), marked_up(hit.total, mu)
    return (d if d is not None else t), (i or 0.0), t


def _match(rows, cn: str):
    """Most specific row whose code is a prefix of the CN (or whose TARIC code extends it)."""
    best = None
    for r in rows:
        if cn.startswith(r.code) or (len(r.code) > len(cn) and r.code.startswith(cn)):
            if best is None or len(r.code) > len(best.code):
                best = r
    return best


def sector_of(ref: ReferenceData, cn) -> str | None:
    cn = digits(cn)
    for p, s in EXTRA_SECTORS.items():
        if cn.startswith(p):
            return s
    hit = _match(ref.dv.get(OTHER, []), cn)
    return hit.sector if hit else None


def country_table(ref: ReferenceData, country: str | None) -> str | None:
    """EC table name for an origin as typed in customs data ('Vietnam' -> 'Viet Nam', 'Turkey' -> 'Türkiye')."""
    if not country:
        return None
    if country in ref.dv:
        return country
    iso = iso_of(country)["iso3"]
    if not iso:
        return None
    return next((t for t in ref.dv if iso_of(t)["iso3"] == iso), None)


def lookup_dv(ref: ReferenceData, country: str | None, cn, precursor: bool = False) -> DVHit:
    """Country table first; '-' or missing -> 'Other countries'; unknown-origin precursor -> Annex IV."""
    cn = digits(cn)
    tables = []
    table = country_table(ref, country)
    if table:
        tables.append(table)
    if precursor and not country:
        tables.append(ANNEX_IV)
    tables.append(OTHER)
    for t in tables:
        hit = _match(ref.dv[t], cn)
        if hit and hit.total is not None:
            return DVHit(t, hit.code, hit.description, hit.sector, hit.direct, hit.indirect, hit.total, hit.route, hit.mk)
    raise CbamError(f"No default value found for CN {cn} ({country or 'unknown origin'})")


ALLOY_GRADES = ("(F)", "(G)", "(H)", "(J)")


def _parts(indicator: str) -> tuple[str, str]:
    """An indicator is a route letter, a year band, or both, for example (F)(1)."""
    letter = re.match(r"\(([A-L])\)", indicator)
    band = re.search(r"\((1|2)\)$", indicator)
    return (letter.group(0) if letter else ""), (band.group(0) if band else "")


def _pick(options: list[BMOption], route: str | None, year: int) -> BMOption:
    if not options:
        raise CbamError("No benchmark value in this column")
    band = "(1)" if year <= 2027 else "(2)"
    live = [o for o in options if _parts(o.indicator)[1] in ("", band)]      # the other year band does not apply
    if route:
        hit = [o for o in live if _parts(o.indicator)[0] == route or o.indicator == route]
        if hit:
            return hit[0]
    if len(live) == 1:
        return live[0]
    if live and all(_parts(o.indicator)[0] in ALLOY_GRADES for o in live):      # section 5.1: several alloy grades -> the highest value
        return max(live, key=lambda o: o.value)
    raise CbamError(f"Benchmark needs a production route; options: {[o.indicator for o in options]}, given {route!r}")


ROUTE_LABELS = {
    "(C)": "Carbon steel: blast furnace + basic oxygen furnace", "(D)": "Carbon steel: direct reduced iron + electric arc furnace",
    "(E)": "Carbon steel: electric arc furnace, scrap-based", "(F)": "Low alloy steel: blast furnace + basic oxygen furnace",
    "(G)": "Low alloy steel: direct reduced iron + electric arc furnace", "(H)": "Low alloy steel: electric arc furnace, scrap-based",
    "(J)": "High alloy steel: electric arc furnace", "(K)": "Primary aluminium (electrolysis)", "(L)": "Secondary aluminium (remelted scrap)",
}


def _bm_row(ref: ReferenceData, cn):
    code = digits(cn).ljust(8, "0")[:8]
    row = ref.bm.get(code)
    if row is None:  # fall back to the first 8-digit code under this heading
        cands = [r for c, r in ref.bm.items() if c.startswith(digits(cn))]
        if not cands:
            raise CbamError(f"No CBAM benchmark for CN {code}")
        row = cands[0]
    return row


def route_options(ref: ReferenceData, cn) -> list[str]:
    """Route letters the benchmark of this CN code can depend on. Empty when it has one benchmark."""
    try:
        row = _bm_row(ref, cn)
    except CbamError:
        return []
    letters = sorted({_parts(o.indicator)[0] for o in row.col_a + row.col_b} - {""})
    return letters if len(letters) > 1 else []


def lookup_benchmark(ref: ReferenceData, cn, column: str, route: str | None, year: int) -> tuple[float, str]:
    """column 'A' = process-only BM* (actual data); 'B' = whole-chain default BM."""
    row = _bm_row(ref, cn)
    opt = _pick(row.col_a if column == "A" else row.col_b, route, year)
    return opt.value, opt.indicator
