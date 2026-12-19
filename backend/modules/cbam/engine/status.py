"""Progress status of an installation and of a emissions report, shown in the lists and headers."""


def final_product_ids(route: dict) -> list[str]:
    """The final products of a route. Routes saved before there could be several hold one in final_product_id."""
    return route.get("final_product_ids") or ([route["final_product_id"]] if route.get("final_product_id") else [])

NOT_STARTED, IN_PROGRESS, COMPLETED = "Not Started", "In Progress", "Completed"
VERIFICATION_STAGES = ("Verifier invited", "Ready for verification", "Verified", "Negative opinion", "Rejected")
NEEDS_CN = ("intermediate", "precursor", "final")


def _blank(v) -> bool:
    return v in (None, "")


def installation_status(inst: dict) -> str:
    products, processes, routes = inst.get("products") or [], inst.get("processes") or [], inst.get("routes") or []
    if not products and not processes and not routes:
        return NOT_STARTED
    products_ok = bool(products) and all(p.get("name") and (p.get("type") not in NEEDS_CN or p.get("cn_code")) for p in products)
    processes_ok = bool(processes) and all(p.get("name") and p.get("outputs") for p in processes)
    routes_ok = bool(routes) and all(r.get("nodes") and final_product_ids(r) for r in routes)
    return COMPLETED if products_ok and processes_ok and routes_ok else IN_PROGRESS


def _has_quantity(proc: dict) -> bool:
    for row in (proc.get("inputs") or []) + (proc.get("outputs") or []):
        if row.get("bubble"):
            continue
        if not _blank(row.get("quantity")) or any(not _blank(d.get("quantity")) for d in (row.get("data") or {}).values() if isinstance(d, dict)):
            return True
    return False


def run_status(run: dict) -> str:
    if run.get("verification_status") in VERIFICATION_STAGES:
        return run["verification_status"]
    started = any(_has_quantity(p) for p in run.get("processes") or []) or any(not _blank(v) for v in (run.get("shared_quantities") or {}).values())
    return IN_PROGRESS if started else NOT_STARTED
