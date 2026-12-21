import { useRef } from "react";
import { X } from "lucide-react";
import { outputSummary } from "./routeText";

export const NODE = { w: 200, h: 84 };

/** One process on the route canvas. Drag the card to move it. Drag from the right dot to another card to connect. */
export function CanvasNode({ node, proc, products, open, state, onMove, onRemove, onWire, onPick }) {
  const start = useRef(null);
  const ring = state === "ok" ? "ring-2 ring-emerald-400" : state === "no" ? "opacity-40" : "";
  return (
    <div data-node-id={node.id} data-testid={`canvas-node-${node.id}`} style={{ left: node.x, top: node.y, width: NODE.w, height: NODE.h }}
      className={`absolute cursor-grab select-none rounded-xl border border-slate-300 bg-white px-4 py-3 shadow-sm transition-shadow hover:shadow-md ${ring}`}
      onPointerDown={(e) => { if (e.target.closest("[data-handle],button")) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = { px: e.clientX, py: e.clientY, x: node.x, y: node.y }; }}
      onPointerMove={(e) => start.current && onMove(node.id, Math.max(0, start.current.x + e.clientX - start.current.px), Math.max(0, start.current.y + e.clientY - start.current.py))}
      onPointerUp={() => { start.current = null; }} onClick={() => onPick(node.id)}>
      <button className="absolute right-1.5 top-1.5 text-slate-400 hover:text-red-500" aria-label="Remove from route" onClick={(e) => { e.stopPropagation(); onRemove(node.id); }} data-testid={`canvas-remove-${node.id}`}><X size={13} /></button>
      <p className="truncate pr-4 text-sm font-semibold text-slate-800">{proc.name}</p>
      <p className="mt-1 truncate text-xs text-slate-500">{outputSummary(proc, products)}</p>
      {!!open && <p className="mt-1 truncate text-[11px] text-amber-600" data-testid={`canvas-open-${node.id}`}>{open} input{open > 1 ? "s" : ""} not connected</p>}
      <span className="absolute -left-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 border-slate-400 bg-white" data-testid={`node-in-${node.id}`} />
      <span data-handle="out" data-testid={`node-out-${node.id}`} title="Drag to the process that uses this output"
        className="absolute -right-2 top-1/2 h-4 w-4 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-emerald-700 bg-emerald-500 hover:scale-125"
        onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); onWire.start(node.id, e); }}
        onPointerMove={(e) => onWire.move(e)} onPointerUp={(e) => onWire.end(node.id, e)} />
    </div>
  );
}
