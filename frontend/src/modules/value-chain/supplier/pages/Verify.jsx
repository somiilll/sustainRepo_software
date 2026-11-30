import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, XCircle } from "lucide-react";
import { useParams } from "react-router-dom";
import { fmtDate } from "../../shared";
import { api } from "../api";

/** Public page: anyone with a certificate code can check that it is real and current. No login needed. */
export default function Verify() {
  const {
    code
  } = useParams();
  const q = useQuery({
    queryKey: ["verify", code],
    queryFn: () => api.get(`/verify/${code}`),
    retry: false
  });
  return <div className="grid min-h-screen place-items-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-card">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-700">SustainRepo · certificate check</div>
        {q.isLoading && <p className="mt-6 text-slate-500">Checking...</p>}
        {q.error && <div className="mt-6 flex gap-3">
            <XCircle className="shrink-0 text-red-600" size={28} />
            <div><div className="text-lg font-semibold">Not valid</div><p className="text-sm text-slate-600">The code <b className="font-mono">{code}</b> is unknown, or a newer approved version replaced this footprint.</p></div>
          </div>}
        {q.data && <>
            <div className="mt-6 flex items-center gap-3">
              <BadgeCheck className="shrink-0 text-emerald-600" size={32} />
              <div><div className="text-lg font-semibold">Valid certificate</div><div className="font-mono text-sm text-slate-500">{q.data.code}</div></div>
            </div>
            <dl className="mt-6 space-y-2 text-sm">
              {[["Supplier", q.data.supplier], ["Product", `${q.data.item}${q.data.part_number ? ` · ${q.data.part_number}` : ""}`], ["Footprint", `${Number(q.data.total_kg).toLocaleString(undefined, {
            maximumFractionDigits: 2
          })} kg CO₂e per ${q.data.declared_unit}`], ["Approved by", q.data.customer], ["Approved on", q.data.approved_at ? fmtDate(q.data.approved_at) : "–"], ["Version", `v${q.data.version}`]].map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-slate-100 pb-2"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
            </dl>
          </>}
      </div>
    </div>;
}