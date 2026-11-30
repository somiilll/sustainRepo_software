import React from 'react';
import { Trash2, Recycle, Flame, Percent } from 'lucide-react';
import { formatNumber } from '../../services/numberFormat';
import { pickMassUnit, inUnit } from '../../services/unitScale';
import { WASTE_COLORS } from './wasteColors';

const pct = (value, total) => (total > 0 ? (value / total) * 100 : 0);

function FlowRow({ icon: Icon, color, label, value, share, testId }) {
  const unit = pickMassUnit(value);
  return (
    <div className="rounded-xl border border-stone-200/70 bg-white p-3.5 shadow-sm" data-testid={testId}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${color}1f`, color }}><Icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-stone-800">{label}</p>
          <p className="text-xs text-stone-400">{formatNumber(share, 1)}% of generated</p>
        </div>
        <p className="tabular-nums" style={{ color }}>
          <span className="text-xl font-bold">{formatNumber(inUnit(value, unit))}</span>
          <span className="ml-1 text-xs text-stone-400">{unit.unit}</span>
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(Math.max(share, share > 0 ? 1.5 : 0), 100)}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

/** All masses in tonnes (MT); each is auto-scaled to its own unit. */
export default function WasteFlowOverview({ hazardous, nonHazardous }) {
  const generated = (hazardous?.generated || 0) + (nonHazardous?.generated || 0);
  const recovered = (hazardous?.recovered || 0) + (nonHazardous?.recovered || 0);
  const disposed = (hazardous?.disposed || 0) + (nonHazardous?.disposed || 0);
  if (!(generated > 0)) return <div className="flex h-48 items-center justify-center text-xs text-stone-400">No waste flow data</div>;
  const pending = Math.max(generated - recovered - disposed, 0);
  const rows = [
    { id: 'generated', icon: Trash2, color: WASTE_COLORS.generated, label: 'Waste generated', value: generated },
    { id: 'recovered', icon: Recycle, color: WASTE_COLORS.recovered, label: 'Recovered', value: recovered },
    { id: 'disposed', icon: Flame, color: WASTE_COLORS.disposed, label: 'Disposed', value: disposed },
    { id: 'pending', icon: Percent, color: WASTE_COLORS.pending, label: 'Not yet recovered or disposed', value: pending },
  ];
  return (
    <div className="space-y-3" data-testid="waste-flow">
      {rows.map((r) => <FlowRow key={r.id} {...r} share={pct(r.value, generated)} testId={`waste-flow-${r.id}`} />)}
    </div>
  );
}
