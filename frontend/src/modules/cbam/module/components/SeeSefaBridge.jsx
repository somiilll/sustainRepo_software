import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, Trace } from "../../ui";
import { fmt } from "../api";

const SEE_COLORS = ["#0f766e", "#14b8a6", "#5eead4", "#99f6e4"];
const SEFA_COLORS = ["#f59e0b", "#fbbf24", "#fcd34d", "#fde68a"];
const stepValue = (steps, start) => (steps ?? []).find((s) => s.label.startsWith(start))?.value ?? 0;
const short = (n) => (n.length > 16 ? `${n.slice(0, 15)}…` : n);

/** The parts of SEE and of SEFA, each in tCO2e per tonne, in the order they are added. */
export function bridgeParts(p) {
  const al = p.activity_level_t || 1;
  const precs = p.precursors ?? [];
  const indTotal = stepValue(p.see_steps, "Precursors indirect") / al;
  const indWeight = precs.reduce((a, x) => a + x.mass_t * (x.see_indirect_used || 0), 0);
  const see = [
    { name: "Process direct", v: stepValue(p.see_steps, "Attributed direct") / al, color: "#5b8def" },
    { name: "Process indirect", v: stepValue(p.see_steps, "Attributed indirect") / al, color: "#b9d3fb" },
    ...precs.map((x, i) => ({ name: x.name, color: SEE_COLORS[i % SEE_COLORS.length],
      v: (x.mass_t * (x.see_direct_used || 0)) / al + (indWeight ? (indTotal * x.mass_t * (x.see_indirect_used || 0)) / indWeight : 0) })),
  ];
  const sefa = [
    { name: "Free allocation of the process", v: stepValue(p.sefa_steps, "Process SFA"), color: "#d97706" },
    ...precs.map((x, i) => ({ name: x.name, color: SEFA_COLORS[i % SEFA_COLORS.length], v: ((x.mass_t || 0) / al) * (x.sefa_used || 0) })),
  ];
  return { see: see.filter((s) => s.v > 1e-6), sefa: sefa.filter((s) => s.v > 1e-6) };
}

function Bridge({ parts, total, totalLabel, totalColor, tid }) {
  let acc = 0;
  const data = [...parts.map((s) => { const row = { name: short(s.name), full: s.name, base: acc, value: s.v, color: s.color }; acc += s.v; return row; }),
    { name: totalLabel, full: totalLabel, base: 0, value: total, color: totalColor }];
  return (
    <div className="h-[200px]" data-testid={tid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb" />
          <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} interval={0} tickLine={false} />
          <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} width={34} />
          <Tooltip formatter={(v) => `${fmt.n(v, 3)} tCO₂e/t`} labelFormatter={(_, pl) => pl?.[0]?.payload?.full} />
          <Bar dataKey="base" stackId="a" fill="transparent" isAnimationActive={false} />
          <Bar dataKey="value" stackId="a" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((d) => <Cell key={d.full} fill={d.color} />)}
            <LabelList dataKey="value" position="top" formatter={(v) => fmt.n(v, 3)} style={{ fontSize: 10, fill: "#334155" }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SeeSefaCards({ p }) {
  const { see, sefa } = bridgeParts(p);
  return (
    <div className="grid items-stretch gap-3 lg:grid-cols-2" data-testid="buildup-cards">
      <ChartCard title="SEE build-up" subtitle={`Embedded emissions · ${fmt.n(p.see, 3)} tCO₂e/t`} accent="green" className="h-full">
        <Bridge parts={see} total={p.see} totalLabel="SEE" totalColor="#334155" tid="buildup-see-chart" />
        <div className="mt-3 border-t border-line pt-3" data-testid="buildup-see-steps"><Trace steps={p.see_steps ?? []} formulas={false} /></div>
      </ChartCard>
      <ChartCard title="SEFA build-up" subtitle={`Free allocation · ${fmt.n(p.sefa, 3)} tCO₂e/t`} accent="amber" className="h-full">
        <Bridge parts={sefa} total={p.sefa} totalLabel="SEFA" totalColor="#334155" tid="buildup-sefa-chart" />
        <div className="mt-3 border-t border-line pt-3" data-testid="buildup-sefa-steps"><Trace steps={p.sefa_steps ?? []} formulas={false} /></div>
      </ChartCard>
    </div>
  );
}
