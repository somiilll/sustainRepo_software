import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Factory, Info, Plug, Zap } from "lucide-react";
import { fmt } from "../api";
import { DashboardFrame, useDashboard } from "../dashboard";
import { groupGoods, useRunRows } from "../runData";
import { Badge, ChartCard, Empty, ErrorNote, KpiCard, Loading } from "../../ui";

const DIRECT = "#1e3a8a", INDIRECT = "#60a5fa";
const tip = (v, n) => [`${fmt.n(v, 0)} tCO₂e`, n];
const fmtCn = (c) => String(c ?? "").replace(/\D/g, "").replace(/^(\d{4})(\d{2})(\d{2})$/, "$1 $2 $3");

export default function EmissionsSplit() {
  const d = useDashboard();
  const { q, goods } = useRunRows(d.year);
  const frame = (body) => <DashboardFrame title="CBAM · Direct vs Indirect emissions" d={d} hideFilters subtitle={`Finished products of your CBAM runs, reporting year ${d.year}`}>{body}</DashboardFrame>;
  if (q.isLoading) return frame(<Loading />);
  if (q.error) return frame(<div className="p-6"><ErrorNote error={q.error} /></div>);
  if (!goods.length) return frame(<div className="p-6"><Empty icon={<Factory size={22} />} title={`No finished products for ${d.year}`} body="Enter quantities in a CBAM Run to see its emissions here." /></div>);

  const rows = groupGoods(goods, (g) => g.cn).map((r) => ({ ...r, cn: fmtCn(r.key), Direct: Math.round(r.direct), Indirect: Math.round(r.indirect) }));
  const direct = rows.reduce((a, r) => a + r.direct, 0), indirect = rows.reduce((a, r) => a + r.indirect, 0);
  const maxSee = Math.max(...rows.map((r) => r.see), 0.01);

  return frame(
    <div className="space-y-5 p-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Direct emissions" value={fmt.n(direct, 0)} unit="tCO₂e" icon={<Factory size={18} />} accent="blue" delta={<>{fmt.pct(direct / ((direct + indirect) || 1))} of embedded emissions</>} />
        <KpiCard label="Indirect emissions" value={fmt.n(indirect, 0)} unit="tCO₂e" icon={<Zap size={18} />} accent="teal" delta={<>Electricity used by the processes</>} />
        <KpiCard label="Indirect share" value={fmt.pct(indirect / ((direct + indirect) || 1))} icon={<Plug size={18} />} accent="purple" delta={<>of embedded emissions</>} />
        <KpiCard label="CN codes" value={rows.length} icon={<Info size={18} />} accent="amber" delta={<>{fmt.n(rows.reduce((a, r) => a + r.quantity, 0), 0)} t of finished products</>} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <ChartCard title="Direct vs indirect by CN code" subtitle="Embedded emissions of the finished products, tCO₂e" accent="blue">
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
        <ChartCard title="Which indirect emissions count?" subtitle="Reg. 2023/956 Annex II and the methodology rules" accent="teal">
          <ul className="space-y-3 text-[13px]">
            <li className="flex gap-2"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: INDIRECT }} /><span><b>Cement and fertilisers:</b> direct + indirect (electricity consumed × grid or supplier factor).</span></li>
            <li className="flex gap-2"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: DIRECT }} /><span><b>Iron & steel, aluminium, hydrogen</b> (Annex II): direct only. Their indirect emissions are still reported.</span></li>
            <li className="flex gap-2"><Info size={14} className="mt-0.5 shrink-0 text-ink-soft" /><span><b>Precursors:</b> a precursor's indirect emissions count only if the precursor itself is not an Annex II good.</span></li>
          </ul>
        </ChartCard>
      </div>

      <ChartCard title="Intensity by CN code" subtitle="Specific embedded emissions per tonne, with free allocation (SEFA) and Net" accent="purple"
        right={<div className="flex gap-3 text-[11px] text-ink-soft"><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: DIRECT }} />Direct / t</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: INDIRECT }} />Indirect / t</span></div>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]" data-testid="intensity-table">
            <thead><tr className="text-left"><th className="th">CN code</th><th className="th w-[34%]">tCO₂e per tonne</th><th className="th text-right">SEE dir</th><th className="th text-right">SEE ind</th>
              <th className="th text-right">SEFA</th><th className="th text-right">Net</th><th className="th text-right">Embedded</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="td"><div className="font-medium">{r.cn}</div><div className="text-xs text-ink-soft">{r.names}</div></td>
                  <td className="td"><div className="flex h-3 overflow-hidden rounded-full bg-gray-100" style={{ width: `${(r.see / maxSee) * 100}%` }}>
                    <div style={{ width: `${(r.seeDirect / (r.see || 1)) * 100}%`, background: DIRECT }} /><div style={{ width: `${(r.seeIndirect / (r.see || 1)) * 100}%`, background: INDIRECT }} /></div></td>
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
