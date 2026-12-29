import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, AlertTriangle, Factory, Flame, Layers, Scale } from "lucide-react";
import { api, fmt } from "../api";
import { DashboardFrame, useDashboard } from "../dashboard";
import { compactT, goodsRows, processRows, totals } from "../components/resultsOverviewUtils";
import { Badge, ChartCard, Empty, ErrorNote, KpiCard, Loading, statusTone } from "../../ui";

const DIRECT = "#5b8def", INDIRECT = "#b9d3fb";
const FUNNEL = ["Sent", "Opened", "Submitted", "Needs completion", "Verified"];

const summarise = (run) => {
  const procs = processRows(run.results), goods = goodsRows(run);
  return { run, procs, goods, t: totals(procs, goods), warnings: (run.results?.processes ?? []).reduce((a, p) => a + (p.warnings?.length ?? 0), 0) };
};

function Funnel({ requests }) {
  const count = (k) => requests.filter((r) => r.status === k).length;
  const max = Math.max(...FUNNEL.map(count), 1);
  return (
    <div className="space-y-3" data-testid="dash-supplier-funnel">
      {FUNNEL.map((k) => (
        <div key={k} className="grid grid-cols-[130px_1fr_28px] items-center gap-3 text-[13px]">
          <span className="text-ink-soft">{k}</span>
          <div className="h-2.5 rounded-full bg-gray-100"><div className="h-2.5 rounded-full bg-blue-700" style={{ width: `${(count(k) / max) * 100}%` }} /></div>
          <span className="text-right font-semibold tabular-nums">{count(k)}</span>
        </div>
      ))}
    </div>
  );
}

