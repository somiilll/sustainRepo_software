import { useRef, useState } from "react";
import { GripVertical, Plus, Workflow, X } from "lucide-react";
import { Badge, FormSection } from "../../ui";
import { uid } from "./ProductsTab";

const NW = 210, NH = 64;

export function ProcessFlowCanvas({ doc, upd }) {
  const flow = doc.flow ?? { positions: {}, edges: [] };
  const [name, setName] = useState("");
  const [from, setFrom] = useState(null);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const canvas = useRef(null);
  const setFlow = (patch) => upd({ flow: { ...flow, ...patch } });
  const pos = (id) => (drag?.id === id ? drag : flow.positions[id]);
  const onCanvas = doc.processes.filter((p) => flow.positions[p.id]);

  const create = () => {
    if (!name.trim()) return;
    upd({ processes: [...doc.processes, { id: uid(), name: name.trim(), inputs: [], outputs: [] }] });
    setName("");
  };
  const drop = (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/process");
    if (!id) return;
    const r = canvas.current.getBoundingClientRect();
    setFlow({ positions: { ...flow.positions, [id]: { x: Math.max(0, e.clientX - r.left - NW / 2), y: Math.max(0, e.clientY - r.top - NH / 2) } } });
  };
  const startDrag = (e, id) => {
    if (e.target.closest("[data-nodrag]")) return;
    const r = canvas.current.getBoundingClientRect(), p = flow.positions[id];
    const off = { x: e.clientX - r.left - p.x, y: e.clientY - r.top - p.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, ...p, off });
  };
  const moveDrag = (e) => {
    if (!drag) return;
    const r = canvas.current.getBoundingClientRect();
    setDrag({ ...drag, x: Math.max(0, e.clientX - r.left - drag.off.x), y: Math.max(0, e.clientY - r.top - drag.off.y) });
  };
  const endDrag = () => {
    if (drag) setFlow({ positions: { ...flow.positions, [drag.id]: { x: drag.x, y: drag.y } } });
    setDrag(null);
  };
  const connect = (to) => {
    if (!from || from === to) { setFrom(null); return; }
    if (!flow.edges.some((x) => x.from === from && x.to === to)) setFlow({ edges: [...flow.edges, { id: uid(), from, to }] });
    setFrom(null);
  };
  const remove = (id) => {
    const { [id]: _gone, ...rest } = flow.positions;
    setFlow({ positions: rest, edges: flow.edges.filter((x) => x.from !== id && x.to !== id) });
  };

  const linked = [];
  doc.processes.forEach((b) => (b.inputs ?? []).filter((i) => i.type === "intermediate_product" && i.product_id).forEach((i) => {
    const a = doc.processes.find((x) => x.id !== b.id && (x.outputs ?? []).some((o) => o.type === "intermediate_product" && o.product_id === i.product_id));
    if (a) linked.push({ id: `l-${i.id}`, from: a.id, to: b.id, label: doc.products.find((p) => p.id === i.product_id)?.name });
  }));
  const mid = (e) => {
    const a = pos(e.from), b = pos(e.to);
    return a && b ? { x1: a.x + NW, y1: a.y + NH / 2, x2: b.x, y2: b.y + NH / 2 } : null;
  };
  const edge = (e, dashed) => {
    const m = mid(e);
    if (!m) return null;
    const cx = (m.x1 + m.x2) / 2, on = sel === e.id;
    return (
      <g key={e.id}>
        <path d={`M${m.x1},${m.y1} C${cx},${m.y1} ${cx},${m.y2} ${m.x2 - 6},${m.y2}`} fill="none" stroke={on ? "#dc2626" : dashed ? "#94a3b8" : "#2563eb"} strokeWidth={on ? 3 : 2}
          strokeDasharray={dashed ? "6 4" : undefined} markerEnd="url(#flow-arrow)" />
        {!dashed && <path d={`M${m.x1},${m.y1} C${cx},${m.y1} ${cx},${m.y2} ${m.x2 - 6},${m.y2}`} fill="none" stroke="transparent" strokeWidth={14} style={{ pointerEvents: "stroke", cursor: "pointer" }} onClick={() => setSel(on ? null : e.id)} data-testid={`flow-edge-${e.id}`} />}
        {dashed && e.label && <text x={cx} y={(m.y1 + m.y2) / 2 - 6} fontSize={10} textAnchor="middle" fill="#64748b">{e.label}</text>}
      </g>
    );
  };

  return (
    <FormSection title="Process flow" subtitle="Create processes, drag them onto the canvas, then join them with arrows to show how products move.">
      <div className="grid grid-cols-[260px_1fr] gap-5">
        <div className="space-y-3">
          <div className="space-y-2 rounded-lg border border-line p-3">
            <p className="text-sm font-semibold">Create process</p>
            <input className="input" placeholder="Process name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} data-testid="flow-new-process-name" />
            <button className="btn-primary w-full justify-center" disabled={!name.trim()} onClick={create} data-testid="flow-create-process-btn"><Plus size={15} />Create</button>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="mb-2 text-sm font-semibold">All processes</p>
            {!doc.processes.length && <p className="text-xs text-ink-soft">No processes yet.</p>}
            <div className="space-y-2">
              {doc.processes.map((p) => (
                <div key={p.id} draggable={!flow.positions[p.id]} onDragStart={(e) => e.dataTransfer.setData("text/process", p.id)}
                  className={`flex items-center gap-2 rounded-md border border-line px-2 py-2 text-sm ${flow.positions[p.id] ? "bg-gray-50 text-ink-soft" : "cursor-grab bg-white hover:border-blue-300"}`} data-testid={`flow-palette-${p.id}`}>
                  <GripVertical size={14} /><span className="flex-1 truncate">{p.name}</span>{flow.positions[p.id] && <Badge tone="green" tiny>On canvas</Badge>}
                </div>
              ))}
            </div>
          </div>
          {sel && <button className="btn-outline w-full justify-center rounded-full text-red-600" onClick={() => { setFlow({ edges: flow.edges.filter((x) => x.id !== sel) }); setSel(null); }} data-testid="flow-delete-edge">Delete selected arrow</button>}
          <p className="text-xs text-ink-soft">Blue arrows: you drew them. Grey dashed arrows: an intermediate product made in one process and used in another.</p>
        </div>
        <div>
          {from && <p className="mb-2 rounded bg-blue-50 px-3 py-1.5 text-xs text-blue-700" data-testid="flow-connecting-hint">Now click the process that receives the product.
            <button className="ml-2 underline" onClick={() => setFrom(null)}>Cancel</button></p>}
          <div ref={canvas} className="relative h-[560px] overflow-auto rounded-xl border border-line bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:18px_18px]"
            onDragOver={(e) => e.preventDefault()} onDrop={drop} onClick={() => setSel(null)} data-testid="flow-canvas">
            {!onCanvas.length && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-ink-soft"><Workflow size={26} /><p className="text-sm">Drag a process here</p></div>}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" style={{ minWidth: 1200, minHeight: 900 }}>
              <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b" /></marker></defs>
              {linked.map((e) => edge(e, true))}
              {flow.edges.map((e) => edge(e, false))}
            </svg>
            {onCanvas.map((p) => {
              const q = pos(p.id);
              return (
                <div key={p.id} style={{ left: q.x, top: q.y, width: NW, height: NH }} onPointerDown={(e) => startDrag(e, p.id)} onPointerMove={moveDrag} onPointerUp={endDrag}
                  onClick={(e) => { e.stopPropagation(); if (from) connect(p.id); }}
                  className={`absolute cursor-move select-none rounded-lg border bg-white px-3 py-2 shadow-sm ${from === p.id ? "border-blue-500 ring-2 ring-blue-200" : "border-line"}`} data-testid={`flow-node-${p.id}`}>
                  <p className="truncate pr-5 text-sm font-semibold">{p.name}</p>
                  <p className="text-[11px] text-ink-soft">{(p.inputs ?? []).length} inputs · {(p.outputs ?? []).length} outputs</p>
                  <button data-nodrag className="absolute right-1 top-1 text-ink-soft hover:text-red-600" aria-label="Remove from canvas" onClick={(e) => { e.stopPropagation(); remove(p.id); }} data-testid={`flow-remove-${p.id}`}><X size={13} /></button>
                  <button data-nodrag className={`absolute -right-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border-2 bg-white ${from === p.id ? "border-blue-600 bg-blue-600" : "border-blue-400 hover:bg-blue-100"}`} aria-label="Start arrow"
                    onClick={(e) => { e.stopPropagation(); setFrom(from === p.id ? null : p.id); }} data-testid={`flow-out-${p.id}`} />
                  <span className="absolute -left-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 border-gray-300 bg-white" />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </FormSection>
  );
}
