import { createElement as h } from "react";
import { fmt } from "../api";
import { ChartCard } from "../../ui";

const W = 900, PAD = 24, NODE_W = 16, COL_GAP = 210, GAP = 22, H = 220;
const mid = (a, b, t) => a + (b - a) * t;

/** Processes in columns, linked where one process hands a product to the next, link width by the emissions it carries. */
function layout(nodes, links) {
  const depth = Object.fromEntries(nodes.map((n) => [n.id, 0]));
  for (let i = 0; i < nodes.length; i++) links.forEach((l) => { depth[l.to] = Math.max(depth[l.to], depth[l.from] + 1); });
  const cols = {};
  nodes.forEach((n) => (cols[depth[n.id]] ??= []).push(n));
  const size = (n) => Math.max(n.own + links.filter((l) => l.to === n.id).reduce((a, l) => a + l.value, 0), links.filter((l) => l.from === n.id).reduce((a, l) => a + l.value, 0), 1);
  const scale = Math.min(...Object.values(cols).map((c) => (H - GAP * (c.length - 1)) / c.reduce((a, n) => a + size(n), 0)));
  const pos = {};
  Object.entries(cols).forEach(([d, col]) => {
    let y = 0;
    col.forEach((n) => { const h = Math.max(size(n) * scale, 4); pos[n.id] = { x: PAD + d * COL_GAP, y, h }; y += h + GAP; });
  });
  return { pos, scale };
}

export function EmissionsFlow({ inst, rows }) {
  const names = Object.fromEntries(rows.map((r) => [r.id, r]));
  const maker = {};
  inst.processes.forEach((p) => (p.outputs ?? []).forEach((o) => { if (o.product_id) maker[o.product_id] = p.id; }));
  const links = inst.processes.flatMap((p) => (p.inputs ?? []).filter((i) => i.type === "intermediate_product" && maker[i.product_id] && maker[i.product_id] !== p.id && names[p.id] && names[maker[i.product_id]]).map((i) => {
    const pre = inst.results?.processes?.find((r) => r.process_id === p.id)?.precursors?.find((x) => x.id === i.id);
    return { from: maker[i.product_id], to: p.id, value: pre ? pre.mass_t * (pre.see_direct_used + pre.see_indirect_used) : 0 };
  })).filter((l) => l.value > 0);
  if (!links.length) return null;
  const nodes = rows.map((r) => ({ id: r.id, name: r.name, own: r.total }));
  const { pos, scale } = layout(nodes, links);
  const out = {}, inn = {};
  const drawn = links.map((l) => {
    const a = pos[l.from], b = pos[l.to], w = Math.max(l.value * scale, 1.5);
    const y1 = a.y + (out[l.from] ??= 0) + w / 2, y2 = b.y + (inn[l.to] ??= 0) + w / 2;
    out[l.from] += w; inn[l.to] += w;
    const x1 = a.x + NODE_W, x2 = b.x;
    return { ...l, w, d: `M${x1},${y1} C${mid(x1, x2, 0.5)},${y1} ${mid(x1, x2, 0.5)},${y2} ${x2},${y2}` };
  });
  const height = Math.max(...Object.values(pos).map((p) => p.y + p.h)) + 20;
  const text = (x, y, size, weight, fill, label) => h("text", { x, y, fontSize: size, fontWeight: weight, fill }, label);
  const children = [
    ...drawn.map((l, i) => h("path", { key: `l${i}`, d: l.d, fill: "none", stroke: "#10b981", strokeOpacity: 0.28, strokeWidth: l.w }, h("title", null, `${names[l.from].name} → ${names[l.to].name}: ${fmt.n(l.value, 0)} tCO₂e`))),
    ...nodes.map((n) => {
      const { x, y, h: nh } = pos[n.id];
      return h("g", { key: n.id, "data-testid": `flow-node-${n.id}` }, h("rect", { x, y, width: NODE_W, height: nh, rx: 4, fill: "#1f5c3a" }),
        text(x + NODE_W + 8, y + 14, 12, 600, "#0f172a", n.name.length > 26 ? `${n.name.slice(0, 25)}…` : n.name),
        text(x + NODE_W + 8, y + 29, 11, 400, "#64748b", `${fmt.n(n.own, 0)} tCO₂e own`));
    }),
  ];
  return (
    <ChartCard title="Emissions flow" accent="green">
      {h("svg", { viewBox: `0 0 ${W} ${height}`, className: "w-full", role: "img", "aria-label": "Emissions carried between processes", "data-testid": "emissions-flow" }, ...children)}
      <p className="mt-2 text-xs text-slate-500">Bars are the processes. A band is the emissions one process hands to the next in the product it makes.</p>
    </ChartCard>
  );
}
