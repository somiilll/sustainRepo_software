import { Trash2 } from "lucide-react";
import { Field } from "../../ui";
import { BenchmarkRouteField } from "./BenchmarkRouteField";

/** Name and final product of one production route. */
export function RouteHeader({ route, products, processes, onChange, onDelete }) {
  const finals = products.filter((p) => p.type === "final");
  return (
    <div className="flex flex-wrap items-end gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="route-header">
      <Field label="Route name"><input className="input w-64" value={route.name} onChange={(e) => onChange({ name: e.target.value })} data-testid="route-name" /></Field>
      <Field label="Final product">
        <select className="input w-64" value={route.final_product_id} onChange={(e) => onChange({ final_product_id: e.target.value })} data-testid="route-final-product">
          <option value="">Select a product</option>
          {finals.map((p) => <option key={p.id} value={p.id}>{p.name || "Unnamed product"}</option>)}
        </select>
      </Field>
      <BenchmarkRouteField route={route} processes={processes} products={products} onChange={onChange} />
      <button className="btn-ghost ml-auto text-red-600" aria-label="Delete route" onClick={onDelete} data-testid="route-delete"><Trash2 size={15} />Delete route</button>
    </div>
  );
}
