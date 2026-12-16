import { useRef, useState } from "react";
import { ArrowRight, Workflow, X } from "lucide-react";
import { FormSection } from "../../ui";
import { uid } from "../ids";
import { FlowPalette } from "./FlowPalette";
import { NODE, arrowPath, productLinks } from "./flowGraph";
import { useLinkDrag } from "./useLinkDrag";
import { useNodeDrag } from "./useNodeDrag";

function Arrow({ edge, path, dashed, selected, onSelect }) {
  if (!path) return null;
  const color = selected ? "#dc2626" : dashed ? "#94a3b8" : "#2563eb";
  return (
    <g>
      <path d={path.d} fill="none" stroke={color} strokeWidth={selected ? 3 : 2} strokeDasharray={dashed ? "6 4" : undefined} markerEnd="url(#flow-arrow)" />
      {dashed
        ? edge.label && <text x={path.labelX} y={path.labelY} fontSize={10} textAnchor="middle" fill="#64748b">{edge.label}</text>
        : <path d={path.d} fill="none" stroke="transparent" strokeWidth={14} style={{ pointerEvents: "stroke", cursor: "pointer" }} onClick={onSelect} data-testid={`flow-edge-${edge.id}`} />}
    </g>
  );
}

function Node({ proc, at, hovered, handlers, linkHandlers, onRemove }) {
  return (
    <div style={{ left: at.x, top: at.y, width: NODE.w, height: NODE.h }} {...handlers} data-node-id={proc.id} data-testid={`flow-node-${proc.id}`}
      className={`absolute cursor-move select-none rounded-lg border bg-white px-3 py-2 shadow-sm ${hovered ? "border-blue-500 ring-2 ring-blue-200" : "border-line"}`}>
      <p className="truncate pr-5 text-sm font-semibold">{proc.name}</p>
      <p className="text-[11px] text-ink-soft">{(proc.inputs ?? []).length} inputs · {(proc.outputs ?? []).length} outputs</p>
      <button data-nodrag className="absolute right-1 top-1 text-ink-soft hover:text-red-600" aria-label="Remove from canvas" onClick={(e) => { e.stopPropagation(); onRemove(); }} data-testid={`flow-remove-${proc.id}`}><X size={13} /></button>
      <span data-nodrag title="Drag from here to another process" {...linkHandlers} data-testid={`flow-out-${proc.id}`}
        className="absolute -right-3.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-crosshair touch-none items-center justify-center rounded-full border-2 border-blue-500 bg-white text-blue-600 hover:bg-blue-50"><ArrowRight size={14} /></span>
      <span className="absolute -left-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 border-gray-300 bg-white" />
    </div>
  );
}

export function ProcessFlowCanvas({ doc, upd }) {
  const flow = doc.flow ?? { positions: {}, edges: [] };
  const [selected, setSelected] = useState(null);
  const canvas = useRef(null);
  const setFlow = (patch) => upd({ flow: { ...flow, ...patch } });
  const place = (id, at) => setFlow({ positions: { ...flow.positions, [id]: at } });
  const drag = useNodeDrag(canvas, flow.positions, place);
  const placed = doc.processes.filter((p) => flow.positions[p.id]);

  const drop = (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/process"), r = canvas.current.getBoundingClientRect();
    if (id) place(id, { x: Math.max(0, e.clientX - r.left - NODE.w / 2), y: Math.max(0, e.clientY - r.top - NODE.h / 2) });
  };
  const connect = (from, to) => {
    if (!flow.edges.some((x) => x.from === from && x.to === to)) setFlow({ edges: [...flow.edges, { id: uid(), from, to }] });
  };
  const links = useLinkDrag(canvas, connect);
  const removeNode = (id) => {
    const { [id]: _removed, ...positions } = flow.positions;
    setFlow({ positions, edges: flow.edges.filter((x) => x.from !== id && x.to !== id) });
  };
  const path = (e) => arrowPath(drag.position(e.from), drag.position(e.to));

  return (
    <FormSection title="Process flow" subtitle="Create processes, drag them onto the canvas, then join them with arrows to show how products move.">
      <div className="grid grid-cols-[260px_1fr] gap-5">
        <div className="space-y-3">
          <FlowPalette processes={doc.processes} placed={flow.positions} onCreate={(name) => upd({ processes: [...doc.processes, { id: uid(), name, inputs: [], outputs: [] }] })} />
          {selected && <button className="btn-outline w-full justify-center rounded-full text-red-600" data-testid="flow-delete-edge"
            onClick={() => { setFlow({ edges: flow.edges.filter((x) => x.id !== selected) }); setSelected(null); }}>Delete selected arrow</button>}
          <p className="text-xs text-ink-soft">Blue arrows: you drew them. Grey dashed arrows: an intermediate product made in one process and used in another.</p>
        </div>
        <div>
          <p className="mb-2 text-xs text-ink-soft" data-testid="flow-connect-hint">To join two processes, drag the blue arrow button on the right of one process onto the next process.</p>
          <div ref={canvas} className="relative h-[560px] overflow-auto rounded-xl border border-line bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:18px_18px]"
            onDragOver={(e) => e.preventDefault()} onDrop={drop} onClick={() => setSelected(null)} data-testid="flow-canvas">
            {!placed.length && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-ink-soft"><Workflow size={26} /><p className="text-sm">Drag a process here</p></div>}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" style={{ minWidth: 1200, minHeight: 900 }}>
              <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b" /></marker></defs>
              {productLinks(doc.processes, doc.products).map((e) => <Arrow key={e.id} edge={e} path={path(e)} dashed />)}
              {flow.edges.map((e) => <Arrow key={e.id} edge={e} path={path(e)} selected={selected === e.id} onSelect={() => setSelected(selected === e.id ? null : e.id)} />)}
              {links.link && <path d={arrowPath(drag.position(links.link.from), { x: links.link.x, y: links.link.y - NODE.h / 2 })?.d} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="4 3" />}
            </svg>
            {placed.map((p) => (
              <Node key={p.id} proc={p} at={drag.position(p.id)} hovered={links.link?.hover === p.id} onRemove={() => removeNode(p.id)} linkHandlers={links.handlers(p.id)}
                handlers={{ onPointerDown: (e) => drag.start(e, p.id), onPointerMove: drag.move, onPointerUp: drag.end }} />
            ))}
          </div>
        </div>
      </div>
    </FormSection>
  );
}
