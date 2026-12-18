import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { uid } from "../ids";
import { Num } from "./QuantityFields";

const digits = (c) => String(c ?? "").replace(/\D/g, "");
const sameGood = (a, b) => a && b && (a.startsWith(b) || b.startsWith(a));

/** Verified supplier submissions that report this CN code. */
function useSupplierOptions(cn) {
  const q = useQuery({ queryKey: ["supplier-requests"], queryFn: () => api.get("/supplier-requests"), staleTime: 30000 });
  return (q.data ?? []).filter((r) => r.status === "Verified" && r.submission).flatMap((r) => {
    const good = (r.submission.goods ?? []).find((g) => sameGood(digits(g.cn_code), digits(cn)));
    return good ? [{ id: r.id, label: `${r.supplier_name} · ${r.submission.installation_name} · ${r.reporting_year}`, supplier_name: r.supplier_name, good }] : [];
  });
}

/** The suppliers a purchased good came from, with the tonnes taken from each. Their verified SEE and SEFA are filled in. */
export function SupplierSplit({ io, set, cn, tid }) {
  const options = useSupplierOptions(cn);
  const rows = io.suppliers ?? [];
  const put = (id, patch) => set({ suppliers: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const pick = (id, requestId) => {
    const o = options.find((x) => x.id === requestId);
    put(id, o ? { request_id: o.id, supplier_name: o.supplier_name, cn_code: o.good.cn_code, see_direct: o.good.see_direct, see_indirect: o.good.see_indirect, sefa: o.good.sefa } : { request_id: "" });
  };
  const sum = rows.reduce((a, r) => a + (Number(r.mass_t) || 0), 0);
  return (
    <div className="w-full space-y-2.5" data-testid={`${tid}-suppliers`}>
      {rows.map((r, n) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2.5" data-testid={`${tid}-supplier-${n}`}>
          <select className="input w-96 max-w-full" value={r.request_id ?? ""} onChange={(e) => pick(r.id, e.target.value)} data-testid={`${tid}-supplier-${n}-select`}>
            <option value="">Select supplier</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <Num value={r.mass_t} onChange={(mass_t) => put(r.id, { mass_t })} placeholder="Tonnes" w="w-28" testid={`${tid}-supplier-${n}-mass`} />
          <span className="text-sm text-slate-400">t</span>
          {r.request_id && <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-800" data-testid={`${tid}-supplier-${n}-values`}>
            SEE {r.see_direct} + {r.see_indirect || 0} · SEFA {r.sefa} tCO₂e/t · from supplier data</span>}
          <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove supplier" onClick={() => set({ suppliers: rows.filter((x) => x.id !== r.id) })} data-testid={`${tid}-supplier-${n}-remove`}><Trash2 size={15} /></button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 px-4 py-1.5 text-sm text-slate-700 hover:border-emerald-600 hover:bg-emerald-50/60" onClick={() => set({ suppliers: [...rows, { id: uid(), request_id: "", mass_t: "" }] })} data-testid={`${tid}-supplier-add`}>
          <Plus size={13} />Add supplier</button>
        {!options.length && <span className="text-xs text-slate-500" data-testid={`${tid}-supplier-none`}>No verified supplier data for this CN code yet. Enter the values below.</span>}
        {sum > 0 && <span className="text-xs text-slate-500">{sum} t allocated to suppliers. Tonnes not allocated use the CBAM default value.</span>}
      </div>
    </div>
  );
}
