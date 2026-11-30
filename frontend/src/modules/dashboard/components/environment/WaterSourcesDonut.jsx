import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { sourceColor } from '../water/waterColors';
import { sentenceCase } from './environmentSummary';

/** `sources` is [{name, value}] in kilolitres, shown as a donut with a divided legend list. */
export default function WaterSourcesDonut({ sources }) {
  const total = sources.reduce((s, x) => s + x.value, 0);
  const unit = pickVolumeUnit(total);
  return (
    <div className="flex flex-1 flex-col" data-testid="env-water-sources">
      <div className="relative">
        <ResponsiveContainer width="100%" height={210}>
          <PieChart>
            <Pie data={sources} dataKey="value" nameKey="name" innerRadius={62} outerRadius={96} paddingAngle={1} stroke="#fff" strokeWidth={3}>
              {sources.map((s, i) => <Cell key={s.name} fill={sourceColor(s.name, i)} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] font-medium uppercase tracking-[0.15em] text-stone-400">Listed sources</span>
          <span className="text-2xl font-bold tabular-nums text-stone-900" data-testid="env-water-sources-total">{formatNumber(inUnit(total, unit))}</span>
          <span className="text-xs text-stone-400">{unit.unit}</span>
        </div>
      </div>
      <ul className="mt-3 flex flex-1 flex-col justify-between divide-y divide-stone-100">
        {sources.map((s, i) => (
          <li key={s.name} className="flex flex-1 items-center gap-3 py-2 text-sm" data-testid={`env-water-source-row-${i}`}>
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: sourceColor(s.name, i) }} />
            <span className="flex-1 text-stone-700">{sentenceCase(s.name)}</span>
            <span className="text-xs tabular-nums text-stone-500">{formatNumber(inUnit(s.value, unit))} {unit.unit}</span>
            <span className="w-14 text-right font-bold tabular-nums text-stone-900">{formatNumber(total > 0 ? (s.value / total) * 100 : 0, 1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
