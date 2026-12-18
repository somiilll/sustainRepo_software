import { Plus, Trash2 } from "lucide-react";
import { Num } from "./QuantityFields";

/** A CN code made by more than one route: tonnes by route, so the benchmark is weighted (Guidance 5d, section 2.2). */
export function RouteMixField({ options, mix = [], onChange }) {
  const set = (i, patch) => onChange(mix.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  return (
    <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4" data-testid="route-mix">
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-500">Made by more than one route? (optional)</p>
      <p className="mb-3 text-xs text-stone-400">Enter the tonnes made by each route. The benchmark is then the average weighted by tonnes.</p>
      {mix.map((m, i) => (
        <div key={i} className="mb-2 flex flex-wrap items-center gap-3">
          <select className="input w-80" value={m.route ?? ""} onChange={(e) => set(i, { route: e.target.value })} data-testid={`route-mix-route-${i}`}>
            <option value="">Select route</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <Num w="w-32" value={m.quantity} onChange={(quantity) => set(i, { quantity })} placeholder="Tonnes" testid={`route-mix-qty-${i}`} />
          <button className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove route" onClick={() => onChange(mix.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>
      ))}
      <button className="text-sm text-teal-700 hover:underline" onClick={() => onChange([...mix, { route: "", quantity: "" }])} data-testid="route-mix-add"><Plus size={13} className="mr-1 inline" />Add route</button>
    </div>
  );
}