function ProductsTable({ rows }) {
  return (
    <table className="w-full text-sm" data-testid="dash-products-table">
      <thead><tr className="text-left text-[11px] uppercase tracking-wider text-ink-soft">
        <th className="pb-2">Product</th><th className="pb-2">Emissions report</th><th className="pb-2 text-right">Tonnes</th><th className="pb-2 text-right">SEE</th><th className="pb-2 text-right">SEFA</th><th className="pb-2 text-right">Net</th></tr></thead>
      <tbody>
        {rows.map((g) => (
          <tr key={g.key} className="border-t border-line">
            <td className="py-2.5"><div className="font-medium">{g.name}</div><div className="text-xs text-ink-soft">{g.cn}</div></td>
            <td className="py-2.5 text-ink-soft">{g.run}</td>
            <td className="py-2.5 text-right tabular-nums">{fmt.n(g.quantity, 0)}</td>
            <td className="py-2.5 text-right tabular-nums">{fmt.n(g.see, 3)}</td>
            <td className="py-2.5 text-right tabular-nums">{fmt.n(g.sefa, 3)}</td>
            <td className={`py-2.5 text-right font-semibold tabular-nums ${g.net > 0 ? "text-red-600" : "text-emerald-700"}`}>{fmt.n(g.net, 3)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Overview() {
  const d = useDashboard();
  const runsQ = useQuery({ queryKey: ["runs-dashboard"], queryFn: () => api.get("/runs-dashboard") });
  const reqQ = useQuery({ queryKey: ["supplier-requests"], queryFn: () => api.get("/supplier-requests") });
  const frame = (body) => <DashboardFrame title="CBAM Dashboard" d={d} hideFilters subtitle="">{body}</DashboardFrame>;
  if (runsQ.isLoading) return frame(<Loading />);
  if (runsQ.error) return frame(<div className="p-6"><ErrorNote error={runsQ.error} /></div>);

  const rows = runsQ.data.filter((r) => String(r.reporting_year) === d.year).map(summarise);
  if (!rows.length) return frame(<div className="p-6"><Empty icon={<Factory size={22} />} title={`No emissions reports for ${d.year}`} body="Create a Emissions Report for this year to see its emissions here." /></div>);

  const direct = rows.reduce((a, r) => a + r.t.direct, 0), indirect = rows.reduce((a, r) => a + r.t.indirect, 0);
  const goods = rows.flatMap((r) => r.goods.map((g) => ({ ...g, key: `${r.run.id}-${g.id}`, run: r.run.route_name || r.run.name })));
  const tonnes = goods.reduce((a, g) => a + g.quantity, 0);
  const avg = (k) => (tonnes ? goods.reduce((a, g) => a + g.quantity * g[k], 0) / tonnes : 0);
  const exposure = goods.reduce((a, g) => a + g.quantity * Math.max(g.net, 0), 0);
  const byRun = rows.map((r) => ({ name: r.run.route_name || r.run.name, Direct: Math.round(r.t.direct), Indirect: Math.round(r.t.indirect) }));
  const byProcess = rows.flatMap((r) => r.procs.map((p) => ({ name: p.name, Direct: Math.round(p.direct), Indirect: Math.round(p.indirect), total: p.total }))).sort((a, b) => b.total - a.total).slice(0, 5);
  const warnings = rows.reduce((a, r) => a + r.warnings, 0);
  const requests = reqQ.data ?? [];

  return frame(
    <div className="space-y-5 p-6" data-testid="runs-dashboard">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Emissions reports" value={rows.length} icon={<Layers size={18} />} accent="blue" delta={<>{rows.filter((r) => r.run.status === "Complete").length} of {rows.length} complete · {d.year}</>} />
        <KpiCard label="Direct emissions" value={compactT(direct)} unit="tCO₂e" icon={<Flame size={18} />} accent="green" delta={<>{fmt.pct(direct / ((direct + indirect) || 1), 0)} of embedded emissions</>} />
        <KpiCard label="Indirect emissions" value={compactT(indirect)} unit="tCO₂e" icon={<Activity size={18} />} accent="teal" delta={<>{fmt.pct(indirect / ((direct + indirect) || 1), 0)} of embedded emissions</>} />
        <KpiCard label="Average SEE" value={fmt.n(avg("see"), 3)} unit="tCO₂e/t" icon={<Scale size={18} />} accent="purple" delta={<>Weighted by {compactT(tonnes)} t of product</>} />
        <KpiCard label="Net above free allocation" value={compactT(exposure)} unit="tCO₂e" icon={<AlertTriangle size={18} />} accent="amber" delta={<>Certificates due where SEE exceeds SEFA</>} />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard title="Emissions by report" subtitle="Direct and indirect, tCO₂e" accent="blue">
          <div className="min-h-[280px] flex-1" data-testid="dash-by-run">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byRun}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="name" interval={0} angle={-30} textAnchor="end" height={90} tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => fmt.n(v, 0)} />
                <Tooltip formatter={(v) => `${fmt.n(v, 0)} tCO₂e`} cursor={{ fill: "#f1f5f9" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Direct" stackId="a" fill={DIRECT} isAnimationActive={false} />
                <Bar dataKey="Indirect" stackId="a" fill={INDIRECT} radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard title="Emissions by process" subtitle="Top 5 processes across all reports" accent="purple">
          <div className="min-h-[280px] flex-1" data-testid="dash-by-process">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byProcess} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="4 4" horizontal={false} stroke="#e5e7eb" />
                <XAxis type="number" tick={{ fontSize: 12, fill: "#64748b" }} tickFormatter={(v) => fmt.n(v, 0)} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12, fill: "#334155" }} tickLine={false} />
                <Tooltip formatter={(v) => `${fmt.n(v, 0)} tCO₂e`} cursor={{ fill: "#f1f5f9" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Direct" stackId="a" fill={DIRECT} isAnimationActive={false} />
                <Bar dataKey="Indirect" stackId="a" fill={INDIRECT} radius={[0, 6, 6, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title="Finished products" subtitle="SEE, SEFA and Net per tonne for every good that leaves a route" accent="green">
          {goods.length ? <ProductsTable rows={goods} /> : <p className="text-sm text-ink-soft">No finished product has a quantity yet.</p>}
        </ChartCard>
        <ChartCard title="Emissions reports" subtitle="Status and open warnings" accent="orange">
          <div className="divide-y divide-line" data-testid="dash-run-list">
            {rows.map((r) => (
              <Link key={r.run.id} to={`/cbam/runs/${r.run.id}`} className="flex items-center gap-3 py-3 first:pt-0 hover:bg-gray-50">
                <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{r.run.route_name || r.run.name}</div>
                  <div className="text-[11px] text-ink-soft">{r.run.name} · {r.run.verification_status}</div></div>
                <Badge tone={statusTone(r.run.status)}>{r.run.status}</Badge>
              </Link>
            ))}
          </div>
          <p className="mt-auto pt-4 text-sm text-ink-soft" data-testid="dash-warnings">{warnings ? <><AlertTriangle size={14} className="mr-1 inline text-amber-600" />{warnings} warning(s) in the calculation</> : "No calculation warnings"}</p>
        </ChartCard>
      </div>

      <ChartCard title="Supplier data requests" subtitle="Requests you sent, by stage" accent="blue">
        {requests.length ? <Funnel requests={requests} /> : <p className="text-sm text-ink-soft">No supplier requests yet.</p>}
        <Link to="/cbam/suppliers" className="mt-auto pt-4 text-sm font-medium text-brand hover:underline">Open supplier requests →</Link>
      </ChartCard>
    </div>,
  );
}
