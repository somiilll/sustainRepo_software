import { Link2 } from "lucide-react";
import { Num } from "./QuantityFields";

const FIELDS = [["purchased", "Purchased / received"], ["exported", "Sold / sent out"], ["opening", "Opening stock"], ["closing", "Closing stock"]];

/** Consumption = purchases - exports + opening stock - closing stock (Guidance 3, section 4.6.1). */
export const consumption = (s = {}) => (Number(s.purchased) || 0) - (Number(s.exported) || 0) + (Number(s.opening) || 0) - (Number(s.closing) || 0);

export function StockCalc({ io, set, tid }) {
  if (!io.stock) return <button className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-sm font-medium text-emerald-800 transition-colors hover:bg-emerald-100" onClick={() => set({ stock: {} })} data-testid={`${tid}-stock-open`}><Link2 size={15} />Purchases and stock</button>;
  const change = (key, v) => { const stock = { ...io.stock, [key]: v }; set({ stock, quantity: consumption(stock), quantity_source: "" }); };
  return (
    <div className="mt-2 flex w-full flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" data-testid={`${tid}-stock`}>
      {FIELDS.map(([key, label]) => (
        <label key={key} className="block"><span className="mb-1 block text-xs text-stone-500">{label} (t)</span>
          <Num w="w-28" value={io.stock[key]} onChange={(v) => change(key, v)} testid={`${tid}-stock-${key}`} /></label>
      ))}
      <span className="pb-2 text-sm text-stone-500">Consumed <b className="text-emerald-950">{consumption(io.stock).toLocaleString("en-GB", { maximumFractionDigits: 4 })}</b> t</span>
      <button className="pb-2 text-xs text-stone-500 hover:underline" onClick={() => set({ stock: undefined })}>Enter the total instead</button>
    </div>
  );
}
