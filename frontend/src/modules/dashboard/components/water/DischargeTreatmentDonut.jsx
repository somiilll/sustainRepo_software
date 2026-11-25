import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { WATER_COLORS } from './waterColors';

const scaled = (kl) => { const u = pickVolumeUnit(kl); return `${formatNumber(inUnit(kl, u))} ${u.unit}`; };

/** Volumes in kilolitres. `byDestination` is [{name, treated, untreated}] and may be empty. */
export default function DischargeTreatmentDonut({ treated, untreated, byDestination }) {
  const total = treated + untreated;
  const parts = [
    { name: 'Treated before discharge', value: treated, color: WATER_COLORS.treated },
    { name: 'Not treated', value: untreated, color: WATER_COLORS.untreated },
  ];
  const worst = [...byDestination].sort((a, b) => b.untreated - a.untreated)[0];
  const totalUnit = pickVolumeUnit(total);
  return (
    <div className="flex flex-1 flex-col" data-testid="discharge-treatment">
      <div className="relative">
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={parts} dataKey="value" innerRadius={66} outerRadius={100} startAngle={90} endAngle={-270} stroke="#fff" strokeWidth={3}>
              {parts.map((p) => <Cell key={p.name} fill={p.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] font-medium uppercase tracking-[0.15em] text-stone-400">Treated</span>
          <span className="text-2xl font-bold tabular-nums text-stone-900" data-testid="discharge-treated-pct">{formatNumber(total > 0 ? (treated / total) * 100 : 0, 1)}%</span>
          <span className="text-xs text-stone-400">of {formatNumber(inUnit(total, totalUnit))} {totalUnit.unit}</span>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: p.color }} />
            <span className="flex-1 text-stone-700">{p.name}</span>
            <span className="text-xs tabular-nums text-stone-500">{scaled(p.value)}</span>
            <span className="w-14 text-right font-bold tabular-nums text-stone-900">{formatNumber(total > 0 ? (p.value / total) * 100 : 0, 1)}%</span>
          </li>
        ))}
      </ul>
      {untreated > 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-red-100 bg-red-50 px-3 py-2.5 text-xs text-red-700" data-testid="discharge-untreated-alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{scaled(untreated)} is discharged without treatment.{worst?.untreated > 0 ? ` ${worst.name} takes the most (${scaled(worst.untreated)}).` : ''}</span>
        </p>
      )}
    </div>
  );
}
