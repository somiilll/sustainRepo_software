const GOODS = ["intermediate_product", "precursor_product", "final_product"];

/** A good leaves the route when it is final, partly used outside, or no process of the route takes it as an input. */
const leavesRoute = (o, doc) => o.type === "final_product" || o.use_scope === "partial"
  || !doc.processes.some((q) => (q.inputs ?? []).some((i) => i.product_id === o.product_id));

const weighted = (rows, key) => {
  const mass = rows.reduce((a, r) => a + r.quantity, 0);
  return mass ? rows.reduce((a, r) => a + r.quantity * (r[key] ?? 0), 0) / mass : 0;
};

/** One row for each production process: its own emissions as counted in SEE, and its SEE and SEFA per tonne. */
export function processRows(results) {
  const rows = (results?.processes ?? []).filter((p) => !p.utility && !p.error).map((p) => {
    const direct = p.attr_direct ?? 0;
    const indirect = p.indirect_in_scope ? p.attr_indirect_monitored ?? 0 : 0;
    return { id: p.process_id, name: p.name, direct, indirect, total: direct + indirect, notCounted: !p.indirect_in_scope && (p.attr_indirect_monitored ?? 0) > 0,
      seeDirect: p.see_direct ?? 0, seeIndirect: p.see_indirect ?? 0, see: p.see ?? 0, sefa: p.sefa ?? 0, incomplete: !!p.sefa_incomplete, bubbled: !!p.bubbled_into };
  });
  const sum = rows.reduce((a, r) => a + r.total, 0);
  return rows.map((r) => ({ ...r, share: sum ? r.total / sum : 0 })).sort((a, b) => b.total - a.total);
}

/** Every good that leaves the route, with its SEE, SEFA and the embedded emissions it carries. */
export function goodsRows(inst) {
  const rows = (inst.results?.processes ?? []).filter((p) => !p.utility && !p.error).flatMap((p) => {
    const outputs = inst.processes.find((q) => q.id === p.process_id)?.outputs ?? [];
    return (p.goods ?? []).filter((g) => g.quantity > 0 && outputs.some((o) => o.product_id === g.product_id && GOODS.includes(o.type) && leavesRoute(o, inst)))
      .map((g) => ({ id: `${p.process_id}-${g.product_id}`, name: g.name, cn: g.cn_code, process: p.name, quantity: g.quantity,
        seeDirect: p.see_direct ?? 0, seeIndirect: p.see_indirect ?? 0, see: p.see ?? 0, sefa: g.sefa ?? 0, net: g.net_per_t ?? 0, embedded: g.quantity * (p.see ?? 0) }));
  });
  return rows;
}

/** Totals for the installation: own emissions counted once, and the averages of the goods that leave, weighted by tonnes. */
export function totals(processes, goods) {
  return {
    direct: processes.reduce((a, r) => a + r.direct, 0), indirect: processes.reduce((a, r) => a + r.indirect, 0),
    seeDirect: weighted(goods, "seeDirect"), seeIndirect: weighted(goods, "seeIndirect"), sefa: weighted(goods, "sefa"), tonnes: goods.reduce((a, r) => a + r.quantity, 0),
  };
}

/** A large number of tonnes kept short enough for a KPI card, for example 7.25M. */
export const compactT = (n) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : Math.round(n).toLocaleString("en-GB"));
