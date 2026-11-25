import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { SOURCE_COLORS } from './waterColors';

const scaled = (kl) => { const u = pickVolumeUnit(kl); return `${formatNumber(inUnit(kl, u))} ${u.unit}`; };

/** `sources` is [{name, value}] in kilolitres; each figure is auto-scaled to its own unit. */
export default function WaterSourceDonut({ sources }) {
  const total = sources.reduce((s, x) => s + x.value, 0);
  const totalUnit = pickVolumeUnit(total);
  return (
    <div className="flex flex-1 flex-col justify-center" data-testid="water-source-donut">
      <div className="relative">
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={sources} dataKey="value" nameKey="name" innerRadius={66} outerRadius={100} paddingAngle={2} stroke="#fff" strokeWidth={3}>
              {sources.map((s, i) => <Cell key={s.name} fill={SOURCE_COLORS[i % SOURCE_COLORS.length]} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] font-medium uppercase tracking-[0.15em] text-stone-400">Withdrawn</span>
          <span className="text-2xl font-bold tabular-nums text-stone-900" data-testid="water-source-total">{formatNumber(inUnit(total, totalUnit))}</span>
          <span className="text-xs text-stone-400">{totalUnit.unit} total</span>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {sources.map((s, i) => (
          <li key={s.name} className="flex items-center gap-2 text-sm" data-testid={`water-source-row-${i}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: SOURCE_COLORS[i % SOURCE_COLORS.length] }} />
            <span className="flex-1 text-stone-700">{s.name}</span>
            <span className="text-xs tabular-nums text-stone-500">{scaled(s.value)}</span>
            <span className="w-14 text-right font-bold tabular-nums text-stone-900">{formatNumber(total > 0 ? (s.value / total) * 100 : 0, 1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
