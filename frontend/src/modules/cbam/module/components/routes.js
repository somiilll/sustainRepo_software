import { legacyToGraph, sharedProducts } from "./routeGraph";

/** An installation can have several production routes. Routes saved as stage lists are converted to graphs. */
export function routesOf(doc) {
  const saved = doc.routes ?? (doc.flow?.stages?.length ? [{ id: "route-legacy", name: "Production route 1", final_product_ids: [], stages: doc.flow.stages }] : []);
  return saved.map((r) => ({ ...(r.nodes ? { ...r, links: r.links ?? [] } : legacyToGraph(r, doc.processes)), final_product_ids: r.final_product_ids ?? (r.final_product_id ? [r.final_product_id] : []) }));
}
export const newRoute = (uid, n) => ({ id: uid(), name: `Production route ${n}`, final_product_ids: [], nodes: [], links: [] });

/** Inputs whose supplier shares add up to more than 100 %. */
function shareProblems(doc) {
  return doc.processes.flatMap((p) => (p.inputs ?? []).flatMap((io) => {
    const sum = (io.suppliers ?? []).reduce((a, s) => a + (Number(s.share_pct) || 0), 0);
    return sum > 100 ? [`${p.name}: the supplier shares of one input add up to ${sum}%. They cannot be more than 100%.`] : [];
  }));
}

/** Links that no longer join an output to an input, for example after a process was edited. */
export function routeProblems(doc) {
  const procOf = (route) => (nodeId) => doc.processes.find((p) => p.id === route.nodes.find((n) => n.id === nodeId)?.process_id);
  return [...shareProblems(doc), ...routesOf(doc).flatMap((r) => (r.links ?? []).flatMap((l) => {
    const a = procOf(r)(l.from), b = procOf(r)(l.to);
    return a && b && !sharedProducts(a, b).length ? [`${r.name}: ${a.name} → ${b.name}. ${a.name} makes nothing that ${b.name} uses. Remove the link or fix the products.`] : [];
  }))];
}
