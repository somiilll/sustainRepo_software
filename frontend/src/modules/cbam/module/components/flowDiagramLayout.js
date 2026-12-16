import { productLinks } from "./flowGraph";

export const D = { w: 200, h: 96, gapX: 110, gapY: 170, cols: 3, left: 200, top: 210, lane: 28 };
export const COLORS = {
  raw_material: "#4c9fb5", intermediate_product: "#a8b820", precursor_product: "#e69b3a", electricity: "#2b3a67", heat: "#e8603c", fuel: "#1f2937",
  final_product: "#16a34a", by_product: "#6b7280", co_product: "#6b7280", flow: "#15803d",
};
export const LEGEND = [["raw_material", "Raw material"], ["intermediate_product", "Intermediate product"], ["precursor_product", "Precursor product"],
  ["electricity", "Electricity"], ["heat", "Heat"], ["fuel", "Fuel"]];
const BUS = ["electricity", "heat", "fuel"];
const SUPPLIED = ["raw_material", "intermediate_product", "precursor_product"];
const PRODUCT_OUT = ["final_product", "by_product", "co_product", "intermediate_product", "precursor_product"];
const productIds = (rows, types) => (rows ?? []).filter((r) => types.includes(r.type) && r.product_id).map((r) => r.product_id);

/** Process-to-process connections: arrows you drew plus products made in one process and used in another. */
export function connections(doc) {
  const byPair = new Map();
  const goods = (p) => (p.outputs ?? []).find((o) => ["intermediate_product", "precursor_product", "final_product"].includes(o.type) && o.product_id);
  const name = (id) => doc.products.find((p) => p.id === id)?.name ?? "";
  productLinks(doc.processes, doc.products).forEach((l) => byPair.set(`${l.from}|${l.to}`, { from: l.from, to: l.to, label: l.label ?? "", products: [] }));
  (doc.flow?.edges ?? []).forEach((e) => {
    const a = doc.processes.find((p) => p.id === e.from), b = doc.processes.find((p) => p.id === e.to);
    if (!a || !b) return;
    const wanted = productIds(b.inputs, SUPPLIED), shared = productIds(a.outputs, PRODUCT_OUT).filter((id) => wanted.includes(id));
    const ids = shared.length ? shared : [goods(a)?.product_id].filter(Boolean);
    byPair.set(`${e.from}|${e.to}`, { from: e.from, to: e.to, label: ids.map(name).join(", "), products: ids });
  });
  byPair.forEach((c) => { if (!c.products.length) c.products = productIds(doc.processes.find((p) => p.id === c.from).outputs, PRODUCT_OUT); });
  return [...byPair.values()];
}

/** Upstream processes first. Ties keep the order the processes were added to the route; processes outside the route come last. */
export function orderProcesses(doc, conns) {
  const placed = doc.flow?.placed ?? [];
  const rank = (p) => (placed.includes(p.id) ? placed.indexOf(p.id) : placed.length + doc.processes.indexOf(p));
  const base = [...doc.processes].sort((a, b) => rank(a) - rank(b));
  const out = [], seen = new Set();
  const visit = (p, path) => {
    if (seen.has(p.id) || path.has(p.id)) return;
    conns.filter((c) => c.to === p.id).forEach((c) => visit(base.find((x) => x.id === c.from), new Set([...path, p.id])));
    seen.add(p.id);
    out.push(p);
  };
  base.forEach((p) => visit(p, new Set()));
  return out;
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

/** Orthogonal route from the right side of node a to the left side of node b. */
function route(a, b) {
  const ay = a.y + D.h / 2, by = b.y + D.h / 2, ax = a.x + D.w;
  if (a.row === b.row && b.x === a.x + D.w + D.gapX) return [[ax, ay], [b.x, by]];
  const gy = b.row < a.row ? a.y - D.gapY / 2 : a.row === b.row ? a.y + D.h + 36 : a.y + D.h + D.gapY / 2;
  return [[ax, ay], [ax + D.lane, ay], [ax + D.lane, gy], [b.x - D.lane, gy], [b.x - D.lane, by], [b.x, by]];
}

const PAD = { x: 28, top: 62, bottom: 70 };

/** Steps of one production process stay together; each process starts on a new row. */
function placeSteps(procs, conns, products) {
  const groups = [];
  procs.forEach((p) => {
    const g = groups.find((x) => x.id === p.processId) ?? groups[groups.push({ id: p.processId, name: p.processName, steps: [] }) - 1];
    g.steps.push(p);
  });
  const nodes = [];
  let row = 0;
  groups.forEach((g) => {
    g.steps.forEach((p, i) => {
      const r = row + Math.floor(i / D.cols);
      nodes.push({ ...nodeDetails(p, conns, products, r, D.left + (i % D.cols) * (D.w + D.gapX), D.top + r * (D.h + D.gapY)), processId: g.id });
    });
    row += Math.ceil(g.steps.length / D.cols);
  });
  return { nodes, rows: Math.max(1, row), groups };
}

/** Dashed box around the steps of each production process. */
function processBoxes(nodes, groups) {
  return groups.map((g) => {
    const mine = nodes.filter((n) => n.processId === g.id);
    const x = Math.min(...mine.map((n) => n.x)) - PAD.x, y = Math.min(...mine.map((n) => n.y)) - PAD.top;
    return { id: g.id, name: g.name, x, y, w: Math.max(...mine.map((n) => n.x)) + D.w + PAD.x - x, h: Math.max(...mine.map((n) => n.y)) + D.h + PAD.bottom - y };
  });
}

export function layoutDiagram(doc) {
  const conns = connections(doc), procs = orderProcesses(doc, conns);
  const { nodes, rows, groups } = placeSteps(procs, conns, doc.products);
  const at = Object.fromEntries(nodes.map((n) => [n.proc.id, n]));
  const edges = conns.filter((c) => at[c.from] && at[c.to]).map((c) => ({ ...c, points: route(at[c.from], at[c.to]) }));
  const width = D.left + Math.min(Math.max(...groups.map((g) => g.steps.length), 1), D.cols) * (D.w + D.gapX) + 60;
  const height = D.top + rows * (D.h + D.gapY);
  const busY = Object.fromEntries(BUS.map((t, i) => [t, D.top - 110 + i * 24]));
  return { nodes, edges, width, height, busY, usedBus: BUS.filter((t) => nodes.some((n) => n.markers.includes(t))), boxes: processBoxes(nodes, groups) };
}
