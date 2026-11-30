import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, Printer } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Button, ErrorNote, fmtDate } from "../../shared";
import { api } from "../api";
const fmt = (n, d = 2) => Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d,
  minimumFractionDigits: d
});
const STAGE = {
  materials: "Materials",
  energy: "Energy",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste"
};

/** Printable footprint certificate. "Save as PDF" in the print dialog gives the file the supplier can share. */
export default function Certificate() {
  const {
    id
  } = useParams();
  const q = useQuery({
    queryKey: ["certificate", id],
    queryFn: () => api.get(`/supplier/tasks/${id}/certificate`),
    retry: false
  });
  if (q.error) return <><Link to="/supplier-assessment/pcf-supplier/compare" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-600 hover:underline"><ArrowLeft size={15} />Back</Link><ErrorNote error={q.error} /></>;
  if (!q.data) return <div className="text-slate-500">Loading...</div>;
  const c = q.data;
  const stages = Object.entries(c.stages).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const verifyUrl = `${window.location.origin}/vc-verify/${c.code}`;
  return <div className="mx-auto max-w-3xl [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link to="/supplier-assessment/pcf-supplier/compare" className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:underline"><ArrowLeft size={15} />Back</Link>
        <Button onClick={() => window.print()}><Printer size={16} />Print or save as PDF</Button>
      </div>
      <div className="relative overflow-hidden rounded-2xl border-[6px] border-double border-brand-800 bg-white p-10 text-slate-900 print:rounded-none">
        <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-50" />
        <div className="relative">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-700">SustainRepo</div>
            <BadgeCheck size={40} className="text-brand-700" />
          </div>
          <h1 className="mt-4 text-3xl font-bold">Product carbon footprint certificate</h1>
          <p className="mt-1 text-sm text-slate-600">This certificate confirms the reviewed and approved cradle-to-gate footprint below.</p>

          <div className="mt-8 grid grid-cols-2 gap-x-8 gap-y-4 text-sm">
            <Field label="Supplier" value={<>{c.supplier}{c.supplier_country && <span className="text-slate-500">, {c.supplier_country}</span>}</>} />
            <Field label="Product" value={<>{c.item}{c.part_number && <span className="text-slate-500"> · {c.part_number}</span>}</>} />
            <Field label="Reviewed and approved by" value={c.customer} />
            <Field label="Approved on" value={c.approved_at ? fmtDate(c.approved_at) : "–"} />
            {c.site_country && <Field label="Production site" value={c.site_country} />}
            <Field label="Version" value={`v${c.version}`} />
          </div>

          <div className="mt-8 rounded-xl bg-brand-800 p-6 text-white">
            <div className="text-xs font-semibold uppercase tracking-wider text-white/70">Carbon footprint</div>
            <div className="mt-1 text-4xl font-bold tabular-nums">{fmt(c.total_kg)} <span className="text-lg font-medium">kg CO₂e per {c.declared_unit}</span></div>
            <div className="mt-1 text-sm text-white/80">{fmt(c.measured_pct, 0)}% based on measured data</div>
          </div>

          <table className="mt-6 w-full text-left text-sm">
            <thead><tr className="border-b border-slate-300 text-xs text-slate-500"><th className="py-1.5 font-semibold">Life-cycle stage</th><th className="text-right font-semibold">kg CO₂e</th><th className="text-right font-semibold">Share</th></tr></thead>
            <tbody>
              {stages.map(([k, v]) => <tr key={k} className="border-b border-slate-100"><td className="py-1.5">{STAGE[k] || k}</td><td className="text-right tabular-nums">{fmt(v)}</td><td className="text-right tabular-nums">{fmt(v / c.total_kg * 100, 1)}%</td></tr>)}
            </tbody>
          </table>

          <p className="mt-6 text-xs leading-relaxed text-slate-600">{c.method}</p>

          <div className="mt-8 flex items-end justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
            <div>
              <div className="font-semibold uppercase tracking-wider">Certificate code</div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900">{c.code}</div>
            </div>
            <div className="text-right">Check this certificate at<br /><span className="font-mono text-slate-700">{verifyUrl}</span></div>
          </div>
        </div>
      </div>
    </div>;
}
function Field({
  label,
  value
}) {
  return <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 font-medium">{value}</div>
    </div>;
}