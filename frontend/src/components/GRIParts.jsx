import React from 'react';
import { Check, Plus, Zap } from 'lucide-react';

export const STATUS_ACCENT = { omitted: '#ea580c', complete: '#059669', partial: '#f59e0b', none: '#d6d3d1' };

export function MiniRing({ percent, color, size = 30, testId }) {
  const radius = (size - 5) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} data-testid={testId}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e7e5e4" strokeWidth="3" />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round"
                strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(percent, 100) / 100)}
                style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.16, 1, 0.3, 1), stroke 300ms' }} />
      </svg>
      {percent >= 100 && <Check className="absolute h-3 w-3" style={{ color }} strokeWidth={3} />}
    </span>
  );
}

export function LiveValueBlock({ text, testId, sources }) {
  const label = sources?.length ? sources.join(' · ') : 'Linked data';
  return (
    <div className="rounded-lg border border-emerald-200/80 bg-gradient-to-r from-emerald-50/80 to-teal-50/40 p-3 min-h-[60px]" data-testid={testId}>
      <span className="mb-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-100/80 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
            title={label} data-testid={`${testId}-source`}>
        <Zap className="h-3 w-3 shrink-0" /><span className="truncate">Live calculated · {label}</span>
      </span>
      <p className="text-sm text-stone-800 whitespace-pre-wrap">{text}</p>
    </div>
  );
}

export function AddResponseButton({ onClick, testId }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-stone-300 bg-white/60 px-3 py-3 text-sm font-medium text-stone-500 transition-colors duration-200 hover:border-emerald-400 hover:bg-emerald-50/50 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 active:scale-[0.99]">
      <Plus className="h-4 w-4" /> Add response
    </button>
  );
}
