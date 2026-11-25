import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { formatNumber } from '../../services/numberFormat';

const RENEWABLE = '#489672';
const NON_RENEWABLE = '#D2783C';

/** `renewable` and `nonRenewable` are joules; values are shown in the given {unit, divisor}. */
export default function RenewableDonut({ renewable, nonRenewable, unit }) {
  const total = renewable + nonRenewable;
  const parts = [
    { name: 'Renewable', value: renewable, color: RENEWABLE },
    { name: 'Non-renewable', value: nonRenewable, color: NON_RENEWABLE },
  ];
  return (
    <div className="flex flex-1 flex-col justify-center" data-testid="renewable-donut">
      <div className="relative">
        <ResponsiveContainer width="100%" height={250}>
          <PieChart>
            <Pie data={parts} dataKey="value" innerRadius={72} outerRadius={108} startAngle={90} endAngle={-270} stroke="#fff" strokeWidth={3}>
              {parts.map((p) => <Cell key={p.name} fill={p.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] font-medium uppercase tracking-[0.15em] text-stone-400">Renewable</span>
          <span className="text-2xl font-bold tabular-nums text-stone-900" data-testid="renewable-donut-pct">{formatNumber(total > 0 ? (renewable / total) * 100 : 0, 1)}%</span>
        </div>
      </div>
      <ul className="mt-2 space-y-2">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
            <span className="flex-1 text-stone-700">{p.name}</span>
            <span className="text-xs tabular-nums text-stone-500">{formatNumber(p.value / unit.divisor)} {unit.unit}</span>
            <span className="w-14 text-right font-bold tabular-nums text-stone-900">{formatNumber(total > 0 ? (p.value / total) * 100 : 0, 1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
