import { useMemo, useRef, useState } from "react";
import { createRouter } from "./flowRouter";
import { COLORS } from "./flowDiagramLayout";
import { CanvasNode, NODE } from "./CanvasNode";
import { FLOW_LABELS, addNode, openInputs, removeLink, removeNode, sharedProducts, tryLink } from "./routeGraph";
import { G, Svg, SvgText } from "./svgParts";

const polyline = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");

/** The middle of the longest straight run of a routed line. */
function midPoint(pts) {
  let best = [pts[0], pts[1]];
  pts.forEach((p, i) => { if (i && Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > Math.hypot(best[1][0] - best[0][0], best[1][1] - best[0][1])) best = [pts[i - 1], p]; });
  return [(best[0][0] + best[1][0]) / 2, (best[0][1] + best[1][1]) / 2];
}

const curve = (a, b) => `M${a[0]},${a[1]} C${a[0] + 70},${a[1]} ${b[0] - 70},${b[1]} ${b[0]},${b[1]}`;

/** Where to draw: a link runs from the right dot of one card to the left dot of another. */
const port = (n, side) => [n.x + (side === "out" ? NODE.w : 0), n.y + NODE.h / 2];

function routeChips(route, processes, products) {
  const made = (pid) => route.nodes.some((n) => (processes.find((p) => p.id === n.process_id)?.outputs ?? []).some((o) => o.product_id === pid));
  const finals = route.final_product_ids.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  const linked = (n) => route.links.some((l) => l.from === n.id || l.to === n.id);
  const chips = finals.map((p) => ({ ok: made(p.id), label: made(p.id) ? `${p.name} is produced in this route` : `${p.name} is not produced in this route` }));
  if (route.nodes.length) chips.push({ ok: route.nodes.length < 2 || route.nodes.every(linked), label: route.nodes.every(linked) || route.nodes.length < 2 ? "All processes connected" : "Some processes are not connected" });
  return chips;
}

