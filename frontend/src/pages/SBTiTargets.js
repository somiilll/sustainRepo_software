import React, { useState, useEffect, useCallback } from 'react';
import { numberGuard } from '../lib/numericGuards';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'sonner';
import { ModulePageHeader } from '../components/ModulePageHeader';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Progress } from '../components/ui/progress';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { Target, Plus, Edit2, Trash2, TrendingDown, Zap } from 'lucide-react';
import {
  ComposedChart, AreaChart, Area, BarChart, Bar, Cell,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, ReferenceDot, Legend,
} from 'recharts';
import { generateReportingYears } from '../utils/reportingYearUtils';
import { LoadErrorState } from '../components/LoadErrorState';
import { getUserFriendlyError } from '../lib/userFriendlyError';

const API = process.env.REACT_APP_BACKEND_URL;

const TARGET_TYPES = [
  { value: 'percentage', label: 'Percentage Reduction' },
  { value: 'intensity_revenue', label: 'Intensity by Revenue' },
  { value: 'intensity_production', label: 'Intensity by Production' },
];

const round2 = (v) => Math.round(v * 100) / 100;

const fmtNum = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }));

const STATUS_PILL = {
  on_track: { label: 'On track', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800', dot: 'bg-emerald-600', text: 'text-emerald-700', bar: '#2f7a56' },
  at_risk: { label: 'At risk', cls: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-500', text: 'text-amber-600', bar: '#d98a1d' },
  off_track: { label: 'Off track', cls: 'border-red-200 bg-red-50 text-red-700', dot: 'bg-red-600', text: 'text-red-700', bar: '#b4443c' },
  expired: { label: 'Expired', cls: 'border-stone-200 bg-stone-50 text-stone-600', dot: 'bg-stone-400', text: 'text-stone-500', bar: '#a8a29e' },
  no_data: { label: 'No data', cls: 'border-stone-200 bg-stone-50 text-stone-600', dot: 'bg-stone-400', text: 'text-stone-500', bar: '#a8a29e' },
};

const barColorFor = (actual, expected) => (expected == null || actual == null ? '#a8a29e' : actual > expected ? '#dc2626' : actual >= expected * 0.9 ? '#f59e0b' : '#16a34a');

const bandOf = (actual, expected) => {
  if (actual == null || expected == null) return 'no_data';
  if (expected <= 0) return actual <= 0 ? 'on_track' : 'off_track';
  return actual > expected ? 'off_track' : actual >= expected * 0.9 ? 'at_risk' : 'on_track';
};

const pathwayRows = (target, progress) => {
  if (target.target_type !== 'percentage') return (progress?.trajectory || []).map(d => ({ ...d, pathway: d.expected }));
  const rows = progress?.chart_data || [];
  const bv = target.base_year_value;
  const tv = progress?.target_line_value;
  const steps = Math.max(rows.length - 1, 1);
  return rows.map((d, i) => ({
    ...d,
    actual: i === 0 && bv != null ? bv : d.actual,
    pathway: bv != null && tv != null ? round2(bv + ((tv - bv) * i) / steps) : null,
  }));
};

// Health = this year's actual against this year's point on the base-to-target path
const evaluate = (target, progress) => {
  if (target.status === 'expired') return { health: 'expired' };
  if (!progress) return null;
  const thisYear = new Date().getFullYear();
  const rows = pathwayRows(target, progress);
  const row = rows.find(d => d.year === thisYear && d.actual != null) || [...rows].reverse().find(d => d.actual != null && d.year <= thisYear);
  if (!row) return { health: 'no_data' };
  return { health: bandOf(row.actual, row.pathway), actual: row.actual, expected: row.pathway, label: row.year_label };
};

const healthOf = (target, progress) => evaluate(target, progress)?.health || 'no_data';

const SUMMARY_CARDS = [
  { key: 'all', dot: 'bg-stone-400', num: 'text-stone-900' },
  { key: 'on_track', label: 'On track', dot: 'bg-emerald-600', num: 'text-emerald-800' },
  { key: 'at_risk', label: 'At risk', dot: 'bg-amber-500', num: 'text-amber-700' },
  { key: 'off_track', label: 'Off track', dot: 'bg-red-600', num: 'text-red-700' },
];

function SummaryCards({ termLabel, counts, selected, onSelect }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="sbti-summary-cards">
      {SUMMARY_CARDS.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={() => onSelect(c.key)}
          aria-pressed={selected === c.key}
          className={`rounded-xl border p-3.5 text-left shadow-sm transition-colors ${selected === c.key ? 'border-emerald-600 bg-emerald-50/40 ring-1 ring-emerald-600/30' : 'border-stone-200 bg-white hover:border-stone-300'}`}
          data-testid={`sbti-summary-${c.key}`}
        >
          <div className="flex items-center gap-2 text-xs font-medium text-stone-600"><span className={`h-2 w-2 rounded-full ${c.dot}`} />{c.label || `All ${termLabel} targets`}</div>
          <div className={`mt-1.5 text-2xl font-semibold tracking-tight ${c.num}`} data-testid={`sbti-summary-${c.key}-count`}>{counts[c.key]}</div>
        </button>
      ))}
    </div>
  );
}

