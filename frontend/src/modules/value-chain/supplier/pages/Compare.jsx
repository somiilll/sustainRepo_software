import { useQuery } from "@tanstack/react-query";
import { Award, BarChart3, Lightbulb, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Card, Empty, Kpi, PageHeader } from "../../shared";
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
const BAND = {
  lower: {
    label: "Among the lowest",
    tone: "green",
    color: "#16a34a"
  },
  middle: {
    label: "In the middle",
    tone: "amber",
    color: "#d97706"
  },
  upper: {
    label: "Among the highest",
    tone: "red",
    color: "#dc2626"
  }
};
export default function Compare() {
  const q = useQuery({
    queryKey: ["benchmark"],
    queryFn: () => api.get("/supplier/benchmark")
  });
  if (!q.data) return <div className="text-slate-500">Loading...</div>;
  const rows = q.data;
  const ok = rows.filter(r => r.available);
  const low = ok.filter(r => r.band === "lower").length;
  const high = ok.filter(r => r.band === "upper").length;
  return <>
      <PageHeader icon={<BarChart3 size={22} />} title="How you compare" subtitle="Your approved footprints next to other suppliers of the same part. Other suppliers are never named, and their single values are never shown." />
      {rows.length === 0 ? <Empty title="Nothing to compare yet">When your customer approves a footprint, you can compare it here and download a certificate.</Empty> : <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Approved footprints" value={rows.length} icon={<Award size={14} />} accent="#64748b" hint="Each one has a certificate" />
            <Kpi label="Can be compared" value={ok.length} accent="#2563eb" hint="At least 2 other approved suppliers" />
            <Kpi label="Among the lowest" value={low} accent="#16a34a" hint="Lowest quarter of the group" />
            <Kpi label="Among the highest" value={high} accent={high ? "#dc2626" : "#16a34a"} hint="Top quarter: room to improve" />
          </div>
          <div className="grid items-stretch gap-4 lg:grid-cols-2">
            {rows.map(r => r.available ? <Item key={r.task_id} r={r} /> : <Card key={r.task_id} accent="#cbd5e1" title={r.item} subtitle={`${r.part_number || "no part number"} · per ${r.declared_unit}`} right={<Link to={`/supplier-assessment/pcf-supplier/certificate/${r.task_id}`} className="text-sm font-medium text-brand-700 hover:underline">Certificate</Link>}>
                <div className="flex items-start gap-2 text-sm text-slate-600">
                  <Lock size={16} className="mt-0.5 shrink-0 text-slate-400" />
                  <span>Not enough other suppliers yet. A comparison needs at least 2 other approved suppliers of this part, so no single company can be recognised.</span>
                </div>
              </Card>)}
          </div>
        </div>}
    </>;
}
function Item({
  r
}) {
  const b = BAND[r.band];
  const max = Math.max(r.own_kg, r.peer_median_kg) * 1.15;
  const stageMax = Math.max(...r.stages.flatMap(s => [s.own_kg, s.peer_median_kg]), 1e-9);
  const pct = r.vs_median_pct;
  return <Card accent={b.color} title={r.item} subtitle={`${r.part_number || "no part number"} · per ${r.declared_unit} · compared with ${r.peers} other suppliers`} right={<Link to={`/supplier-assessment/pcf-supplier/certificate/${r.task_id}`} className="whitespace-nowrap text-sm font-medium text-brand-700 hover:underline">Certificate</Link>}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-3xl font-bold tabular-nums" style={{
        color: b.color
      }}>{pct > 0 ? "+" : ""}{fmt(pct, 0)}%</span>
        <span className="text-sm text-slate-600">{pct > 0 ? "above" : pct < 0 ? "below" : "equal to"} the middle value of the other suppliers</span>
        <span className="whitespace-nowrap"><Badge tone={b.tone}>{b.label}</Badge></span>
      </div>
      <div className="mt-4 space-y-2 text-sm">
        {[["You", r.own_kg, b.color], ["Other suppliers (middle value)", r.peer_median_kg, "#94a3b8"]].map(([l, v, c]) => <div key={l}>
            <div className="flex justify-between text-xs text-slate-600"><span>{l}</span><span className="font-semibold tabular-nums">{fmt(v)} kg CO₂e</span></div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{
            width: `${v / max * 100}%`,
            background: c
          }} /></div>
          </div>)}
      </div>
      <table className="mt-4 w-full text-left text-xs">
        <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-1.5 font-semibold">Stage</th><th className="text-right font-semibold">You</th><th className="text-right font-semibold">Others</th><th className="w-2/5 pl-3" /></tr></thead>
        <tbody>
          {r.stages.filter(s => s.own_kg > 0 || s.peer_median_kg > 0).sort((a, b) => b.own_kg - a.own_kg).map(s => {
          const worse = s.own_kg > s.peer_median_kg * 1.05;
          return <tr key={s.stage} className="border-b border-slate-100">
                <td className="py-1.5">{STAGE[s.stage] || s.stage}</td>
                <td className={`text-right tabular-nums ${worse ? "font-semibold text-red-600" : ""}`}>{fmt(s.own_kg)}</td>
                <td className="text-right tabular-nums text-slate-500">{fmt(s.peer_median_kg)}</td>
                <td className="pl-3">
                  <div className="relative h-1.5 rounded-full bg-slate-100">
                    <div className="absolute inset-y-0 left-0 rounded-full" style={{
                  width: `${s.own_kg / stageMax * 100}%`,
                  background: worse ? "#dc2626" : "#16a34a",
                  opacity: 0.8
                }} />
                    <div className="absolute -top-0.5 h-2.5 w-0.5 bg-slate-500" style={{
                  left: `${s.peer_median_kg / stageMax * 100}%`
                }} title="Other suppliers" />
                  </div>
                </td>
              </tr>;
        })}
        </tbody>
      </table>
      <div className="mt-3 text-xs text-slate-500">Measured data: you {fmt(r.own_measured_pct, 0)}%, others {fmt(r.peer_measured_pct, 0)}% (middle value)</div>
      {r.tip && <div className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><Lightbulb size={16} className="mt-0.5 shrink-0" />{r.tip}</div>}
    </Card>;
}