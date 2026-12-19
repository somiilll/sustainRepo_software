import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Factory, Info, Plug, Zap } from "lucide-react";
import { fmt } from "../api";
import { DashboardFrame, useDashboard } from "../dashboard";
import { groupGoods, useRunRows } from "../runData";
import { Badge, ChartCard, Empty, ErrorNote, KpiCard, Loading } from "../../ui";

const DIRECT = "#5b8def", INDIRECT = "#b9d3fb";
const tip = (v, n) => [`${fmt.n(v, 0)} tCO₂e`, n];
const fmtCn = (c) => String(c ?? "").replace(/\D/g, "").replace(/^(\d{4})(\d{2})(\d{2})$/, "$1 $2 $3");

export default function EmissionsSplit() {
  const d = useDashboard();
  const { q, goods } = useRunRows(d.year);
  const frame = (body) => <DashboardFrame title="CBAM · Direct vs Indirect emissions" d={d} hideFilters subtitle={`Finished products of your emissions reports, reporting year ${d.year}`}>{body}</DashboardFrame>;
  if (q.isLoading) return frame(<Loading />);
  if (q.error) return frame(<div className="p-6"><ErrorNote error={q.error} /></div>);
  if (!goods.length) return frame(<div className="p-6"><Empty icon={<Factory size={22} />} title={`No finished products for ${d.year}`} body="Enter quantities in a Emissions Report to see its emissions here." /></div>);

  const rows = groupGoods(goods, (g) => g.cn).map((r) => ({ ...r, cn: fmtCn(r.key), Direct: Math.round(r.direct), Indirect: Math.round(r.indirect) }));
  const direct = rows.reduce((a, r) => a + r.direct, 0), indirect = rows.reduce((a, r) => a + r.indirect, 0);
  const scale = Math.max(...rows.map((r) => Math.max(r.see, r.sefa)), 0.01) * 1.1;

  return frame(
    <div className="space-y-5 p-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Direct emissions" value={fmt.n(direct, 0)} unit="tCO₂e" icon={<Factory size={18} />} accent="blue" delta={<>{fmt.pct(direct / ((direct + indirect) || 1))} of embedded emissions</>} />
        <KpiCard label="Indirect emissions" value={fmt.n(indirect, 0)} unit="tCO₂e" icon={<Zap size={18} />} accent="teal" delta={<>Electricity used by the processes</>} />
        <KpiCard label="Indirect share" value={fmt.pct(indirect / ((direct + indirect) || 1))} icon={<Plug size={18} />} accent="purple" delta={<>of embedded emissions</>} />
        <KpiCard label="CN codes" value={rows.length} icon={<Info size={18} />} accent="amber" delta={<>{fmt.n(rows.reduce((a, r) => a + r.quantity, 0), 0)} t of finished products</>} />
      </div>

      <div>
        <ChartCard title="Direct vs indirect by CN code" subtitle="Embedded emissions of the finished products, tCO₂e" accent="blue"
          right={<span className="group relative"><Info size={16} className="cursor-help text-ink-soft" data-testid="indirect-info" /><span className="invisible absolute right-0 top-6 z-20 w-80 rounded-xl border border-line bg-white p-3 text-xs leading-relaxed text-ink opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100">
            <b>Which indirect emissions count?</b><br />Cement and fertilisers: direct + indirect. Iron & steel, aluminium and hydrogen: direct only, but indirect is still reported. A precursor's indirect emissions count only if it is not an Annex II good.</span></span>}>
          <div className="h-[300px]" data-testid="split-by-cn">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="cn" tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} />
                <YAxis tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} width={64} tickFormatter={(v) => fmt.n(v, 0)} />
                <Tooltip formatter={tip} cursor={{ fill: "#f1f5f9" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Direct" stackId="a" fill={DIRECT} isAnimationActive={false} />
                <Bar dataKey="Indirect" stackId="a" fill={INDIRECT} radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

      </div>

      <ChartCard title="Intensity by CN code" subtitle="Specific embedded emissions per tonne, with free allocation (SEFA) and Net" accent="purple"
        right={<div className="flex gap-3 text-[11px] text-ink-soft"><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: DIRECT }} />Direct / t</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: INDIRECT }} />Indirect / t</span><span className="flex items-center gap-1"><span className="h-3 w-0.5 bg-red-500" />SEFA</span></div>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]" data-testid="intensity-table">
            <thead><tr className="text-left"><th className="th">CN code</th><th className="th w-[38%]">SEE vs SEFA (tCO₂e per tonne)</th><th className="th text-right">SEE dir</th><th className="th text-right">SEE ind</th>
              <th className="th text-right">SEFA</th><th className="th text-right">Net</th><th className="th text-right">Embedded</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="td"><div className="font-medium">{r.cn}</div><div className="text-xs text-ink-soft">{r.names}</div></td>
                  <td className="td" data-testid={`see-bar-${r.key}`}>
                    <div className="relative h-3 rounded-full bg-gray-100">
                      <div className="flex h-3 overflow-hidden rounded-full" style={{ width: `${(r.see / scale) * 100}%` }}>
                        <div style={{ width: `${(r.seeDirect / (r.see || 1)) * 100}%`, background: DIRECT }} /><div style={{ width: `${(r.seeIndirect / (r.see || 1)) * 100}%`, background: INDIRECT }} /></div>
                      <span className="absolute -top-1 h-5 w-0.5 rounded bg-red-500" style={{ left: `${(r.sefa / scale) * 100}%` }} title={`SEFA ${fmt.n(r.sefa, 3)}`} />
                    </div>
                    <div className="mt-1 text-[11px] text-ink-soft">SEE {fmt.n(r.see, 3)} · <span className="text-red-600">SEFA {fmt.n(r.sefa, 3)}</span> · {r.see > r.sefa ? `${fmt.n(r.see - r.sefa, 3)} above` : `${fmt.n(r.sefa - r.see, 3)} below`}</div></td>
                  <td className="td text-right tabular-nums">{fmt.n(r.seeDirect, 3)}</td>
                  <td className="td text-right tabular-nums">{fmt.n(r.seeIndirect, 3)}</td>
                  <td className="td text-right tabular-nums">{fmt.n(r.sefa, 3)}</td>
                  <td className="td text-right"><Badge tiny tone={r.see - r.sefa > 0 ? "red" : "green"}>{fmt.n(r.see - r.sefa, 3)}</Badge></td>
                  <td className="td text-right font-semibold tabular-nums">{fmt.n(r.embedded, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>,
  );
}
