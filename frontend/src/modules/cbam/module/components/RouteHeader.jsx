import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Field, Modal, Segmented } from "../../ui";
import { CheckboxSelect } from "./CheckboxSelect";
import { BenchmarkRouteField } from "./BenchmarkRouteField";

/** Name and final products of one production route. */
export function RouteHeader({ route, products, processes, onChange, onDelete, view, onView }) {
  const [confirm, setConfirm] = useState(false);
  const finals = products.filter((p) => p.type === "final");
  return (
    <div className="flex flex-wrap items-end gap-4 rounded-2xl border border-slate-200/70 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid="route-header">
      <Field label="Route name"><input className="input w-56 py-2.5" value={route.name} onChange={(e) => onChange({ name: e.target.value })} data-testid="route-name" /></Field>
      <div>
        <span className="label">Finished products</span>
        <CheckboxSelect width="w-72" testid="route-final-products" placeholder={finals.length ? "Select finished products" : "Add a finished product first"}
          options={Object.fromEntries(finals.map((p) => [p.id, p.name || "Unnamed product"]))} value={route.final_product_ids} onChange={(final_product_ids) => onChange({ final_product_ids })} />
      </div>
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
