import React from 'react';
import { formatNumber } from '../../services/numberFormat';

const BAR_SHADES = ['#E48A2B', '#E99A47', '#EEAE68', '#F2C48E', '#F5D7B3', '#F8E5CC'];
const LOLLIPOP = '#D2544E';
const share = (value, total) => (total > 0 ? (value / total) * 100 : 0);

/** Vertical bars with the count above and the share below each label. `types` is [{name, value}]. */
export function InternalComplaintTypes({ types }) {
  const total = types.reduce((s, t) => s + t.value, 0);
  const max = Math.max(...types.map((t) => t.value), 0) || 1;
  return (
    <div className="flex min-h-[260px] flex-1 items-stretch gap-3 pt-2" data-testid="internal-complaint-types">
      {types.map((t, i) => (
        <div key={t.name} className="flex flex-1 flex-col text-center" data-testid={`internal-type-${i}`}>
          <div className="relative flex-1">
            <div className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[44px] flex-col items-center transition-all duration-700" style={{ height: `${Math.max((t.value / max) * 92, 4)}%` }}>
              <span className="mb-1 text-xs font-bold tabular-nums text-stone-800">{t.value}</span>
              <div className="w-full flex-1 rounded-t-md" style={{ backgroundColor: BAR_SHADES[i % BAR_SHADES.length] }} />
            </div>
          </div>
          <span className="mt-2 min-h-[28px] text-[11px] leading-tight text-stone-600">{t.name}</span>
          <span className="text-[10px] text-stone-400">{formatNumber(share(t.value, total), 0)}%</span>
        </div>
      ))}
    </div>
  );
}

/** Lollipop rows: a line to a dot, count on the right. `types` is [{name, value}]. */
export function CustomerComplaintTypes({ types }) {
  const max = Math.max(...types.map((t) => t.value), 0) || 1;
  return (
    <ul className="flex min-h-[260px] flex-1 flex-col justify-between py-1" data-testid="customer-complaint-types">
      {types.map((t, i) => (
        <li key={t.name} className="grid grid-cols-[minmax(0,9rem)_1fr_2rem] items-center gap-3 text-xs" data-testid={`customer-type-${i}`}>
          <span className="text-stone-600">{t.name}</span>
          <span className="relative h-3">
            <span className="absolute left-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full" style={{ width: `${(t.value / max) * 100}%`, backgroundColor: LOLLIPOP }} />
            <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white" style={{ left: `${(t.value / max) * 100}%`, borderColor: LOLLIPOP }} />
          </span>
          <span className="text-right font-bold tabular-nums text-stone-800">{t.value}</span>
        </li>
      ))}
    </ul>
  );
}
