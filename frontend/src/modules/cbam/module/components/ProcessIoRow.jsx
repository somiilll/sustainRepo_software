import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { api } from "../api";
import { CheckboxSelect } from "./CheckboxSelect";
import { ELECTRICITY_SOURCES, PRECURSOR_SOURCES, PRODUCT_KIND } from "./processIo";
import { SearchSelect } from "./SearchSelect";

function FuelSelect({ value, onChange, tid }) {
  const q = useQuery({ queryKey: ["fuels-stationary"], queryFn: () => api.get("/ef/fuels?stationary=true&limit=500"), staleTime: Infinity });
  const options = Object.fromEntries((q.data || []).map((n) => [n, n]));
  return <CheckboxSelect searchable options={options} value={value} onChange={onChange} placeholder="Select fuels" width="w-80" testid={`${tid}-fuels`} />;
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
    <div className="flex flex-wrap items-center gap-4 border-t border-line py-3 first:border-t-0" data-testid={tid}>
      <span className="w-44 text-sm font-semibold">{label}</span>
      {io.type === "fuel" && <FuelSelect value={io.fuels ?? []} onChange={(fuels) => set({ fuels })} tid={tid} />}
      {io.type === "electricity" && isInput && (
        <select className="input w-auto min-w-[16rem]" value={io.source ?? "grid"} onChange={(e) => set({ source: e.target.value })} data-testid={`${tid}-source`}>
          {Object.entries(ELECTRICITY_SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      )}
      {kind && <ProductSelect products={products} kind={kind} value={io.product_id} onChange={(product_id) => set({ product_id })} onAddProduct={onAddProduct} tid={tid} />}
      {io.type === "precursor_product" && isInput && (
        <CheckboxSelect options={PRECURSOR_SOURCES} value={io.sources ?? []} onChange={(sources) => set({ sources })} placeholder="Select source of precursor" testid={`${tid}-sources`} />
      )}
      <button className="ml-auto text-red-600" aria-label="Delete row" onClick={onDelete} data-testid={`${tid}-delete`}><Trash2 size={16} /></button>
    </div>
  );
}
