import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { api } from "../api";
import { CheckboxSelect } from "./CheckboxSelect";
import { ELECTRICITY_SOURCES, PRECURSOR_SOURCES, PRODUCT_KIND } from "./processIo";
import { SearchSelect } from "./SearchSelect";

function FuelSelect({ io, set, tid }) {
  const q = useQuery({ queryKey: ["fuels-library"], queryFn: () => api.get("/ef/fuels?stationary=true&library_only=true&limit=500"), staleTime: Infinity });
  const [name, setName] = useState("");
  const fuels = io.fuels ?? [], custom = io.custom_fuels ?? [];
  const library = q.data || [];
  const options = Object.fromEntries(library.map((n) => [n, n]));
  const addCustom = () => {
    const typed = name.trim();
    if (!typed) return;
    const known = library.find((n) => n.toLowerCase() === typed.toLowerCase()) ?? fuels.find((n) => n.toLowerCase() === typed.toLowerCase());
    if (!known) set({ fuels: [...fuels, typed], custom_fuels: [...custom, typed] });
    else if (!fuels.includes(known)) set({ fuels: [...fuels, known] });
    setName("");
  };
  const removeCustom = (fuel) => set({ fuels: fuels.filter((f) => f !== fuel), custom_fuels: custom.filter((f) => f !== fuel) });
  return (
    <div className="space-y-2">
      <CheckboxSelect searchable options={options} value={fuels} onChange={(next) => set({ fuels: next, custom_fuels: custom.filter((f) => next.includes(f)) })} placeholder="Select fuels" width="w-80" testid={`${tid}-fuels`} />
      <div className="flex flex-wrap items-center gap-2">
        <input className="input w-52" placeholder="Fuel not in the list? Type its name" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addCustom()} data-testid={`${tid}-custom-fuel-input`} />
        <button type="button" className="text-xs text-blue-600 underline" onClick={addCustom} data-testid={`${tid}-custom-fuel-add`}>Add custom fuel</button>
        {custom.map((f) => (
          <span key={f} className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-xs font-medium text-brand" data-testid={`${tid}-custom-fuel-${f}`}>
            {f} · custom
            <button type="button" aria-label={`Remove ${f}`} onClick={() => removeCustom(f)} className="text-brand/70 hover:text-brand"><X size={12} /></button>
          </span>
        ))}
      </div>
    </div>
  );
}

function ProductSelect({ products, kind, value, onChange, onAddProduct, tid }) {
  const options = products.filter((p) => p.type === kind).map((p) => ({ value: p.id, label: p.name || "(no name)" }));
  return (
    <>
      <SearchSelect options={options} value={value} onChange={onChange} placeholder="Select product" testid={`${tid}-product`} />
      <button className="text-xs text-blue-600 underline" onClick={onAddProduct} data-testid={`${tid}-add-product`}>or add new product</button>
    </>
  );
}

/** One chosen input or output: what it is and which product / fuel / source. Quantities are entered in the Activity data tab. */
export function ProcessIoRow({ io, label, isInput, products, onChange, onDelete, onAddProduct, tid }) {
  const set = (patch) => onChange({ ...io, ...patch });
  const kind = PRODUCT_KIND[io.type];
  return (
    <div className="grid grid-cols-[10.5rem_minmax(0,1fr)_2.25rem] items-start gap-5 py-4" data-testid={tid}>
      <span className="flex h-[42px] items-center gap-2.5 text-sm font-medium text-slate-800"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2.5">
        {io.type === "fuel" && <FuelSelect io={io} set={set} tid={tid} />}
        {io.type === "electricity" && isInput && (
          <select className="input w-auto min-w-[16rem] max-w-full" value={io.source ?? "grid"} onChange={(e) => set({ source: e.target.value })} data-testid={`${tid}-source`}>
            {Object.entries(ELECTRICITY_SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        )}
        {kind && <ProductSelect products={products} kind={kind} value={io.product_id} onChange={(product_id) => set({ product_id })} onAddProduct={onAddProduct} tid={tid} />}
        {io.type === "precursor_product" && isInput && (
          <CheckboxSelect options={PRECURSOR_SOURCES} value={io.sources ?? []} onChange={(sources) => set({ sources })} placeholder="Select source of precursor" testid={`${tid}-sources`} />
        )}
      </div>
      <button className="flex h-[42px] w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Delete row" onClick={onDelete} data-testid={`${tid}-delete`}><Trash2 size={16} /></button>
    </div>
  );
}
