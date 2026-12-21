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
    return good ? [{ id: r.id, label: `${r.supplier_name} · ${r.submission.installation_name} · ${r.reporting_year}`, supplier_name: r.supplier_name, has_precursors: !!r.submission.precursors?.length, installation_name: r.submission.installation_name, verification_report: r.submission.verification_report, good }] : [];
  });
}

/** The suppliers a purchased good came from, with the share of it that each supplied. Their verified SEE and SEFA are filled in. */
export function SupplierSplit({ io, set, cn, tid }) {
  const options = useSupplierOptions(cn);
  const rows = io.suppliers ?? [];
  const put = (id, patch) => set({ suppliers: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const pick = (id, requestId) => {
    const o = options.find((x) => x.id === requestId);
    put(id, o ? { request_id: o.id, supplier_name: o.supplier_name, has_precursors: o.has_precursors, installation_name: o.installation_name, verification_report: o.verification_report, cn_code: o.good.cn_code, see_direct: o.good.see_direct, see_indirect: o.good.see_indirect, sefa: o.good.sefa } : { request_id: "" });
  };
  const sum = rows.reduce((a, r) => a + (Number(r.share_pct) || 0), 0);
  return (
    <div className="w-full space-y-2.5" data-testid={`${tid}-suppliers`}>
      {rows.map((r, n) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2.5" data-testid={`${tid}-supplier-${n}`}>
          <select className="input w-96 max-w-full" value={r.request_id ?? ""} onChange={(e) => pick(r.id, e.target.value)} data-testid={`${tid}-supplier-${n}-select`}>
            <option value="">Select supplier</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <Num value={r.share_pct} onChange={(share_pct) => put(r.id, { share_pct })} placeholder="%" w="w-24" testid={`${tid}-supplier-${n}-share`} />
          <span className="text-sm text-slate-400">% of this input</span>
          {r.request_id && <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-800" data-testid={`${tid}-supplier-${n}-values`}>
            SEE {r.see_direct} + {r.see_indirect || 0} · SEFA {r.sefa} tCO₂e/t · from supplier data</span>}
          <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove supplier" onClick={() => set({ suppliers: rows.filter((x) => x.id !== r.id) })} data-testid={`${tid}-supplier-${n}-remove`}><Trash2 size={15} /></button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 px-4 py-1.5 text-sm text-slate-700 hover:border-emerald-600 hover:bg-emerald-50/60" onClick={() => set({ suppliers: [...rows, { id: uid(), request_id: "", share_pct: rows.length ? "" : 100 }] })} data-testid={`${tid}-supplier-add`}>
          <Plus size={13} />Add supplier</button>
        {sum > 0 && <span className={`text-xs ${sum === 100 ? "text-emerald-700" : sum > 100 ? "font-semibold text-red-600" : "text-amber-700"}`} data-testid={`${tid}-supplier-total`}>{sum}% allocated to suppliers{sum < 100 ? ". The rest uses the CBAM default value." : sum > 100 ? ". This is more than 100%. Lower a share before you save." : "."}</span>}
      </div>
    </div>
  );
}
