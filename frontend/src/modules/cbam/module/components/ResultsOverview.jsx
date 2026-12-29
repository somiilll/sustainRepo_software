import { Cloud, Flame, Layers, Plug, Waves } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt } from "../api";
import { ChartCard, KpiCard } from "../../ui";
import { fmtCn } from "./CnSelect";
import { Chip } from "./ResultsBits";
import { compactT, goodsRows, processRows, totals } from "./resultsOverviewUtils";

const Th = ({ children, right }) => <th className={`th ${right ? "text-right" : ""}`}>{children}</th>;
const Num = ({ v, d = 3, bold, none }) => <td className={`td text-right tabular-nums ${bold ? "font-semibold" : ""}`}>{none ? "–" : fmt.n(v, d)}</td>;

function ProcessChart({ rows }) {
  const data = [...rows].sort((a, b) => b.total - a.total).slice(0, 5).map((r) => ({ name: r.name, Direct: Math.round(r.direct), Indirect: Math.round(r.indirect) }));
  return (
    <ChartCard title="Emissions by process" subtitle="Top 5 processes" accent="slate">
      <ResponsiveContainer width="100%" height={Math.max(180, data.length * 52 + 50)}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
          <CartesianGrid strokeDasharray="4 4" horizontal={false} stroke="#e5e7eb" />
          <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(v) => fmt.n(v, 0)} />
          <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 12, fill: "#334155" }} />
          <Tooltip formatter={(v) => `${fmt.n(v, 0)} tCO₂e`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Direct" stackId="a" fill="#5b8def" />
          <Bar dataKey="Indirect" stackId="a" fill="#b9d3fb" radius={[0, 6, 6, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function ProcessTable({ rows }) {
  return (
    <ChartCard title="Compare processes" accent="green">
      <table className="w-full" data-testid="overview-process-table">
        <thead><tr><Th>Process</Th><Th right>Direct (tCO₂e)</Th><Th right>Indirect (tCO₂e)</Th><Th>Share of total</Th><Th right>SEE direct</Th><Th right>SEE indirect</Th><Th right>SEE total</Th><Th right>SEFA</Th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} data-testid={`overview-process-${r.id}`}>
              <td className="td font-medium">{r.name}{i === 0 && r.total > 0 && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700" data-testid="overview-top-emitter">Highest</span>}</td>
              <Num v={r.direct} d={0} /><Num v={r.indirect} d={0} />
              <td className="td"><div className="flex items-center gap-2"><div className="h-1.5 w-24 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-slate-600" style={{ width: `${Math.round(r.share * 100)}%` }} /></div><span className="text-xs tabular-nums text-slate-500">{fmt.n(r.share * 100, 1)}%</span></div></td>
              <Num v={r.seeDirect} none={r.bubbled} /><Num v={r.seeIndirect} none={r.bubbled} /><Num v={r.see} bold none={r.bubbled} />
              <td className="td text-right tabular-nums">{r.bubbled ? "–" : r.incomplete ? <span className="text-amber-700">Incomplete</span> : fmt.n(r.sefa, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ChartCard>
  );
}

function GoodsTable({ rows }) {
  return (
    <ChartCard title="Finished products leaving the route" accent="teal">
      {!rows.length ? <p className="text-sm text-slate-500" data-testid="overview-goods-empty">No product leaves this route yet, or its quantity is missing.</p> : (
        <table className="w-full" data-testid="overview-goods-table">
          <thead><tr><Th>Product</Th><Th>CN code</Th><Th right>Quantity (t)</Th><Th right>SEE direct</Th><Th right>SEE indirect</Th><Th right>SEE total</Th><Th right>SEFA</Th><Th right>Net (SEE − SEFA)</Th><Th right>Embedded (tCO₂e)</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-testid={`overview-good-${r.id}`}>
                <td className="td font-medium">{r.name}<span className="block text-xs font-normal text-slate-500">made in {r.process}</span></td>
                <td className="td tabular-nums">{fmtCn(r.cn)}</td><Num v={r.quantity} d={0} /><Num v={r.seeDirect} /><Num v={r.seeIndirect} /><Num v={r.see} bold /><Num v={r.sefa} />
                <td className="td text-right" data-testid={`overview-good-net-${r.id}`}><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${r.see - r.sefa > 0 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`} title={r.see - r.sefa > 0 ? "Emissions are above free allocation. Certificates are due." : "Free allocation covers the emissions."}>{fmt.n(r.see - r.sefa, 3)}</span></td>
                <Num v={r.embedded} d={0} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ChartCard>
  );
}

/** All processes side by side, and the overall figures of the goods that leave the route. */
export function ResultsOverview({ inst }) {
  const processes = processRows(inst.results);
  const goods = goodsRows(inst);
  const t = totals(processes, goods);
  if (!processes.length) return <p className="text-sm text-slate-500" data-testid="overview-empty">No process has a result yet. Fill in the Activity Data first.</p>;
  return (
    <div className="space-y-3" data-testid="results-overview">
      <div className="grid grid-cols-5 gap-3">
        <KpiCard label="Total direct" value={compactT(t.direct)} unit="tCO₂e" icon={<Flame size={18} />} accent="slate" delta={<Chip tone="slate">{fmt.n(t.direct, 0)} tCO₂e</Chip>} />
        <KpiCard label="Total indirect" value={compactT(t.indirect)} unit="tCO₂e" icon={<Plug size={18} />} accent="amber" delta={<Chip tone="amber">{fmt.n(t.indirect, 0)} tCO₂e in SEE</Chip>} />
        <KpiCard label="SEE direct" value={fmt.n(t.seeDirect, 3)} unit="tCO₂e/t" icon={<Cloud size={18} />} accent="green" delta="Average of products leaving" />
        <KpiCard label="SEE indirect" value={fmt.n(t.seeIndirect, 3)} unit="tCO₂e/t" icon={<Layers size={18} />} accent="purple" delta="Average of products leaving" />
        <KpiCard label="SEFA" value={fmt.n(t.sefa, 3)} unit="tCO₂e/t" icon={<Waves size={18} />} accent="teal" delta={`${fmt.n(t.tonnes, 0)} t leaving the route`} />
      </div>
      <ProcessChart rows={processes} />
      <ProcessTable rows={processes} />
      <GoodsTable rows={goods} />
    </div>
  );
}
