"""Reference values to set a supplier's verified SEE and SEFA against: the CBAM default and the benchmark-based ceiling for SEFA."""
from ..reference.loader import ReferenceData, digits
from . import calc
from .factors import Factors
from .guards import CbamError
from .lookups import lookup_benchmark, lookup_dv, marked, sector_of

OUTLIER_PCT = 0.5   # a supplier SEE this far (50 %) from the default value is flagged


def sefa_ceiling(ref: ReferenceData, f: Factors, cn, route: str | None, year: int, column: str = "B") -> float | None:
    """The highest SEFA of a good: CBAM factor x CSCF x benchmark. Column A (process only) when the supplier bought no precursors, Column B (whole chain) otherwise. None when the CN code has no benchmark."""
    try:
        bm, _ = lookup_benchmark(ref, digits(cn), column, route or None, year)
    except CbamError:
        return None
    return calc.sefa_default(bm, f.factor(year), f.cscf_for(year)).value


def reference_check(ref: ReferenceData, f: Factors, cn, country: str | None, route: str | None, year: int, see: float, sefa: float, column: str = "B") -> dict:
    """Default value, SEFA ceiling and the difference to the supplier's numbers. `flags` lists what a reviewer should look at."""
    cn = digits(cn)
    out: dict = {"default_see": None, "default_source": None, "max_sefa": sefa_ceiling(ref, f, cn, route, year, column), "max_sefa_column": column, "see_vs_default_pct": None, "flags": []}
    try:
        hit = lookup_dv(ref, country or None, cn, precursor=True)
        sector = hit.sector or sector_of(ref, cn) or ""
        out["default_see"] = marked(hit, year, sector, f.markup_for(year, sector))[2]
        out["default_source"] = f"{hit.country_table} / {hit.code}"
    except CbamError:
        pass
    if out["default_see"]:
        out["see_vs_default_pct"] = (see - out["default_see"]) / out["default_see"]
        if abs(out["see_vs_default_pct"]) > OUTLIER_PCT:
            out["flags"].append(f"SEE is {out['see_vs_default_pct']:+.0%} against the default value")
    if out["max_sefa"] is not None and sefa > out["max_sefa"] * 1.0001 + 1e-9:
        out["flags"].append(f"SEFA {sefa:g} is above the benchmark-based maximum {out['max_sefa']:.3f}")
    return out
