import React from 'react';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { SOURCE_COLORS } from './waterColors';

/** `destinations` is [{name, value}] in kilolitres; bars are relative to the largest destination. */
export default function DischargeDestinations({ destinations }) {
  const total = destinations.reduce((s, x) => s + x.value, 0);
  const max = Math.max(...destinations.map((d) => d.value), 0) || 1;
  return (
    <ul className="space-y-4 py-1" data-testid="discharge-destinations">
      {destinations.map((d, i) => {
        const unit = pickVolumeUnit(d.value);
        const color = SOURCE_COLORS[i % SOURCE_COLORS.length];
        return (
          <li key={d.name} data-testid={`discharge-row-${i}`}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="flex items-center gap-2 text-stone-700"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />{d.name}</span>
              <span className="tabular-nums">
                <span className="font-bold text-stone-900">{formatNumber(inUnit(d.value, unit))}</span>
                <span className="ml-1 text-xs text-stone-400">{unit.unit}</span>
                <span className="ml-3 text-xs text-stone-500">{formatNumber(total > 0 ? (d.value / total) * 100 : 0, 1)}%</span>
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-stone-100">
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max((d.value / max) * 100, 1.5)}%`, backgroundColor: color }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
