import React from 'react';

/** Label + value on one line, a bar below, and an optional caption. `pct` (0-100) sets the bar width. */
export default function ProgressRow({ color, label, value, unit, pct, caption, testId }) {
  return (
    <div data-testid={testId}>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 text-stone-700"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />{label}</span>
        <span className="tabular-nums"><span className="font-bold text-stone-900">{value}</span><span className="ml-1 text-xs text-stone-400">{unit}</span></span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(Math.max(pct, pct > 0 ? 2 : 0), 100)}%`, backgroundColor: color }} />
      </div>
      {caption && <p className="mt-1.5 text-[11px] text-stone-400">{caption}</p>}
    </div>
  );
}
