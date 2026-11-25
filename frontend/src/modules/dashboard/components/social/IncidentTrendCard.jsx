import React, { useMemo } from 'react';
import MonthlyTrendChart from '../charts/MonthlyTrendChart';
import { formatNumber } from '../../services/numberFormat';

const LINE = '#C65A4A';

function Tile({ value, label, color, testId }) {
  return (
    <div className="rounded-xl border border-stone-200/70 bg-white px-4 py-3 shadow-sm" data-testid={testId}>
      <p className="text-3xl font-bold tabular-nums" style={{ color }}>{value}</p>
      <p className="mt-0.5 text-xs text-stone-500">{label}</p>
    </div>
  );
}

/** Stat tiles plus a monthly incident line. `trend` rows are {key: 'YYYY-MM', value}. */
export default function IncidentTrendCard({ kpis, trend, dateRange }) {
  const rows = useMemo(() => trend.filter((r) => r.key).map((r) => ({ period: r.key, value: r.value })), [trend]);
  return (
    <div data-testid="incident-trend-card">
      <div className="grid grid-cols-3 gap-3">
        <Tile value={formatNumber(kpis.total_incidents || 0, 0)} label="Total incidents" color="#292524" testId="hs-total-incidents" />
        <Tile value={formatNumber(kpis.total_fatalities || 0, 0)} label="Fatalities" color="#D2544E" testId="hs-fatalities" />
        <Tile value={formatNumber(kpis.ltifr || 0, 1)} label="LTIFR · per 1M hours" color="#B5502D" testId="hs-ltifr" />
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-stone-500">LTIFR = lost-time injuries × 1,000,000 ÷ hours worked.</p>
      <div className="mt-3">
        {rows.length > 0
          ? <MonthlyTrendChart data={rows} series={[{ key: 'value', name: 'Incidents', color: LINE }]} dateRange={dateRange} decimals={0} pointLabels height={260} testId="safety-trend-chart" />
          : <div className="flex h-48 items-center justify-center text-xs text-stone-400">No safety incident data recorded</div>}
      </div>
    </div>
  );
}
