const PRODUCT_INPUTS = ["raw_material", "intermediate_product", "precursor_product"];

/** What an allocated input shares: one electricity source, one fuel, heat, or one product. Each can be allocated 100% in all. */
function allocationKeys(io, products) {
  if (io.type === "electricity") return [{ key: `electricity:${io.source ?? "grid"}`, label: io.source === "private" ? "Electricity (private supplier)" : "Electricity (grid)" }];
  if (io.type === "fuel") return (io.fuels ?? []).map((f) => ({ key: `fuel:${f}`, label: f }));
  if (io.type === "heat") return [{ key: "heat", label: "Heat" }];
  if (PRODUCT_INPUTS.includes(io.type) && io.product_id) return [{ key: `product:${io.product_id}`, label: products.find((p) => p.id === io.product_id)?.name || "Product" }];
  return [];
}

/** For each thing this input shares: the % allocated across all processes, and who holds it. */
export function allocationStatus(io, processes, products) {
  return allocationKeys(io, products).map(({ key, label }) => {
    const parts = processes.flatMap((p) => (p.inputs ?? [])
      .filter((x) => x.tracking === "allocation" && allocationKeys(x, products).some((k) => k.key === key))
      .map((x) => ({ process: p.name, pct: Number(x.allocation_pct) || 0 })));
    const total = Number(parts.reduce((n, x) => n + x.pct, 0).toFixed(6));
    return { label, total, parts, over: total > 100 };
  });
}
