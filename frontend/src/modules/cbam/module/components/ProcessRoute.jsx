import { useState } from "react";
import { ArrowDown, PlayCircle, X } from "lucide-react";
import { uid } from "../ids";
import { CheckboxSelect } from "./CheckboxSelect";
import { ancestors, append, detach, routeTree, setNext } from "./flowRoute";
import { outputSummary } from "./routeText";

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
  const options = Object.fromEntries(processes.filter((p) => !blocked.has(p.id)).map((p) => [p.id, `${p.processName} › ${p.name}`]));
  const next = flow.edges.filter((e) => e.from === node.id).map((e) => e.to);
  const drawnBelow = new Set(node.children.map((c) => c.id));
  const also = next.filter((id) => !drawnBelow.has(id)).map((id) => processes.find((p) => p.id === id)?.name).filter(Boolean);
  return (
    <div className="w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-xs font-medium text-indigo-600">{proc.processName} › {proc.name}</p><p className="mt-1 truncate text-sm text-slate-700">{outputSummary(proc, products)}</p></div>
        <button aria-label="Remove from route" className="text-slate-400 hover:text-red-600" onClick={() => setFlow(detach(flow, node.id))} data-testid={`route-remove-${node.id}`}><X size={15} /></button>
      </div>
      {!!also.length && <p className="mt-2 text-xs text-slate-500" data-testid={`route-also-${node.id}`}>Also feeds: {also.join(", ")}</p>}
      <div className="mt-3">
        <CheckboxSelect searchable options={options} value={next} onChange={(ids) => setFlow(setNext(flow, node.id, ids, uid))} placeholder="Choose next steps" width="w-full" testid={`route-next-${node.id}`} />
      </div>
    </div>
  );
}

/** A step with everything after it. A plain function, not a component: a component that renders itself breaks the dev build plugin. */
function renderStep(node, ctx) {
  return (
    <div key={node.id} className="flex flex-col items-center" data-testid={`route-step-${node.id}`}>
      <StepCard node={node} ctx={ctx} />
      {!!node.children.length && <Branches>{node.children.map((c) => renderStep(c, ctx))}</Branches>}
    </div>
  );
}

export function ProcessRoute({ flow, processes, products, setFlow, onPreview }) {
  const [over, setOver] = useState(false);
  const tree = routeTree(flow);
  const ctx = { flow, processes, products, setFlow };
  const drop = (e) => {
    e.preventDefault();
    setOver(false);
    const id = e.dataTransfer.getData("text/process");
    if (id) setFlow(append(flow, id, uid));
  };
  return (
    <section onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} data-testid="process-route"
      className={`min-h-[320px] rounded-2xl border bg-white p-5 shadow-sm transition ${over ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200"}`}>
      <div className="mb-5 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-800">Production route</h3>
        <button className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-indigo-600" onClick={onPreview} data-testid="route-show-preview"><PlayCircle size={18} />Show preview</button>
      </div>
      {!tree.length && <p className="py-16 text-center text-sm text-slate-400" data-testid="route-empty">Press "Add" on a step in the list, or drag it here. Each new process goes after the last one.</p>}
      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-max items-start justify-center gap-10">{tree.map((n) => renderStep(n, ctx))}</div>
      </div>
    </section>
  );
}
