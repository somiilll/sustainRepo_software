"""Phase-in projection: the same goods re-priced for each year as free allocation phases out."""
from ..reference.loader import ReferenceData
from .calc import sefa_default
from .factors import Factors
from .guards import CbamError
from .lookups import lookup_benchmark

YEARS = range(2026, 2035)


def _default_sefa(c: dict, f: Factors, year: int, ref: ReferenceData | None) -> float:
    """Default values pair with the whole-chain benchmark (Column B) of the production year: band (1) up to 2027, band (2) from 2028 (Reg. 2025/2620)."""
    if ref is not None and c.get("cn") and c.get("bm_column") == "B":
        try:
            bm, _ = lookup_benchmark(ref, c["cn"], "B", c.get("route") or None, year)
            return sefa_default(bm, f.factor(year), f.cscf_for(year)).value
        except CbamError:
            pass
    return c["sefa"] / c["cbam_factor"] * f.factor(year) if c["cbam_factor"] else 0.0


def _actual_sefa(c: dict, f: Factors, year: int, ref: ReferenceData | None) -> float:
    """The entered SEFA moves with the CBAM factor and with the benchmark band of the production year (same product and route)."""
    if not c["cbam_factor"]:
        return 0.0
    sefa = c["sefa"] / c["cbam_factor"] * f.factor(year)
    base = c.get("reporting_year")
    if ref is not None and c.get("cn") and base and sefa:
        try:
            bm_now, _ = lookup_benchmark(ref, c["cn"], "A", c.get("route") or None, year)
            bm_base, _ = lookup_benchmark(ref, c["cn"], "A", c.get("route") or None, int(base))
            if bm_base:
                sefa *= bm_now / bm_base
        except CbamError:
            pass
    return sefa


def line_certificates_in(c: dict, mass: float, basis: str, f: Factors, year: int, ref: ReferenceData | None = None) -> float:
    """Certificates a computed line would need if imported in `year` (SEE mark-up, CBAM factor and benchmark band of that year)."""
    see = c["see"] / (1 + c["markup"]) * (1 + f.markup_for(year, c["sector"])) if basis == "default" else c["see"]
    sefa = _default_sefa(c, f, year, ref) if basis == "default" else _actual_sefa(c, f, year, ref)
    cp = c.get("secpp") or 0.0
    rp = f.reference_price(2026) or 0.0
    return max(0.0, see - sefa - (cp / rp if rp else 0.0)) * mass


def project(lines: list[dict], f: Factors, price_eur: float | None = None, price_growth: float = 0.0,
            volume_growth: float = 0.0, ref: ReferenceData | None = None) -> list[dict]:
    """lines: [{"calc": {...}, "net_mass": t, "basis": ...}] without errors. Prices default to the 2026 average."""
    base_price = price_eur if price_eur is not None else (f.reference_price(2026) or 0.0)
    out = []
    for y in YEARS:
        k = y - 2026
        scale = (1 + volume_growth) ** k
        certs = sum(line_certificates_in(l["calc"], float(l["net_mass"]) * scale, l.get("basis", "default"), f, y, ref) for l in lines)
        counted = sum(float(l["net_mass"]) * scale for l in lines if l["calc"].get("sector") not in ("Electricity", "Hydrogen"))
        exempt = bool(lines) and counted <= f.deminimis_t and not any(l["calc"].get("sector") in ("Electricity", "Hydrogen") for l in lines)
        certs = 0.0 if exempt else certs
        price = base_price * (1 + price_growth) ** k
        out.append({"year": y, "cbam_factor": f.factor(y), "certificates": certs, "price": price, "cost": certs * price,
                    "mass": sum(float(l["net_mass"]) for l in lines) * scale, "deminimis_exempt": exempt})
    return out