function Stat({ label, value, unit, tone = 'text-stone-900' }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tracking-tight ${tone}`}>{value}{value !== '—' && unit && <span className="ml-1 text-sm font-medium text-stone-500">{unit}</span>}</div>
    </div>
  );
}

function TargetCard({ target, progress, progressError, onRetry: loadProgress, onEdit, onDelete }) {
  const [projection, setProjection] = useState('linear');
  const ach = progress?.achievement_percentage;
  const isIntensity = target.target_type !== 'percentage';
  const ev = evaluate(target, progress);
  const st = STATUS_PILL[ev?.health || 'no_data'];
  const unit = target.unit || '';
  const withUnit = (v) => (v == null ? '—' : `${fmtNum(v)}${unit ? ` ${unit}` : ''}`);
  const baseV = isIntensity ? target.base_year_intensity : target.base_year_value;
  const targetV = isIntensity ? target.target_intensity : target.target_value;
  const nowV = isIntensity ? progress?.current_intensity : progress?.current_value;
  const expired = target.status === 'expired';
  const verdict = { on_track: 'better than the path', at_risk: 'within 10% of the path', off_track: 'above the path' }[ev?.health];
  const details = [
    ['Base year', target.base_year],
    ['Target year', target.target_year],
    ...(target.growth_rate != null ? [['Growth rate', `${target.growth_rate}% a year`]] : []),
    ...(target.reduction_percentage != null ? [['Reduction target', `${target.reduction_percentage}%`]] : []),
  ];

  return (
    <Card className="p-6 border border-stone-200 bg-white" data-testid={`sbti-target-${target.id}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h3 className="text-lg font-semibold text-stone-900">{target.target_name}</h3>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500" data-testid={`sbti-type-${target.id}`}>{TARGET_TYPES.find(t => t.value === target.target_type)?.label}</span>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${st.cls}`} data-testid={`sbti-status-${target.id}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />{st.label}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-stone-500">{target.kpi_name}</p>
          {ev?.expected != null && (
            <p className="mt-2 text-sm text-stone-700" data-testid={`sbti-reason-${target.id}`}>
              {ev.label}: <b>{withUnit(ev.actual)}</b> against <b>{withUnit(ev.expected)}</b> allowed on the target path, {verdict}.
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => onEdit(target)}><Edit2 className="w-4 h-4" /></Button>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-red-500" onClick={() => onDelete(target)}><Trash2 className="w-4 h-4" /></Button>
        </div>
      </div>

      {progressError && (
        <LoadErrorState title="Progress unavailable" message={progressError} onRetry={loadProgress} testId={`sbti-target-progress-error-${target.id}`} />
      )}

      {expired && (
        <p className="mt-4 rounded-xl bg-stone-50 p-4 text-sm text-stone-500" data-testid={`sbti-expired-${target.id}`}>This target has expired, so progress is no longer calculated.</p>
      )}

      <div className="mt-6 grid items-center gap-x-10 gap-y-5 lg:grid-cols-[200px_1fr]">
        <div data-testid={`sbti-achievement-${target.id}`}>
          <div className={`text-3xl font-semibold tracking-tight ${ach != null ? st.text : 'text-stone-400'}`}>{ach != null ? `${ach}%` : '—'}</div>
          <div className="mt-1 text-xs text-stone-500">of the way from base to target</div>
        </div>
        <div className="space-y-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-stone-200">
            {ach != null && <div className="h-full rounded-full" style={{ width: `${ach}%`, background: st.bar }} />}
          </div>
          <div className="grid grid-cols-3 gap-4" data-testid={`sbti-stats-${target.id}`}>
            <Stat label="Base" value={fmtNum(baseV)} unit={unit} />
            <Stat label="Now" value={fmtNum(nowV)} unit={unit} tone={st.text} />
            <Stat label="Target" value={fmtNum(targetV)} unit={unit} tone="text-emerald-700" />
          </div>
        </div>
      </div>

      <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3 border-t border-stone-100 pt-4" data-testid={`sbti-details-${target.id}`}>
        {details.map(([k, v]) => (
          <div key={k}><dt className="text-xs text-stone-500">{k}</dt><dd className="text-sm font-medium text-stone-900">{v}</dd></div>
        ))}
      </dl>

      {/* Intensity trajectory charts */}
      {isIntensity && progress?.trajectory && (() => {
        const baseIntensity = target.base_year_intensity;
        const targetIntensity = target.target_intensity;
        const areaData = progress.trajectory.map(d => ({
          ...d,
          projected: baseIntensity,
          targetLine: d.expected,
          _base: d.expected,
          _gap: Math.max(baseIntensity - d.expected, 0),
        }));
        const currentYearData = progress.trajectory.find(d => d.year === new Date().getFullYear());
        const actualVal = currentYearData?.actual;
        const targetBarVal = currentYearData?.expected;

        return (
          <div className="mt-4 space-y-5">
            <div>
              <p className="text-xs font-medium text-stone-600 mb-2">Intensity Reduction Pathway</p>
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart data={areaData} margin={{ top: 5, right: 20, left: 10, bottom: 0 }}>
                  <defs>
                    <linearGradient id={`reductionGrad-int-${target.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.08} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="year_label" tick={{ fontSize: 9 }} stroke="#78716c" angle={-30} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 10 }} stroke="#78716c" />
                  <Tooltip content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const proj = payload.find(p => p.dataKey === 'projected');
                    const tgt = payload.find(p => p.dataKey === 'targetLine');
                    return (
                      <div className="rounded-lg border border-stone-200 bg-white p-2.5 shadow-xl text-xs">
                        <p className="font-medium text-stone-700 mb-1">{label}</p>
                        {proj && <p style={{ color: '#f59e0b' }}>Business-as-usual: {proj.value}</p>}
                        {tgt && <p style={{ color: '#16a34a' }}>Target Intensity: {tgt.value}</p>}
                      </div>
                    );
                  }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="_base" stackId="zone" fill="transparent" stroke="none" legendType="none" tooltipType="none" />
                  <Area type="monotone" dataKey="_gap" stackId="zone" fill={`url(#reductionGrad-int-${target.id})`} stroke="none" legendType="none" tooltipType="none" />
                  <Line type="monotone" dataKey="projected" stroke="#f59e0b" strokeWidth={2} strokeDasharray="6 3" dot={{ r: 3 }} name="Business-as-usual" />
                  <Line type="monotone" dataKey="targetLine" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} name="Target Intensity" />
                </ComposedChart>
              </ResponsiveContainer>
              <p className="text-[10px] text-stone-400 text-center mt-1">Shaded area = intensity to be reduced</p>
            </div>

            {actualVal != null && targetBarVal != null && (() => {
              const ratio = targetBarVal > 0 ? actualVal / targetBarVal : 0;
              const barColor = ratio > 1 ? '#dc2626' : ratio > 0.85 ? '#f59e0b' : '#16a34a';
              const barData = [
                { name: 'Actual Intensity', value: actualVal, fill: barColor },
                { name: 'Target Intensity', value: targetBarVal, fill: '#6366f1' },
              ];
              return (
                <div>
                  <p className="text-xs font-medium text-stone-600 mb-2">Current Year Performance</p>
                  <ResponsiveContainer width="100%" height={100}>
                    <BarChart data={barData} layout="vertical" margin={{ top: 0, right: 20, left: 100, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 10 }} stroke="#78716c" />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} stroke="#78716c" width={95} />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e7e5e4' }} />
                      <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={22}>
                        {barData.map((d, i) => <Cell key={i} fill={d.fill} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* Percentage target chart: actual bars, projection, target path, Now marker */}
      {!isIntensity && progress?.chart_data && (() => {
        const targetVal = progress.target_line_value;
        const rows = pathwayRows(target, progress);
        const thisYear = new Date().getFullYear();
        const latest = [...rows].reverse().find(d => d.actual != null && d.year <= thisYear);
        const growth = (target.growth_rate ?? 0) / 100;
        const areaData = rows.map((d) => {
          const bau = projection === 'bau'
            ? (latest && d.year >= latest.year ? round2(latest.actual * (1 + growth) ** (d.year - latest.year)) : null)
            : d.projected;
          return { ...d, projectedLine: bau, _base: d.pathway ?? targetVal, _gap: bau != null ? Math.max(bau - (d.pathway ?? targetVal), 0) : 0 };
        });
        const nowRow = areaData.find(d => d.year === thisYear && d.actual != null);
        const lastRow = areaData[areaData.length - 1];
        const projLabel = projection === 'bau' ? 'BAU (Business-as-Usual) forecasts' : 'Projected (no reduction)';

        return (
          <div className="mt-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-stone-900">Emissions Reduction Pathway</p>
              <div className="inline-flex rounded-full bg-stone-100 p-1" role="group" data-testid={`sbti-projection-toggle-${target.id}`}>
                {[['linear', 'Linear'], ['bau', 'BAU']].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setProjection(k)} aria-pressed={projection === k}
                    className={`rounded-full px-4 py-1 text-xs font-semibold transition-colors ${projection === k ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                    data-testid={`sbti-projection-${k}-${target.id}`}>{label}</button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={areaData} margin={{ top: 28, right: 56, left: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id={`reductionGrad-${target.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ef4444" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#ef4444" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="year_label" tick={{ fontSize: 11 }} stroke="#78716c" angle={-30} textAnchor="end" height={64} />
                <YAxis tick={{ fontSize: 11 }} stroke="#78716c" />
                <Tooltip content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const proj = payload.find(p => p.dataKey === 'projectedLine');
                  const act = payload.find(p => p.dataKey === 'actual');
                  const path = payload.find(p => p.dataKey === 'pathway');
                  return (
                    <div className="rounded-lg border border-stone-200 bg-white p-2.5 shadow-xl text-xs">
                      <p className="font-medium text-stone-700 mb-1">{label}</p>
                      {act && act.value != null && <p style={{ color: barColorFor(act.value, path?.value) }}>Actual emissions: {act.value}</p>}
                      {path && <p style={{ color: '#2f7a56' }}>Target for this year: {path.value}</p>}
                      {proj && proj.value != null && <p style={{ color: '#f59e0b' }}>{projLabel}: {proj.value}</p>}
                    </div>
                  );
                }} />
                <Area type="monotone" dataKey="_base" stackId="zone" fill="transparent" stroke="none" legendType="none" tooltipType="none" />
                <Area type="monotone" dataKey="_gap" stackId="zone" fill={`url(#reductionGrad-${target.id})`} stroke="none" legendType="none" tooltipType="none" />
                <Bar dataKey="actual" name="Actual emissions" barSize={22} radius={[4, 4, 0, 0]}>
                  {areaData.map((d) => <Cell key={d.year} fill={barColorFor(d.actual, d.pathway)} />)}
                </Bar>
                <Line type="monotone" dataKey="projectedLine" stroke="#f59e0b" strokeWidth={2} strokeDasharray="6 3" dot={{ r: 3 }} connectNulls name={projLabel} />
                <Line type="linear" dataKey="pathway" stroke="#2f7a56" strokeWidth={2.5} dot={{ r: 3 }} name="Target path" />
                {nowRow && (
                  <ReferenceLine x={nowRow.year_label} stroke="#1e40af" strokeDasharray="4 3" strokeWidth={1.5}
                    label={{ value: `Now: ${fmtNum(nowRow.actual)}${unit ? ` ${unit}` : ''}`, position: 'top', fill: '#1e40af', fontSize: 12, fontWeight: 600 }} />
                )}
                {lastRow && targetVal != null && (
                  <ReferenceDot x={lastRow.year_label} y={targetVal} r={5} fill="#2f7a56" stroke="#fff" strokeWidth={2}
                    label={{ value: `Target: ${fmtNum(targetVal)}${unit ? ` ${unit}` : ''}`, position: 'top', fill: '#2f7a56', fontSize: 12, fontWeight: 600 }} />
                )}
              </ComposedChart>
            </ResponsiveContainer>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-xs text-stone-600" data-testid={`sbti-legend-${target.id}`}>
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-stone-400" />Actual emissions</span>
              <span className="flex items-center gap-2"><span className="w-6 border-t-2 border-dashed border-amber-500" />{projLabel}</span>
              <span className="flex items-center gap-2"><span className="w-6 border-t-[3px] border-emerald-700" />Target path</span>
            </div>
            <p className="mt-2 text-center text-xs text-stone-400">Shaded area = emissions to be reduced (between the projection and the target path)</p>
          </div>
        );
      })()}
    </Card>
  );
}

function TargetFormDialog({ open, onClose, onSubmit, editData, kpis, orgReportingType, setupError, onRetrySettings }) {
  const isEdit = !!editData?.id;
  const [form, setForm] = useState({
    target_name: '', description: '', kpi_id: '', kpi_name: '', unit: '',
    base_year: '', target_year: '', target_type: 'percentage',
    growth_rate: '', reduction_percentage: '',
    base_year_value: '', base_year_intensity: '', target_intensity: '',
  });

  useEffect(() => {
    if (editData) {
      setForm({
        target_name: editData.target_name || '',
        description: editData.description || '',
        kpi_id: editData.kpi_id || '',
        kpi_name: editData.kpi_name || '',
        unit: editData.unit || '',
        base_year: editData.base_year || '',
        target_year: editData.target_year || '',
        target_type: editData.target_type || 'percentage',
        growth_rate: editData.growth_rate ?? '',
        reduction_percentage: editData.reduction_percentage ?? '',
        base_year_value: editData.base_year_value ?? '',
        base_year_intensity: editData.base_year_intensity ?? '',
        target_intensity: editData.target_intensity ?? '',
      });
    } else {
      setForm({ target_name: '', description: '', kpi_id: '', kpi_name: '', unit: '', base_year: '', target_year: '', target_type: 'percentage', growth_rate: '', reduction_percentage: '', base_year_value: '', base_year_intensity: '', target_intensity: '' });
    }
  }, [editData, open]);

  const years = generateReportingYears(orgReportingType === 'CY' ? 'calendar_year' : 'financial_year', 10);
  const futureYears = (() => { const c = new Date().getFullYear(); const r = []; for (let y = c; y <= 2060; y++) r.push(orgReportingType === 'CY' ? `CY ${y}` : `FY ${y}-${y+1}`); return r; })();

  const isPct = form.target_type === 'percentage';
  const isIntensity = !isPct;

  // Compute target value preview for percentage
  let computedTarget = null;
  if (isPct && form.base_year_value && form.growth_rate !== '' && form.reduction_percentage !== '') {
    computedTarget = parseFloat(form.base_year_value) * (1 - parseFloat(form.reduction_percentage) / 100);
  }

  const handleKPISelect = (kpiId) => {
    const kpi = kpis.find(k => k.kpi_id === kpiId);
    if (kpi) setForm(f => ({ ...f, kpi_id: kpi.kpi_id, kpi_name: kpi.metric_name, unit: kpi.unit || '' }));
  };

  const handleSubmit = () => {
    onSubmit({ ...form, growth_rate: form.growth_rate !== '' ? parseFloat(form.growth_rate) : null, reduction_percentage: form.reduction_percentage !== '' ? parseFloat(form.reduction_percentage) : null, base_year_value: form.base_year_value !== '' ? parseFloat(form.base_year_value) : null, base_year_intensity: form.base_year_intensity !== '' ? parseFloat(form.base_year_intensity) : null, target_intensity: form.target_intensity !== '' ? parseFloat(form.target_intensity) : null });
  };

  const canSubmit = form.target_name && form.kpi_id && form.base_year && form.target_year && (isPct ? form.base_year_value && form.reduction_percentage !== '' : form.base_year_intensity !== '' && form.target_intensity !== '');

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Target className="w-5 h-5 text-emerald-600" />{isEdit ? 'Edit' : 'Create'} SBTi Target</DialogTitle>
        </DialogHeader>
        {setupError && (
          <LoadErrorState title="Target form settings unavailable" message={setupError} onRetry={onRetrySettings} testId="sbti-targets-form-settings-error" />
        )}
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><Label className="text-sm">Target Name *</Label><Input value={form.target_name} onChange={e => setForm(f => ({...f, target_name: e.target.value}))} placeholder="e.g., Near-term Scope 1+2 Reduction" className="mt-1" /></div>
            <div><Label className="text-sm">Description</Label><Input value={form.description} onChange={e => setForm(f => ({...f, description: e.target.value}))} placeholder="Optional" className="mt-1" /></div>
          </div>

          <div><Label className="text-sm">KPI *</Label>
            <Select value={form.kpi_id} onValueChange={handleKPISelect}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Select KPI" /></SelectTrigger>
              <SelectContent>{kpis.map(k => <SelectItem key={k.kpi_id} value={k.kpi_id}>{k.metric_name} {k.unit && `(${k.unit})`}</SelectItem>)}</SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div><Label className="text-sm">Base Year *</Label>
              <Select value={form.base_year} onValueChange={v => setForm(f => ({...f, base_year: v}))}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label className="text-sm">Target Year *</Label>
              <Select value={form.target_year} onValueChange={v => setForm(f => ({...f, target_year: v}))}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{futureYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>

          <div><Label className="text-sm">Target Type *</Label>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {TARGET_TYPES.map(t => (
                <Card key={t.value} className={`p-2 cursor-pointer border-2 text-center text-sm ${form.target_type === t.value ? 'border-emerald-500 bg-emerald-50' : 'border-stone-200'}`} onClick={() => setForm(f => ({...f, target_type: t.value}))}>
                  {t.label}
                </Card>
              ))}
            </div>
          </div>

          {isPct && (
            <>
              <div className="grid grid-cols-3 gap-4">
                <div><Label className="text-sm">Base Year Value *</Label><Input type="number" value={form.base_year_value} {...numberGuard(e => setForm(f => ({...f, base_year_value: e.target.value})))} className="mt-1" /></div>
                <div><Label className="text-sm">Avg Annual Growth Rate % *</Label><Input type="number" value={form.growth_rate} {...numberGuard(e => setForm(f => ({...f, growth_rate: e.target.value})), { max: 100 })} placeholder="e.g., 20" className="mt-1" /></div>
                <div><Label className="text-sm">Reduction Target % *</Label><Input type="number" value={form.reduction_percentage} {...numberGuard(e => setForm(f => ({...f, reduction_percentage: e.target.value})), { max: 100 })} placeholder="e.g., 50" className="mt-1" /></div>
              </div>
              {computedTarget != null && <p className="text-xs text-emerald-600">Computed Target Value: {computedTarget.toLocaleString()} {form.unit}</p>}
            </>
          )}

          {isIntensity && (
            <div className="grid grid-cols-2 gap-4">
              <div><Label className="text-sm">Base Year Intensity *</Label><Input type="number" step="any" value={form.base_year_intensity} {...numberGuard(e => setForm(f => ({...f, base_year_intensity: e.target.value})))} placeholder="e.g., 3.1" className="mt-1" /></div>
              <div><Label className="text-sm">Target Year Intensity *</Label><Input type="number" step="any" value={form.target_intensity} {...numberGuard(e => setForm(f => ({...f, target_intensity: e.target.value})))} placeholder="e.g., 1.1" className="mt-1" /></div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!canSubmit || Boolean(setupError)} className="bg-emerald-600 hover:bg-emerald-700">{isEdit ? 'Update' : 'Create'} Target</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function SBTiTargetsPage() {
  const { token, user } = useAuth();
  const headers = { Authorization: `Bearer ${token}` };
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const [targets, setTargets] = useState({ short_term: [], long_term: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [formSetupError, setFormSetupError] = useState(null);
  const [kpis, setKpis] = useState([]);
  const [orgRepType, setOrgRepType] = useState('FY');
  const [formOpen, setFormOpen] = useState(false);
  const [formTermType, setFormTermType] = useState('short_term');
  const [editData, setEditData] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [term, setTerm] = useState('short_term');
  const [filter, setFilter] = useState('all');
  const [progressById, setProgressById] = useState({});
  const [progressErrors, setProgressErrors] = useState({});

  const loadProgress = useCallback(async (id) => {
    setProgressErrors(e => ({ ...e, [id]: null }));
    try {
      const response = await axios.get(`${API}/api/sbti-targets/progress/${id}`, { headers });
      setProgressById(p => ({ ...p, [id]: response.data }));
    } catch (error) {
      setProgressErrors(e => ({ ...e, [id]: getUserFriendlyError(error, 'We could not load progress for this target.') }));
    }
  }, [token]);

  const fetchTargets = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await axios.get(`${API}/api/sbti-targets`, { headers });
      const all = res.data?.targets || [];
      setTargets({
        short_term: all.filter(t => t.term_type === 'short_term'),
        long_term: all.filter(t => t.term_type === 'long_term'),
      });
      all.forEach(t => loadProgress(t.id));
    } catch (error) {
      setLoadError(getUserFriendlyError(error, 'We could not load your SBTi targets.'));
    } finally {
      setLoading(false);
    }
  }, [token, loadProgress]);

  useEffect(() => { fetchTargets(); }, [fetchTargets]);

  const loadFormSettings = useCallback(async () => {
    setFormSetupError(null);
    try {
      const [kpiResponse, organizationResponse] = await Promise.all([
        axios.get(`${API}/api/esg-targets/lookup/categories?section=environment`, { headers }),
        axios.get(`${API}/api/organizations/my`, { headers }),
      ]);
      const ghgSubcategories = kpiResponse.data?.hierarchy?.['GHG Emissions'] || {};
      const flat = Object.values(ghgSubcategories).flat();
      setKpis(flat);
      setOrgRepType(organizationResponse.data?.reporting_year_type === 'calendar_year' ? 'CY' : 'FY');
    } catch (error) {
      setFormSetupError(getUserFriendlyError(error, 'We could not load the target form settings.'));
    }
  }, [token]);

  useEffect(() => { loadFormSettings(); }, [loadFormSettings]);

  const handleCreate = (termType) => { setFormTermType(termType); setEditData(null); setFormOpen(true); };
  const handleEdit = (t) => { setFormTermType(t.term_type); setEditData(t); setFormOpen(true); };

  const handleSubmit = async (formData) => {
    try {
      if (editData?.id) {
        await axios.put(`${API}/api/sbti-targets/${editData.id}`, formData, { headers });
        toast.success('Target updated');
      } else {
        await axios.post(`${API}/api/sbti-targets`, { ...formData, term_type: formTermType }, { headers });
        toast.success('Target created');
      }
      setFormOpen(false);
      fetchTargets();
    } catch (e) {
      toast.error(getUserFriendlyError(e, 'We could not save this target.'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await axios.delete(`${API}/api/sbti-targets/${deleteTarget.id}`, { headers });
      toast.success('Target deleted');
      setDeleteTarget(null);
      fetchTargets();
    } catch (e) {
      toast.error(getUserFriendlyError(e, 'We could not delete this target.'));
    }
  };

  const TERMS = [
    { key: 'short_term', tab: 'Short-term', label: 'short-term' },
    { key: 'long_term', tab: 'Long-term', label: 'long-term' },
  ];

  const renderTerm = ({ key, label }) => {
    const items = targets[key];
    const health = (t) => healthOf(t, progressById[t.id]);
    const counts = {
      all: items.length,
      on_track: items.filter(t => health(t) === 'on_track').length,
      at_risk: items.filter(t => health(t) === 'at_risk').length,
      off_track: items.filter(t => health(t) === 'off_track').length,
    };
    const visible = filter === 'all' ? items : items.filter(t => health(t) === filter);
    return (
      <div className="flex flex-col gap-10 pt-3 pb-4" data-testid={`sbti-${key}-panel`}>
        <SummaryCards termLabel={label} counts={counts} selected={filter} onSelect={setFilter} />
        {visible.length === 0 ? (
          <Card className="p-8 text-center text-text-muted">
            <Target className="w-10 h-10 mx-auto mb-2 text-stone-300" />
            <p>{items.length === 0 ? `No ${label} targets defined yet.` : 'No targets match this filter.'}</p>
          </Card>
        ) : (
          <div className="grid gap-4">
            {visible.map(t => (
              <TargetCard key={t.id} target={t} progress={progressById[t.id]} progressError={progressErrors[t.id]} onRetry={() => loadProgress(t.id)} onEdit={handleEdit} onDelete={setDeleteTarget} />
            ))}
          </div>
        )}
      </div>
    );
  };

  if (loading) return <div className="flex items-center justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" /></div>;

  if (loadError) {
    return (
      <div className="space-y-7" data-testid="sbti-targets-page">
        <ModulePageHeader title="SBTi Targets" icon={Target} iconClassName="border-orange-200 bg-orange-50 text-orange-700" testId="sbti-targets" />
        <LoadErrorState title="Unable to load SBTi targets" message={loadError} onRetry={fetchTargets} testId="sbti-targets-load-error" />
      </div>
    );
  }

  return (
    <div className="space-y-7" data-testid="sbti-targets-page">
      <ModulePageHeader title="SBTi Targets" icon={Target} iconClassName="border-orange-200 bg-orange-50 text-orange-700" testId="sbti-targets" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-stone-100 p-1.5" role="tablist" data-testid="sbti-term-tabs">
          {TERMS.map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={term === t.key}
              onClick={() => { setTerm(t.key); setFilter('all'); }}
              className={`flex items-center gap-2 rounded-full px-6 py-2 text-sm font-semibold transition-colors ${term === t.key ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
              data-testid={`sbti-tab-${t.key}`}
            >
              {t.tab}
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600">{targets[t.key].length}</span>
            </button>
          ))}
        </div>
        {isAdmin && (
          <Button onClick={() => handleCreate(term)} className="bg-primary hover:bg-primary/90 text-white rounded-full px-6" data-testid={`sbti-add-${term}-target-button`}>
            <Plus className="w-4 h-4" /> Add Target
          </Button>
        )}
      </div>

      {renderTerm(TERMS.find(t => t.key === term))}

      <TargetFormDialog open={formOpen} onClose={() => setFormOpen(false)} onSubmit={handleSubmit} editData={editData} kpis={kpis} orgReportingType={orgRepType} setupError={formSetupError} onRetrySettings={loadFormSettings} />

      <AlertDialog open={!!deleteTarget} onOpenChange={v => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete Target?</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete &quot;{deleteTarget?.target_name}&quot;?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
