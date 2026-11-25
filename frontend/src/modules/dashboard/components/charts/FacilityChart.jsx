import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, LabelList } from 'recharts';
import { SCOPE_COLORS, SCOPE_SHADES } from '../../scopeColors';
import { formatNumber } from '../../services/numberFormat';

const SCOPE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'scope1', label: 'Scope 1' },
  { id: 'scope2', label: 'Scope 2' },
  { id: 'scope3', label: 'Scope 3' },
];

const SCOPE_BARS = [
  { key: 'scope1', label: 'Scope 1', color: SCOPE_COLORS.scope1 },
  { key: 'scope2', label: 'Scope 2', color: SCOPE_COLORS.scope2 },
  { key: 'scope3', label: 'Scope 3', color: SCOPE_COLORS.scope3 },
];

const COLUMN_WIDTH = 56;

const formatEmissions = formatNumber;

function FacilityTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const items = payload.filter((item) => Number(item.value || 0) > 0 && item.dataKey !== 'total');
  const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0);
  return (
    <div className="min-w-[190px] rounded-lg border border-stone-200 bg-white p-3 shadow-lg" data-testid="facility-emissions-tooltip">
      <p className="text-xs font-semibold text-stone-800">{label}</p>
      <p className="mt-1 border-b border-stone-100 pb-2 text-xs font-bold text-stone-700">Total: {formatEmissions(total)} tCO₂e</p>
      <div className="mt-2 space-y-1">
        {items.map((item) => (
          <div key={item.name} className="flex items-center justify-between gap-4 text-[11px] text-stone-600">
            <span className="flex items-center gap-1.5 truncate"><span className="h-2 w-2 rounded-sm" style={{ background: item.fill }} />{item.name}</span>
            <span className="shrink-0 font-semibold text-stone-800">{formatEmissions(item.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const totalLabel = (props) => {
  const { x, y, width, value } = props;
  if (!value) return null;
  return <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="#44403C">{formatEmissions(value)}</text>;
};

export default function FacilityChart({ facilities = [], height = 400, className = '', showScope3 = true }) {
  const [activeScope, setActiveScope] = useState('all');
  const tabs = showScope3 ? SCOPE_TABS : SCOPE_TABS.filter((tab) => tab.id !== 'scope3');
  const isFluid = height === '100%';

  const { rows, categoryKeys } = useMemo(() => {
    const ranked = facilities.slice(0, 10);
    if (activeScope === 'all') {
      return { categoryKeys: [], rows: ranked.map((f) => ({ ...f, barTotal: (f.scope1 || 0) + (f.scope2 || 0) + (showScope3 ? (f.scope3 || 0) : 0) })) };
    }
    const totals = new Map();
    ranked.forEach((f) => (f.scopeCategories?.[activeScope] || []).forEach((c) => totals.set(c.name, (totals.get(c.name) || 0) + Number(c.value || 0))));
    const keys = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name], i) => ({ name, key: `category_${i}`, color: (SCOPE_SHADES[activeScope] || SCOPE_SHADES.scope1)[i % (SCOPE_SHADES[activeScope] || SCOPE_SHADES.scope1).length] }));
    return {
      categoryKeys: keys,
      rows: ranked.map((f) => {
        const byName = new Map((f.scopeCategories?.[activeScope] || []).map((c) => [c.name, Number(c.value || 0)]));
        const row = { ...f, barTotal: Number(f[activeScope] || 0) };
        keys.forEach((c) => { row[c.key] = byName.get(c.name) || 0; });
        return row;
      }),
    };
  }, [activeScope, facilities, showScope3]);

  if (!facilities.length) {
    return <div className="flex h-48 items-center justify-center text-sm text-stone-400" data-testid="facility-empty">No facility data</div>;
  }

  const bars = activeScope === 'all'
    ? SCOPE_BARS.filter((bar) => showScope3 || bar.key !== 'scope3').map((bar) => ({ dataKey: bar.key, name: bar.label, color: bar.color }))
    : categoryKeys.map((c) => ({ dataKey: c.key, name: c.name, color: c.color }));
  const chartWidth = Math.max(rows.length * COLUMN_WIDTH + 80, 320);

  return (
    <div className={`flex min-h-0 w-full flex-col ${className}`} data-testid="facility-chart">
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Facility emissions scope filter">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={activeScope === tab.id} onClick={() => setActiveScope(tab.id)} data-testid={`facility-emissions-filter-${tab.id}`} className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${activeScope === tab.id ? 'border-primary bg-primary text-white' : 'border-stone-200 bg-white text-stone-600 hover:border-primary/30 hover:text-primary'}`}>{tab.label}</button>
        ))}
      </div>
      <div className={`overflow-x-auto ${isFluid ? 'relative min-h-[300px] flex-1' : ''}`} data-testid="facility-chart-scroll">
        <div className={isFluid ? 'absolute inset-y-0 left-0 w-full' : ''} style={{ minWidth: chartWidth }}>
          <ResponsiveContainer width="100%" debounce={120} height={isFluid ? '100%' : Math.max(Number(height) || 340, 300)}>
            <BarChart data={rows} margin={{ top: 24, right: 12, left: 0, bottom: 4 }} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
              <XAxis dataKey="name" stroke="#57534E" fontSize={11} tickLine={false} axisLine={false} interval={0} />
              <YAxis stroke="#A8A29E" fontSize={11} tickLine={false} axisLine={false} width={64} label={{ value: 'tCO₂e', angle: -90, position: 'insideLeft', offset: 8, style: { textAnchor: 'middle', fill: '#78716C', fontSize: 10, fontWeight: 600 } }} />
              <Tooltip content={<FacilityTooltip />} cursor={{ fill: 'rgba(0,0,0,0.03)' }} />
              <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
              {bars.map((bar, index) => (
                <Bar key={bar.dataKey} dataKey={bar.dataKey} name={bar.name} stackId="facility" isAnimationActive animationDuration={450} animationEasing="ease-in-out" fill={bar.color} stroke="#fff" strokeWidth={1.5} radius={index === bars.length - 1 ? [4, 4, 0, 0] : 0}>
                  {index === bars.length - 1 && <LabelList dataKey="barTotal" content={totalLabel} />}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
