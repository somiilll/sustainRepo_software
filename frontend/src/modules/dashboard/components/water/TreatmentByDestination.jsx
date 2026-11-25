import React from 'react';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { sourceColor, WATER_COLORS } from './waterColors';

const GOOD_SHARE = 75;

/** `destinations` is [{name, treated, untreated}] in kilolitres; bar length is relative to the largest destination. */
export default function TreatmentByDestination({ destinations }) {
  const max = Math.max(...destinations.map((d) => d.treated + d.untreated), 0) || 1;
  return (
    <div data-testid="treatment-by-destination">
      <div className="mb-3 flex gap-4 text-xs text-stone-600">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: WATER_COLORS.treated }} />Treated</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: WATER_COLORS.untreated }} />Not treated</span>
      </div>
      <ul className="space-y-3">
        {destinations.map((d, i) => {
          const total = d.treated + d.untreated;
          const share = total > 0 ? (d.treated / total) * 100 : 0;
          const unit = pickVolumeUnit(total);
          const good = share >= GOOD_SHARE;
          return (
            <li key={d.name} className="rounded-xl border border-stone-100 bg-white px-3.5 py-3" data-testid={`treatment-row-${i}`}>
              <div className="mb-2 flex items-center gap-2 text-sm">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: sourceColor(d.name, i) }} />
                <span className="flex-1 font-medium text-stone-800">{d.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${good ? 'bg-sky-50 text-sky-700' : 'bg-red-50 text-red-600'}`}>{formatNumber(share, 0)}% treated</span>
                <span className="tabular-nums"><span className="font-bold text-stone-900">{formatNumber(inUnit(total, unit))}</span><span className="ml-1 text-xs text-stone-400">{unit.unit}</span></span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-stone-100" style={{ width: `${Math.max((total / max) * 100, 2)}%` }}>
                <div style={{ width: `${share}%`, backgroundColor: WATER_COLORS.treated }} />
                <div style={{ width: `${100 - share}%`, backgroundColor: WATER_COLORS.untreated }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[11px] text-stone-400">Bar length is scaled to the largest destination.</p>
    </div>
  );
}
