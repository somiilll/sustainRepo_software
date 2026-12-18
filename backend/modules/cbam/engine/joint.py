"""Joint production process (Guidance 3, section 4.3.1): the whole route as one process. Allowed only when no precursor is sold separately."""


def joint_blockers(inst: dict) -> list[str]:
    """Names of the intermediate products that are partly used outside the route, so the joint process is not allowed."""
    products = {p["id"]: p.get("name") for p in inst.get("products", [])}
    return sorted({products.get(o.get("product_id")) or "an intermediate product" for p in inst.get("processes", []) for o in p.get("outputs") or []
                   if o.get("type") == "intermediate_product" and o.get("use_scope") == "partial"})


def joint_status(inst: dict) -> dict:
    """Whether the run uses the joint production process, and what stops it."""
    blockers = joint_blockers(inst)
    return {"active": bool(inst.get("joint_process")) and not blockers, "requested": bool(inst.get("joint_process")), "blockers": blockers}
