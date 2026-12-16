import { productLinks } from "./flowGraph";
import { stagesOf } from "./flowStages";
import { createRouter } from "./flowRouter";
import { processTip, supplyTip, utilityTip } from "./flowTips";

export const D = { w: 200, h: 100, gapX: 120, pitch: 270, left: 120, top: 130, bandGap: 90, cols: 4 };
export const COLORS = {
  raw_material: "#4c9fb5", intermediate_product: "#8cc63f", precursor_product: "#e69b3a", electricity: "#2563eb", heat: "#e8603c", fuel: "#78350f",
  final_product: "#16a34a", by_product: "#6b7280", co_product: "#6b7280",
};
export const LEGEND = [["raw_material", "Raw material"], ["intermediate_product", "Intermediate product"], ["precursor_product", "Precursor product"], ["final_product", "Finished product"],
  ["electricity", "Electricity"], ["heat", "Heat"], ["fuel", "Fuel"]];
const PAD = { x: 30, top: 60, bottom: 80 };
const WALL = { side: 8, above: 56, below: 120 };
const MIN_WIDTH = D.left * 2 + 600;
const BUS = ["electricity", "heat", "fuel"];
const SUPPLIED = ["raw_material", "intermediate_product", "precursor_product"];
const PRODUCT_OUT = ["final_product", "by_product", "co_product", "intermediate_product", "precursor_product"];
const snap = (y) => Math.floor(y / 10) * 10 + 5;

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

/** Every placement of a process is its own box, so a repeated process is drawn once per placement. */
function placements(doc) {
  const byId = Object.fromEntries(doc.processes.map((p) => [p.id, p]));
  const seen = {}, total = {};
  stagesOf(doc.flow).forEach((s) => s.process_ids.forEach((id) => { total[id] = (total[id] ?? 0) + 1; }));
  return stagesOf(doc.flow).map((s) => ({
    ...s,
    items: s.process_ids.filter((id) => byId[id]).map((id) => {
      seen[id] = (seen[id] ?? 0) + 1;
      return { proc: byId[id], key: seen[id] === 1 ? id : `${id}#${seen[id]}`, run: seen[id], runs: total[id] };
    }),
  })).filter((s) => s.items.length);
}

/** Process arrows become box arrows: each box takes the closest earlier box of the process that feeds it. */
function boxLinks(stages, links) {
  const all = stages.flatMap((s, r) => s.items.map((it, i) => ({ ...it, r, i })));
  const before = (a, b) => a.r < b.r || (a.r === b.r && a.i < b.i);
  return links.flatMap((c) => all.filter((t) => t.proc.id === c.to).flatMap((t) => {
    const from = all.filter((f) => f.proc.id === c.from);
    const src = from.filter((f) => before(f, t)).pop() ?? from[0];
    return src ? [{ ...c, from: src.key, to: t.key }] : [];
  }));
}

function nodeDetails(it, conns, products, x, y, dir) {
  const { proc, key } = it;
  const name = (id) => products.find((p) => p.id === id)?.name ?? "Product";
  const incoming = new Set(conns.filter((c) => c.to === key).flatMap((c) => c.products));
  const outgoing = new Set(conns.filter((c) => c.from === key).flatMap((c) => c.products));
  const types = new Set((proc.inputs ?? []).map((i) => i.type));
  return {
    proc, key, x, y, dir, run: it.run, runs: it.runs, tip: processTip(proc, products),
    markers: BUS.filter((t) => types.has(t)).map((type) => ({ type, tip: utilityTip(proc, type) })),
    externals: (proc.inputs ?? []).filter((i) => SUPPLIED.includes(i.type) && !incoming.has(i.product_id)).map((i) => ({ kind: i.type, label: name(i.product_id), tip: supplyTip(i, products, "comes in") })),
    outputs: (proc.outputs ?? []).filter((o) => PRODUCT_OUT.includes(o.type) && !outgoing.has(o.product_id)).map((o) => ({ kind: o.type, label: name(o.product_id), tip: supplyTip(o, products, "leaves the route") })),
  };
}

/** Stages run left to right and wrap into bands. Odd bands run right to left. A stage's processes stack top to bottom. */
function placeStages(stages, conns, products) {
  const colsUsed = Math.min(stages.length, D.cols);
  const nodes = [], boxes = [];
  let bandTop = D.top;
  for (let b = 0; b * D.cols < stages.length; b++) {
    const band = stages.slice(b * D.cols, (b + 1) * D.cols), dir = b % 2 === 0 ? 1 : -1;
    const tallest = Math.max(...band.map((s) => (s.items.length - 1) * D.pitch + D.h));
    band.forEach((s, c) => {
      const x = D.left + (dir === 1 ? c : colsUsed - 1 - c) * (D.w + D.gapX);
      s.items.forEach((it, j) => nodes.push({ ...nodeDetails(it, conns, products, x, bandTop + PAD.top + j * D.pitch, dir), stageId: s.id }));
      boxes.push({ id: s.id, name: s.name, x: x - PAD.x, y: bandTop, w: D.w + 2 * PAD.x, h: PAD.top + (s.items.length - 1) * D.pitch + D.h + PAD.bottom });
    });
    bandTop += PAD.top + tallest + PAD.bottom + D.bandGap;
  }
  return { nodes, boxes, colsUsed, height: bandTop - D.bandGap + 90 };
}

const outPort = (n) => ({ x: n.dir === 1 ? n.x + D.w : n.x, y: snap(n.y + 45), out: [n.dir, 0] });
const inPort = (n, k) => ({ x: n.dir === 1 ? n.x : n.x + D.w, y: snap(n.y + 25 + (k % 4) * 20), out: [-n.dir, 0] });

/** Put the arrow label on the middle of its longest straight run. */
function labelAt(points) {
  let best = null;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], len = Math.abs(bx - ax) + Math.abs(by - ay);
    if (!best || len > best.len) best = { len, ax, ay, bx, by };
  }
  return best.ay === best.by ? { x: (best.ax + best.bx) / 2, y: best.ay - 7, anchor: "middle" } : { x: best.ax, y: (best.ay + best.by) / 2 + 3, anchor: "middle" };
}

export function layoutDiagram(doc) {
  const stages = placements(doc);
  const conns = boxLinks(stages, connections(doc));
  const { nodes, boxes, colsUsed, height } = placeStages(stages, conns, doc.products);
  const width = Math.max(MIN_WIDTH, D.left * 2 + colsUsed * D.w + (colsUsed - 1) * D.gapX);
  const router = createRouter({
    width, height, borders: boxes,
    walls: nodes.map((n) => ({ x: n.x - WALL.side, y: n.y - WALL.above, w: D.w + 2 * WALL.side, h: D.h + WALL.above + WALL.below })),
  });
  const at = Object.fromEntries(nodes.map((n) => [n.key, n])), into = {};
  const edges = conns.filter((c) => at[c.from] && at[c.to]).map((c) => {
    const a = at[c.from], b = at[c.to], from = outPort(a), to = inPort(b, into[c.to] = (into[c.to] ?? -1) + 1);
    const points = router(from, to) ?? [[from.x, from.y], [to.x, from.y], [to.x, to.y]];
    return { ...c, points, labelPos: labelAt(points), tip: `${c.label || "Product"}\n${a.proc.name} → ${b.proc.name}` };
  });
  return { nodes, edges, boxes, width, height };
}
