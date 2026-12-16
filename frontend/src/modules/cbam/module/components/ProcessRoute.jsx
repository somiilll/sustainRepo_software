import { useState } from "react";
import { ArrowDown, GripHorizontal, PlayCircle, X } from "lucide-react";
import { uid } from "../ids";
import { SearchSelect } from "./SearchSelect";
import { ancestors, attach, detach, routeTree } from "./flowRoute";
import { outputSummary } from "./routeText";

function DropZone({ onDropProcess, children, testid }) {
  const [over, setOver] = useState(false);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} data-testid={testid}
      onDrop={(e) => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData("text/process"); if (id) onDropProcess(id); }}
      className={`rounded-xl border border-dashed p-1.5 transition ${over ? "border-indigo-400 bg-indigo-50" : "border-slate-300"}`}>{children}</div>
  );
}

function Branches({ children }) {
  const n = children.length;
  return (
    <div className="flex items-start justify-center gap-6">
      {children.map((child, i) => (
        <div key={i} className="relative flex flex-col items-center pt-6">
          {n > 1 && <span className={`absolute top-0 h-px bg-slate-300 ${i === 0 ? "left-1/2 right-[-12px]" : i === n - 1 ? "left-[-12px] right-1/2" : "left-[-12px] right-[-12px]"}`} />}
          <span className="absolute top-0 h-6 w-px bg-slate-300" />
          <ArrowDown size={16} className="absolute top-3 text-slate-500" />
          {child}
        </div>
      ))}
    </div>
  );
}

function StepCard({ node, ctx }) {
  const { flow, processes, products, setFlow } = ctx;
  const proc = processes.find((p) => p.id === node.id);
  if (!proc) return null;
  const blocked = new Set([node.id, ...ancestors(flow.edges, node.id)]);
  const options = processes.filter((p) => !blocked.has(p.id)).map((p) => ({ value: p.id, label: p.name }));
  const add = (id) => setFlow(attach(flow, id, node.id, uid));
  return (
    <>
      <div draggable onDragStart={(e) => e.dataTransfer.setData("text/process", node.id)}
        className="flex w-72 cursor-grab items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
        <div className="min-w-0"><p className="truncate text-xs font-medium text-indigo-600">{proc.name}</p><p className="mt-1 truncate text-sm text-slate-700">{outputSummary(proc, products)}</p></div>
        <div className="flex items-center gap-1 text-slate-400">
          <GripHorizontal size={18} />
          <button aria-label="Remove from route" className="hover:text-red-600" onClick={() => setFlow(detach(flow, node.id))} data-testid={`route-remove-${node.id}`}><X size={15} /></button>
        </div>
      </div>
      <DropZone onDropProcess={add} testid={`route-next-${node.id}`}>
        <SearchSelect options={options} value={null} onChange={add} placeholder="+ Add next step" width="w-48" testid={`route-add-${node.id}`} />
      </DropZone>
    </>
  );
}

/** A step with everything after it. A plain function, not a component: a component that renders itself breaks the dev build plugin. */
function renderStep(node, ctx) {
  return (
    <div key={node.id} className="flex flex-col items-center gap-3" data-testid={`route-step-${node.id}`}>
      <StepCard node={node} ctx={ctx} />
      {!!node.children.length && <Branches>{node.children.map((c) => renderStep(c, ctx))}</Branches>}
    </div>
  );
}

export function ProcessRoute({ flow, processes, products, setFlow, onPreview }) {
  const tree = routeTree(flow);
  const ctx = { flow, processes, products, setFlow };
  const start = (id) => setFlow(attach(flow, id, null, uid));
  const options = processes.filter((p) => !flow.placed.includes(p.id)).map((p) => ({ value: p.id, label: p.name }));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="process-route">
      <div className="mb-5 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-800">Production route</h3>
        <button className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-indigo-600" onClick={onPreview} data-testid="route-show-preview"><PlayCircle size={18} />Show preview</button>
      </div>
      <div className="overflow-x-auto pb-4">
        <div className="flex min-w-max items-start justify-center gap-10">
          {tree.map((n) => renderStep(n, ctx))}
        </div>
      </div>
      <DropZone onDropProcess={start} testid="route-start-zone">
        <div className="flex flex-col items-center gap-2 py-4">
          <p className="text-sm text-slate-500">{tree.length ? "Drop a process here to start another branch" : "Drag a process here to start the route"}</p>
          <SearchSelect options={options} value={null} onChange={start} placeholder="+ Add starting step" width="w-52" testid="route-add-start" />
        </div>
      </DropZone>
    </section>
  );
}
