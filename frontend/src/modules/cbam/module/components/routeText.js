/** One line under a process name: what it makes. */
export function outputSummary(proc, products) {
  const names = (proc.outputs ?? []).map((o) => products.find((p) => p.id === o.product_id)?.name).filter(Boolean);
  return names.length ? names.join(", ") : `${(proc.inputs ?? []).length} inputs · ${(proc.outputs ?? []).length} outputs`;
}
