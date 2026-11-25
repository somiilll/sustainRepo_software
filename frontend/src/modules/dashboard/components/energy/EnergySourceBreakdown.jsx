import React from 'react';
import { Zap, Flame, Thermometer } from 'lucide-react';
import { formatNumber } from '../../services/numberFormat';
import { pickJouleUnit, inUnit } from '../../services/energyUnits';
import { ENERGY_SOURCES } from './energySources';

const pct = (value, total) => (total > 0 ? (value / total) * 100 : 0);

function SummaryCard({ icon: Icon, tint, title, value, share, testId }) {
  const unit = pickJouleUnit(value);
  return (
    <div className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-sm" data-testid={testId}>
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ backgroundColor: `${tint}22`, color: tint }}><Icon className="h-4 w-4" /></span>
        <span className="text-sm font-semibold text-stone-800">{title}</span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-2xl font-bold tabular-nums text-stone-900">{formatNumber(inUnit(value, unit))}</span>
        <span className="text-xs text-stone-400">{unit.unit}</span>
      </div>
      <p className="mt-2 text-xs text-stone-400">{formatNumber(share, 1)}% of total</p>
    </div>
  );
}

/** `totals` holds joules per source key; every figure is auto-scaled to its own Joule unit. */
export default function EnergySourceBreakdown({ totals }) {
  const total = ENERGY_SOURCES.reduce((sum, s) => sum + (totals[s.key] || 0), 0);
  const rows = ENERGY_SOURCES.filter((s) => totals[s.key] > 0);
  const electricity = (totals.renewable_electricity || 0) + (totals.grid_electricity || 0);
  const thermal = (totals.heating || 0) + (totals.cooling || 0) + (totals.steam || 0);
  const cards = [
    { id: 'electricity', icon: Zap, tint: '#4DA6E0', title: 'Electricity', value: electricity },
    { id: 'fuel', icon: Flame, tint: '#8B3A62', title: 'Fuel', value: totals.fuel || 0 },
    ...(thermal > 0 ? [{ id: 'thermal', icon: Thermometer, tint: '#F59E0B', title: 'Heating, Cooling & Steam', value: thermal }] : []),
  ];

  return (
    <div data-testid="energy-source-breakdown">
      <div className={`grid gap-3 ${cards.length > 2 ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>
        {cards.map((c) => (
          <SummaryCard key={c.id} icon={c.icon} tint={c.tint} title={c.title} value={c.value}
            share={pct(c.value, total)} testId={`energy-source-card-${c.id}`} />
        ))}
      </div>
      <p className="mt-5 text-xs font-medium text-stone-500">Energy mix</p>
      <div className="mt-2 flex h-4 w-full gap-[2px] overflow-hidden rounded-full" data-testid="energy-mix-bar">
        {rows.map((s) => <div key={s.key} style={{ width: `${pct(totals[s.key], total)}%`, minWidth: 3, backgroundColor: s.color }} title={s.name} />)}
      </div>
      <ul className="mt-4 space-y-2.5">
        {rows.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-sm" data-testid={`energy-mix-row-${s.key}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
            <span className="flex-1 text-stone-700">{s.name}</span>
            <span className="text-xs tabular-nums text-stone-500">{formatNumber(inUnit(totals[s.key], pickJouleUnit(totals[s.key])))} {pickJouleUnit(totals[s.key]).unit}</span>
            <span className="w-14 text-right font-bold tabular-nums text-stone-900">{formatNumber(pct(totals[s.key], total), 1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