export function RouteCanvas({ route, processes, products, onChange, newId }) {
  const box = useRef(null);
  const [wire, setWire] = useState(null);
  const [armed, setArmed] = useState(null);
  const [msg, setMsg] = useState("");
  const procOf = (nodeId) => processes.find((p) => p.id === route.nodes.find((n) => n.id === nodeId)?.process_id);
  const nodes = route.nodes.filter((n) => procOf(n.id));
  const at = (e) => { const r = box.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const connect = (from, to) => {
    const r = tryLink(route, procOf, from, to, newId);
    setMsg(r.error ?? "");
    if (r.route) onChange(r.route);
  };
  const wireApi = {
    start: (from, e) => setWire({ from, sx: e.clientX, sy: e.clientY, x: at(e)[0], y: at(e)[1] }),
    move: (e) => wire && setWire({ ...wire, x: at(e)[0], y: at(e)[1] }),
    end: (from, e) => {
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-node-id]")?.dataset.nodeId;
      if (to && to !== from) { connect(from, to); setArmed(null); }
      else if (Math.hypot(e.clientX - wire.sx, e.clientY - wire.sy) < 5) setArmed(armed === from ? null : from);
      setWire(null);
    },
  };
  const source = wire?.from ?? armed;
  const stateOf = (n) => {
    if (!source || n.id === source) return "";
    const a = procOf(source), b = procOf(n.id);
    return sharedProducts(a, b).length && !route.links.some((l) => l.from === source && l.to === n.id) ? "ok" : "no";
  };
  const width = Math.max(900, ...nodes.map((n) => n.x + NODE.w + 80)), height = Math.max(520, ...nodes.map((n) => n.y + NODE.h + 80));
  const name = (id) => products.find((p) => p.id === id)?.name ?? FLOW_LABELS[id];
  const move = (id, x, y) => onChange({ ...route, nodes: route.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) });
  const pick = (id) => { if (armed && armed !== id) { connect(armed, id); setArmed(null); } };
  const drop = (e) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("text/process");
    if (raw) { const [x, y] = at(e); onChange(addNode(route, JSON.parse(raw).pid, newId, { x: Math.max(0, x - NODE.w / 2), y: Math.max(0, y - NODE.h / 2) })); }
  };
  const nodeKey = nodes.map((n) => `${n.id}:${n.x}:${n.y}`).join("|");
  const router = useMemo(() => createRouter({ width, height, walls: nodes.map((n) => ({ x: n.x - 4, y: n.y - 4, w: NODE.w + 8, h: NODE.h + 8 })), borders: [] }),
    [nodeKey, width, height]);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="route-canvas">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-xl font-semibold text-slate-900">Build the route</h3>
          <p className="mt-1 max-w-lg text-sm text-slate-500">Add processes from the list, move them around, then drag from the green dot on one process to the process that uses its output.</p>
        </div>
        <div className="flex flex-wrap gap-2" data-testid="route-status-chips">
          {routeChips(route, processes, products).map((c) => (
            <span key={c.label} className={`rounded-full px-3.5 py-1.5 text-sm ring-1 ${c.ok ? "bg-emerald-50 text-emerald-800 ring-emerald-100" : "bg-amber-50 text-amber-800 ring-amber-100"}`}>{c.ok ? "✓" : "!"} {c.label}</span>
          ))}
        </div>
      </div>
      {(msg || armed) && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${msg ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`} data-testid="canvas-message">{msg || "Now click the process that uses this output."}</p>}
      <div className="overflow-auto rounded-xl border border-slate-100 bg-slate-50/50" style={{ maxHeight: 640 }}>
        <div ref={box} className="relative" style={{ width, height }} onDragOver={(e) => e.preventDefault()} onDrop={drop} data-testid="canvas-area">
          <Svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <defs><marker id="cv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#4d7c0f" /></marker></defs>
            {route.links.map((l) => {
              const a = nodes.find((n) => n.id === l.from), b = nodes.find((n) => n.id === l.to);
              if (!a || !b) return null;
              const [p, q] = [port(a, "out"), port(b, "in")];
              const pts = router({ x: p[0], y: p[1], out: [1, 0] }, { x: q[0], y: q[1], out: [-1, 0] });
              const mid = pts ? midPoint(pts) : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
              const label = sharedProducts(procOf(l.from), procOf(l.to)).map(name).filter(Boolean).join(", ");
              return (
                <G key={l.id} data-testid={`canvas-link-${l.id}`}>
                  <path d={pts ? polyline(pts) : curve(p, q)} fill="none" stroke={COLORS.intermediate_product} strokeWidth={2.6} markerEnd="url(#cv-arrow)" />
                  <SvgText x={mid[0]} y={mid[1] - 10} fontSize={10} textAnchor="middle" fill="#374151">{label}</SvgText>
                  <G style={{ pointerEvents: "auto", cursor: "pointer" }} onClick={() => onChange(removeLink(route, l.id))} data-testid={`canvas-link-remove-${l.id}`}>
                    <circle cx={mid[0]} cy={mid[1]} r={8} fill="#fff" stroke="#9ca3af" /><SvgText x={mid[0]} y={mid[1] + 3.5} fontSize={11} textAnchor="middle" fill="#6b7280">×</SvgText>
                  </G>
                </G>
              );
            })}
            {wire && <path d={curve(port(nodes.find((n) => n.id === wire.from), "out"), [wire.x, wire.y])} fill="none" stroke="#10b981" strokeWidth={2.4} strokeDasharray="6 5" />}
          </Svg>
          {nodes.map((n) => (
            <CanvasNode key={n.id} node={n} proc={procOf(n.id)} products={products} open={openInputs(route, procOf, n).length} state={stateOf(n)}
              onMove={move} onRemove={(id) => onChange(removeNode(route, id))} onWire={wireApi} onPick={pick} />
          ))}
          {!nodes.length && <p className="absolute inset-0 grid place-items-center text-sm text-slate-400">Add processes from the list to start</p>}
        </div>
      </div>
    </section>
  );
}
