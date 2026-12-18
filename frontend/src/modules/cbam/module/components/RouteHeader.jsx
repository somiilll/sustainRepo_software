import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Field, Modal, Segmented } from "../../ui";
import { BenchmarkRouteField } from "./BenchmarkRouteField";

/** Name and final products of one production route. */
export function RouteHeader({ route, products, processes, onChange, onDelete, view, onView }) {
  const [confirm, setConfirm] = useState(false);
  const finals = products.filter((p) => p.type === "final");
  return (
    <div className="flex flex-wrap items-end gap-6 rounded-2xl border border-slate-200/70 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid="route-header">
      <Field label="Route name"><input className="input w-72 py-2.5" value={route.name} onChange={(e) => onChange({ name: e.target.value })} data-testid="route-name" /></Field>
      <Field label="Final products">
        <div className="flex max-w-xl flex-wrap gap-2" data-testid="route-final-products">
          {finals.map((p) => {
            const on = route.final_product_ids.includes(p.id);
            return (
              <button key={p.id} type="button" aria-pressed={on} data-testid={`route-final-${p.id}`}
                onClick={() => onChange({ final_product_ids: on ? route.final_product_ids.filter((x) => x !== p.id) : [...route.final_product_ids, p.id] })}
                className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${on ? "border-emerald-700 bg-emerald-50 font-medium text-emerald-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{p.name || "Unnamed product"}</button>
            );
          })}
          {!finals.length && <span className="text-sm text-slate-500">Add a final product first.</span>}
        </div>
      </Field>
      <BenchmarkRouteField route={route} processes={processes} products={products} onChange={onChange} />
      <div className="ml-auto flex items-center gap-3">
        <Segmented soft value={view} onChange={onView} options={[{ value: "build", label: "Build route" }, { value: "diagram", label: "Diagram" }]} />
        <button className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Delete route" title="Delete route" onClick={() => setConfirm(true)} data-testid="route-delete"><Trash2 size={18} /></button>
      </div>
      {confirm && (
        <Modal title="Delete this route?" wide={false} onClose={() => setConfirm(false)}>
          <p className="text-sm text-slate-600" data-testid="route-delete-message">{route.name || "This route"} and its process links will be removed. This cannot be undone after you save.</p>
          <div className="flex justify-end gap-3">
            <button className="btn-outline rounded-xl" onClick={() => setConfirm(false)} data-testid="route-delete-cancel">Cancel</button>
            <button className="rounded-xl bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-700" onClick={() => { setConfirm(false); onDelete(); }} data-testid="route-delete-confirm">Delete route</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
