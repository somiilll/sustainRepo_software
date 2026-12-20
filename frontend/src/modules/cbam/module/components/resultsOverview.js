const GOODS = ["intermediate_product", "precursor_product", "final_product"];

/** Tonnes of a made good that leave the route. Final goods and goods no process uses leave in full. A partly used good leaves as the quantity used outside. */
const leavingQty = (o, doc, made) => {
  if (o.use_scope === "partial" && o.type !== "final_product") return Math.min(Math.max(Number(o.outside_quantity) || 0, 0), made);
  const used = doc.processes.some((q) => (q.inputs ?? []).some((i) => i.product_id === o.product_id));
  return o.type === "final_product" || !used ? made : 0;
};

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
  return (inst.results?.processes ?? []).filter((p) => !p.utility && !p.error).flatMap((p) => {
    const outputs = inst.processes.find((q) => q.id === p.process_id)?.outputs ?? [];
    return (p.goods ?? []).flatMap((g) => {
      const out = outputs.find((o) => o.product_id === g.product_id && GOODS.includes(o.type));
      const quantity = out && g.quantity > 0 ? leavingQty(out, inst, g.quantity) : 0;
      return quantity > 0 ? [{ id: `${p.process_id}-${g.product_id}`, type: out.type, name: g.name, cn: g.cn_code, process: p.name, quantity, made: g.quantity,
        seeDirect: p.see_direct ?? 0, seeIndirect: p.see_indirect ?? 0, see: p.see ?? 0, sefa: g.sefa ?? 0, net: g.net_per_t ?? 0, embedded: quantity * (p.see ?? 0) }] : [];
    });
  });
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
