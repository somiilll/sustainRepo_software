import React from 'react';
import { ArrowDownToLine, Droplets, ArrowUpFromLine, Recycle } from 'lucide-react';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { WATER_COLORS } from './waterColors';

const pct = (value, total) => (total > 0 ? (value / total) * 100 : 0);

function FlowRow({ icon: Icon, color, label, value, share, testId }) {
  const unit = pickVolumeUnit(value);
  return (
    <div className="rounded-xl border border-stone-200/70 bg-white p-3.5 shadow-sm" data-testid={testId}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${color}1f`, color }}><Icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-stone-800">{label}</p>
          <p className="text-xs text-stone-400">{formatNumber(share, 1)}% of withdrawal</p>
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

/** All volumes in kilolitres; each is auto-scaled to its own unit and shown as a share of withdrawal. */
export default function WaterFlowOverview({ withdrawn, consumed, discharged, recycled }) {
  if (!(withdrawn > 0)) return <div className="flex h-48 items-center justify-center text-xs text-stone-400">No water flow data</div>;
  const rows = [
    { id: 'withdrawn', icon: ArrowDownToLine, color: WATER_COLORS.withdrawn, label: 'Withdrawn', value: withdrawn },
    { id: 'consumed', icon: Droplets, color: WATER_COLORS.consumed, label: 'Consumed', value: consumed },
    { id: 'discharged', icon: ArrowUpFromLine, color: WATER_COLORS.discharged, label: 'Discharged', value: discharged },
    { id: 'recycled', icon: Recycle, color: WATER_COLORS.recycled, label: 'Total Water recycled', value: recycled },
  ];
  return (
    <div className="space-y-3" data-testid="water-flow">
      {rows.map((r) => <FlowRow key={r.id} {...r} share={pct(r.value, withdrawn)} testId={`water-flow-${r.id}`} />)}
    </div>
  );
}
