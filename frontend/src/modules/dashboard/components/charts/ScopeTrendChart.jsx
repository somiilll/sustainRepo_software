import React, { useMemo } from 'react';
import MonthlyTrendChart from './MonthlyTrendChart';
import { SCOPE_COLORS } from '../../scopeColors';

const SERIES = [
  { key: 'scope1', name: 'Scope 1', color: SCOPE_COLORS.scope1 },
  { key: 'scope2', name: 'Scope 2', color: SCOPE_COLORS.scope2 },
  { key: 'scope3', name: 'Scope 3', color: SCOPE_COLORS.scope3 },
  { key: 'biogenic', name: 'Biogenic', color: SCOPE_COLORS.biogenic },
];

export default function ScopeTrendChart({ data = [], hasScope3 = false, dateRange, height = 280 }) {
  const series = useMemo(
    () => SERIES.filter((s) => (s.key !== 'scope3' || hasScope3) && (s.key !== 'biogenic' || (data || []).some((d) => Number(d.biogenic) > 0))),
    [data, hasScope3],
  );
  return (
    <MonthlyTrendChart data={data} series={series} dateRange={dateRange} height={height} yLabel="tCO₂e"
      testId="scope-trend-chart" emptyMessage="No emissions trend data" />
  );
}
