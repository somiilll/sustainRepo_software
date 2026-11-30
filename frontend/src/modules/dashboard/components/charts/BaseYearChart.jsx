import React, { useMemo } from 'react';
import { Settings2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../../components/ui/button';
import { formatNumber } from '../../services/numberFormat';

const SCOPE_COLORS = {
  'Scope 1': {
    base: '#D9B0CD',
    reporting: '#86306F',
  },

  'Scope 2': {
    base: '#BAE6FD',
    reporting: '#0EA5E9',
  },

  'Scope 3': {
    base: '#C7D2FE',
    reporting: '#4F46E5',
  },
};

export default function BaseYearChart({
  data = [],
  height = 340,
}) {
  const navigate = useNavigate();
  const chartData = useMemo(() => {
    return data.map((r) => ({
      ...r,

      baseColor:
        SCOPE_COLORS[r.scope]?.base ||
        '#D6D3D1',

      reportingColor:
        SCOPE_COLORS[r.scope]?.reporting ||
        '#78716C',
    }));
  }, [data]);

  if (!chartData.length) {
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center" data-testid="base-year-comparison-empty">
        <Settings2 className="mb-3 h-7 w-7 text-teal-600" aria-hidden="true" />
        <p className="text-sm font-medium text-stone-700" data-testid="base-year-comparison-empty-message">No base year comparison data</p>
        <p className="mt-1 max-w-sm text-xs leading-5 text-stone-500">Set a base year to compare your current emissions progress by scope.</p>
        <Button
          size="sm"
          className="mt-4 bg-primary text-white hover:bg-primary/90"
          onClick={() => navigate('/ghg/base-year')}
          data-testid="configure-base-year-button"
        >
          Configure Base Year
        </Button>
      </div>
    );
  }

  const maxValue = Math.max(...chartData.flatMap((r) => [r.baseYear, r.reportingYear]), 1);
  const pct = (v) => `${Math.max((Number(v || 0) / maxValue) * 100, v > 0 ? 2 : 0)}%`;

  const BarRow = ({ label, value, color, testId }) => (
    <div className="grid grid-cols-[190px_minmax(0,1fr)_96px] items-center gap-3" data-testid={testId}>
      <span className="truncate text-[11px] text-stone-500" title={label}>{label}</span>
      <div className="h-5 rounded-sm bg-stone-100">
        <div className="h-full rounded-sm transition-[width] duration-500" style={{ width: pct(value), background: color }} />
      </div>
      <span className="text-right text-xs font-semibold tabular-nums text-stone-800">{formatNumber(value)}</span>
    </div>
  );

  return (
    <div className="flex w-full flex-1 flex-col justify-between gap-5" data-testid="base-year-comparison-chart">
      {chartData.map((r) => {
        const decreased = r.changePct <= 0;
        return (
          <div key={r.scope} className="pb-4 border-b border-stone-100 last:border-b-0 last:pb-0" data-testid={`base-year-row-${r.scope.replace(' ', '').toLowerCase()}`}>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-semibold text-stone-800">{r.scope}</span>
              {r.hasBase === false ? null : (
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${decreased ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`} data-testid={`base-year-change-${r.scope.replace(' ', '').toLowerCase()}`}>
                  {r.changePct > 0 ? '+' : ''}{r.changePct}%
                </span>
              )}
            </div>
            {r.hasBase === false ? (
              <>
                <p className="mb-1.5 text-xs text-stone-500" data-testid="base-year-missing-note">No base year has been set for {r.scope}, so there is nothing to compare against.</p>
                <BarRow label={`Current : ${r.reportingYearLabel}`} value={r.reportingYear} color={r.reportingColor} testId={`base-year-reporting-${r.scope.replace(' ', '').toLowerCase()}`} />
              </>
            ) : (
              <div className="space-y-1.5">
                <BarRow label={`Base : ${r.baseYearLabel}`} value={r.baseYear} color={r.baseColor} testId={`base-year-base-${r.scope.replace(' ', '').toLowerCase()}`} />
                <BarRow label={`Current : ${r.reportingYearLabel}`} value={r.reportingYear} color={r.reportingColor} testId={`base-year-reporting-${r.scope.replace(' ', '').toLowerCase()}`} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
