import { productLinks } from "./flowGraph";
import { stagesOf } from "./flowStages";

export const D = { w: 200, h: 96, gapX: 110, gapY: 170, cols: 3, left: 200, top: 210, lane: 28 };
export const COLORS = {
  raw_material: "#4c9fb5", intermediate_product: "#8cc63f", precursor_product: "#e69b3a", electricity: "#2563eb", heat: "#e8603c", fuel: "#78350f",
  final_product: "#16a34a", by_product: "#6b7280", co_product: "#6b7280",
};
export const LEGEND = [["raw_material", "Raw material"], ["intermediate_product", "Intermediate product"], ["precursor_product", "Precursor product"],
  ["electricity", "Electricity"], ["heat", "Heat"], ["fuel", "Fuel"]];
const BUS = ["electricity", "heat", "fuel"];
const SUPPLIED = ["raw_material", "intermediate_product", "precursor_product"];
const PRODUCT_OUT = ["final_product", "by_product", "co_product", "intermediate_product", "precursor_product"];

/** Process-to-process arrows, one per pair, found from the products they make and use. */
export function connections(doc) {
  const byPair = new Map();
  productLinks(doc.processes, doc.products).forEach((l) => {
    const key = `${l.from}|${l.to}`, c = byPair.get(key) ?? { from: l.from, to: l.to, kind: l.kind, label: "", products: [] };
    c.products.push(l.product_id);
    c.label = [c.label, l.label].filter(Boolean).join(", ");
    byPair.set(key, c);
  });
  return [...byPair.values()];
}

const typesOf = (p) => new Set((p.inputs ?? []).map((i) => i.type));

function nodeDetails(proc, conns, products, rowIndex, x, y) {
  const name = (id) => products.find((p) => p.id === id)?.name ?? "Product";
  const incoming = new Set(conns.filter((c) => c.to === proc.id).flatMap((c) => c.products));
  const outgoing = new Set(conns.filter((c) => c.from === proc.id).flatMap((c) => c.products));
  return {
    proc, x, y, row: rowIndex,
    markers: BUS.filter((t) => typesOf(proc).has(t)),
    externals: (proc.inputs ?? []).filter((i) => SUPPLIED.includes(i.type) && !incoming.has(i.product_id)).map((i) => ({ kind: i.type, label: name(i.product_id) })),
    outputs: (proc.outputs ?? []).filter((o) => PRODUCT_OUT.includes(o.type) && !outgoing.has(o.product_id)).map((o) => ({ kind: o.type, label: name(o.product_id) })),
  };
}

/** Where an arrow enters the top of node b: right part of the top edge, one slot per arrow. */
export const topSlot = (b, k) => b.x + D.w - 34 - k * 26;

/** Orthogonal route from node a to node b. Down to a lower row enters from the top, the rest enter from the left. */
function route(a, b, slot, order) {
  const ay = a.y + D.h / 2, by = b.y + D.h / 2, ax = a.x + D.w;
  if (a.row === b.row && b.x === a.x + D.w + D.gapX) return [[ax, ay], [b.x, by]];
  if (b.row > a.row) {
    const gy = a.y + D.h + 90 + (order % 3) * 10, tx = topSlot(b, slot);
    return [[ax, ay], [ax + D.lane, ay], [ax + D.lane, gy], [tx, gy], [tx, b.y]];
  }
  const gy = b.row < a.row ? a.y - D.gapY / 2 : a.y + D.h + 36;
  return [[ax, ay], [ax + D.lane, ay], [ax + D.lane, gy], [b.x - D.lane, gy], [b.x - D.lane, by], [b.x, by]];
}

const PAD = { x: 28, top: 62, bottom: 70 };

/** One row per stage. The processes of a stage sit side by side in it. */
function placeStages(doc, conns) {
  const byId = Object.fromEntries(doc.processes.map((p) => [p.id, p]));
  const stages = stagesOf(doc.flow).map((s) => ({ ...s, procs: s.process_ids.map((id) => byId[id]).filter(Boolean) })).filter((s) => s.procs.length);
  const nodes = stages.flatMap((s, r) => s.procs.map((p, i) => ({
    ...nodeDetails(p, conns, doc.products, r, D.left + i * (D.w + D.gapX), D.top + r * (D.h + D.gapY)), stageId: s.id,
  })));
  return { nodes, stages };
}

/** Dashed box around each stage. */
function stageBoxes(nodes, stages) {
  return stages.map((s) => {
    const mine = nodes.filter((n) => n.stageId === s.id);
    const x = Math.min(...mine.map((n) => n.x)) - PAD.x, y = mine[0].y - PAD.top;
    return { id: s.id, name: s.name, x, y, w: Math.max(...mine.map((n) => n.x)) + D.w + PAD.x - x, h: mine[0].y + D.h + PAD.bottom - y };
  });
}

export function layoutDiagram(doc) {
  const conns = connections(doc);
  const { nodes, stages } = placeStages(doc, conns);
  const at = Object.fromEntries(nodes.map((n) => [n.proc.id, n]));
  const into = {}, below = {};
  const edges = conns.filter((c) => at[c.from] && at[c.to]).map((c) => {
    const slot = into[c.to] = (into[c.to] ?? -1) + 1, order = below[at[c.from].row] = (below[at[c.from].row] ?? -1) + 1;
    return { ...c, points: route(at[c.from], at[c.to], slot, order) };
  });
  const width = D.left + Math.max(...stages.map((s) => s.procs.length), 1) * (D.w + D.gapX) + 60;
  const height = D.top + Math.max(stages.length, 1) * (D.h + D.gapY);
  const busY = Object.fromEntries(BUS.map((t, i) => [t, D.top - 110 + i * 24]));
  return { nodes, edges, width, height, busY, usedBus: BUS.filter((t) => nodes.some((n) => n.markers.includes(t))), boxes: stageBoxes(nodes, stages) };
}
