import React from 'react';
import { format } from 'date-fns';
import { X } from 'lucide-react';

const month = (y, m) => new Date(y, m, 1);

function buildPresets(now = new Date()) {
  const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const quarterStart = Math.floor(((now.getMonth() + 9) % 12) / 3) * 3 + 3;
  const lastQuarterStart = month(now.getFullYear(), quarterStart > now.getMonth() ? quarterStart - 6 : quarterStart - 3);
  return [
    { key: 'fy', label: 'This FY', from: month(fy, 3), to: month(fy + 1, 2) },
    { key: 'prev-fy', label: 'Previous FY', from: month(fy - 1, 3), to: month(fy, 2) },
    { key: 'quarter', label: 'Last quarter', from: lastQuarterStart, to: month(lastQuarterStart.getFullYear(), lastQuarterStart.getMonth() + 2) },
    { key: '12m', label: 'Last 12 months', from: month(now.getFullYear(), now.getMonth() - 11), to: month(now.getFullYear(), now.getMonth()) },
  ];
}

const sameMonth = (a, b) => a && b && format(a, 'yyyy-MM') === format(b, 'yyyy-MM');

export default function FilterPresets({ dateRange, setDateRange, facilities = [], selectedFacilities = [], setSelectedFacilities }) {
  const presets = buildPresets();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="filter-presets">
      {presets.map((p) => {
        const active = sameMonth(dateRange?.from, p.from) && sameMonth(dateRange?.to, p.to);
        return (
          <button
            key={p.key} type="button" onClick={() => setDateRange({ from: p.from, to: p.to })}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-200 ${active ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 bg-white/70 text-stone-600 hover:border-stone-300 hover:text-stone-900'}`}
            data-testid={`preset-${p.key}`}
          >
            {p.label}
          </button>
        );
      })}
      <span className="mx-1 h-4 w-px bg-stone-200" aria-hidden="true" />
      {selectedFacilities.length === 0 ? (
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700" data-testid="facility-chip-all">All facilities</span>
      ) : selectedFacilities.map((id) => (
        <span key={id} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 py-1 pl-3 pr-1.5 text-xs font-medium text-emerald-700" data-testid={`facility-chip-${id}`}>
          {facilities.find((f) => f.id === id)?.name || 'Facility'}
          <button type="button" onClick={() => setSelectedFacilities((prev) => prev.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-emerald-100" aria-label="Remove facility" data-testid={`facility-chip-remove-${id}`}><X className="h-3 w-3" /></button>
        </span>
      ))}
    </div>
  );
}
