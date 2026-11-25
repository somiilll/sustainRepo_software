/**
 * Waste Dashboard — Premium KPI cards + 7 charts
 * Reuses esg-analytics + environment-detail APIs.
 */
import React, { useEffect, useState, useMemo } from 'react';
import axios from 'axios';
import { format } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';

import StickyFilterBar from './components/filters/StickyFilterBar';
import SectionCard from './components/layout/SectionCard';
import KpiCard from './components/kpi/KpiCard';
import MonthlyTrendChart from './components/charts/MonthlyTrendChart';
import { DashboardExportButton } from './pdf-export';
import {
  Trash2, Recycle, FlameKindling, RefreshCw,
} from 'lucide-react';
import { formatNumber } from './services/numberFormat';
import { pickMassUnit, inUnit } from './services/unitScale';
import { previousRange, pctChange } from './services/previousPeriod';
import { useDashboardApi } from './hooks/useDashboardApi';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

/* ── colours ───────────────────────────────── */
const STONE  = { 500: '#78716c', 400: '#a8a29e' };
const GREEN  = { 500: '#059669', 400: '#34d399' };
const RED    = { 500: '#ef4444', 400: '#f87171' };
const AMBER  = { 500: '#f59e0b', 400: '#fbbf24' };
const ORANGE = { 500: '#f97316' };

function EmptyChart({ message = 'No data available' }) {
  return <div className="flex items-center justify-center h-48 text-xs text-stone-400">{message}</div>;
}

/* ── Waste Flow Card ───────────────────────── */
function WasteFlowCard({ hazardous, nonHazardous }) {
  const totalG = (hazardous?.generated || 0) + (nonHazardous?.generated || 0);
  const totalR = (hazardous?.recovered || 0) + (nonHazardous?.recovered || 0);
  const totalD = (hazardous?.disposed || 0) + (nonHazardous?.disposed || 0);
  if (totalG <= 0) return <EmptyChart message="No waste flow data" />;

  const bars = [
    { label: 'Waste Generated', value: totalG, color: STONE[500], pct: 100 },
    { label: 'Recovered', value: totalR, color: GREEN[500], pct: (totalR / totalG) * 100 },
    { label: 'Disposed', value: totalD, color: RED[400], pct: (totalD / totalG) * 100 },
  ];

  return (
    <div className="space-y-3.5 py-2" data-testid="waste-flow">
      {bars.map((b, i) => (
        <div key={b.label}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-stone-700 flex items-center gap-1.5">
              {i > 0 && <span className="text-stone-300">↓</span>}
              {b.label}
            </span>
            <span className="text-xs font-semibold tabular-nums" style={{ color: b.color }}>
              {formatNumber(inUnit(b.value, pickMassUnit(b.value)))} {pickMassUnit(b.value).unit}
            </span>
          </div>
          <div className="h-3.5 rounded-full bg-stone-100 overflow-hidden">
            <div className="h-full rounded-full transition-all duration-700"
              style={{ width: `${Math.max(b.pct, 0.5)}%`, backgroundColor: b.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function sumWaste(haz = {}, nhaz = {}) {
  const generated = (haz.generated || 0) + (nhaz.generated || 0);
  const recovered = (haz.recovered || 0) + (nhaz.recovered || 0);
  const disposed = (haz.disposed || 0) + (nhaz.disposed || 0);
  return { generated, recovered, disposed, recoveryRate: generated > 0 ? Math.min((recovered / generated) * 100, 100) : 0 };
}

/* ══════════════════════════════════════════════ */
export default function DashboardWaste({ data }) {
  const { getAuthHeader } = useAuth();
  const {
    dateRange, setDateRange, organization, facilities,
    selectedFacilities, setSelectedFacilities,
    showFilters, setShowFilters,
    showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef,
  } = data;

  const [esgAnalytics, setEsgAnalytics] = useState(null);
  const [envDetail, setEnvDetail] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!dateRange.from || !dateRange.to) return;
    const start = format(dateRange.from, 'yyyy-MM');
    const end = format(dateRange.to, 'yyyy-MM');
    const facParam = selectedFacilities.length > 0 ? `&facility_ids=${selectedFacilities.join(',')}` : '';
    const headers = getAuthHeader();

    setLoading(true);
    Promise.all([
      axios.get(`${API}/dashboard/esg-analytics?start_date=${start}&end_date=${end}${facParam}`, { headers })
        .then(r => r.data).catch(() => null),
      axios.get(`${API}/dashboard/environment-detail?start_date=${start}&end_date=${end}${facParam}`, { headers })
        .then(r => r.data).catch(() => null),
    ]).then(([analytics, detail]) => {
      setEsgAnalytics(analytics);
      setEnvDetail(detail);
    }).finally(() => setLoading(false));
  }, [dateRange, selectedFacilities, getAuthHeader]);

  /* ── derived ─────────────────────────────── */
  const waste = esgAnalytics?.waste || [];
  const haz = envDetail?.hazardous_waste || {};
  const nhaz = envDetail?.non_hazardous_waste || {};
  const wasteMonthly = envDetail?.waste_monthly || [];

  const previous = useMemo(() => previousRange(dateRange), [dateRange]);
  const { data: previousDetail } = useDashboardApi('environment-detail', previous?.range, selectedFacilities, getAuthHeader);
  const totals = useMemo(() => sumWaste(haz, nhaz), [haz, nhaz]);
  const previousTotals = useMemo(() => sumWaste(previousDetail?.hazardous_waste, previousDetail?.non_hazardous_waste), [previousDetail]);

  const unitFor = (rows, keys) => pickMassUnit(Math.max(0, ...rows.flatMap((r) => keys.map((k) => r[k] || 0))));
  const monthlyUnit = unitFor(waste, ['generated', 'recovered', 'disposed']);
  const monthlyTrend = useMemo(() => waste.map((w) => ({
    period: w.period,
    generated: inUnit(w.generated, monthlyUnit), recovered: inUnit(w.recovered, monthlyUnit), disposed: inUnit(w.disposed, monthlyUnit),
  })), [waste, monthlyUnit]);

  const generationUnit = unitFor(wasteMonthly, ['haz_generated', 'nhaz_generated']);
  const generationTrend = useMemo(() => wasteMonthly.map((m) => ({
    period: m.period, hazardous: inUnit(m.haz_generated, generationUnit), nonHazardous: inUnit(m.nhaz_generated, generationUnit),
  })), [wasteMonthly, generationUnit]);

  const recoveryUnit = unitFor(wasteMonthly, ['haz_recovered', 'nhaz_recovered']);
  const recoveryTrend = useMemo(() => wasteMonthly.map((m) => ({
    period: m.period, hazRecovered: inUnit(m.haz_recovered, recoveryUnit), nhazRecovered: inUnit(m.nhaz_recovered, recoveryUnit),
  })), [wasteMonthly, recoveryUnit]);

  const disposalUnit = unitFor(wasteMonthly, ['haz_disposed', 'nhaz_disposed']);
  const disposalTrend = useMemo(() => wasteMonthly.map((m) => ({
    period: m.period, hazDisposed: inUnit(m.haz_disposed, disposalUnit), nhazDisposed: inUnit(m.nhaz_disposed, disposalUnit),
  })), [wasteMonthly, disposalUnit]);

  const series = {
    trend: [
      { key: 'generated', name: 'Generated', color: STONE[500] },
      { key: 'recovered', name: 'Recovered', color: GREEN[500] },
      { key: 'disposed', name: 'Disposed', color: RED[500], dashed: true },
    ],
    generation: [
      { key: 'hazardous', name: 'Hazardous', color: RED[500] },
      { key: 'nonHazardous', name: 'Non-Hazardous', color: AMBER[500] },
    ],
    recovery: [
      { key: 'hazRecovered', name: 'Hazardous Recovered', color: RED[400] },
      { key: 'nhazRecovered', name: 'Non-Haz Recovered', color: GREEN[500] },
    ],
    disposal: [
      { key: 'hazDisposed', name: 'Hazardous Disposed', color: RED[500] },
      { key: 'nhazDisposed', name: 'Non-Haz Disposed', color: ORANGE[500] },
    ],
  };
  const hasData = (rows) => rows.some((r) => Object.keys(r).some((k) => k !== 'period' && r[k] > 0));

  const dateRangeLabel = dateRange.from && dateRange.to
    ? `${format(dateRange.from, 'MMM yyyy')} – ${format(dateRange.to, 'MMM yyyy')}`
    : 'All time';

  if (!dateRange.from || !dateRange.to) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-8 h-8 text-stone-500 animate-spin" />
          <p className="text-stone-500 text-sm">Loading Waste Dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8" data-testid="waste-dashboard">
      <StickyFilterBar
        title={organization?.name ? `${organization.name} · Waste` : 'Waste Dashboard'}
        organizationLogo={organization?.logo}
        organizationName={organization?.name}
        subtitle={`Reporting: ${dateRangeLabel}`}
        showFilters={showFilters}
        setShowFilters={setShowFilters}
        filterProps={{
          facilities, selectedFacilities, setSelectedFacilities,
          dateRange, setDateRange,
          showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef,
        }}
        showExport={true}
        exportButton={
          <DashboardExportButton
            dashboardType="waste"
            data={{
              waste: {
                generated: totals.generated,
                recovered: totals.recovered,
                disposed: totals.disposed,
                hazardous: { generated: haz.generated, recovered: haz.recovered, disposed: haz.disposed },
                nonHazardous: { generated: nhaz.generated, recovered: nhaz.recovered, disposed: nhaz.disposed },
              },
              analytics: esgAnalytics,
            }}
            organization={organization}
            dateRange={dateRange}
            facilities={facilities}
          />
        }
        dashboardType={data.dashboardType}
        setDashboardType={data.setDashboardType}
        esgSection={data.esgSection}
        setEsgSection={data.setEsgSection}
        showDashboardToggle={data.showDashboardToggle}
      />

      {/* ── KPI Row ────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" data-testid="waste-kpi-row">
        {[
          { key: 'generated', title: 'Total Generated', icon: Trash2, color: '#78716c' },
          { key: 'recovered', title: 'Total Recovered', icon: Recycle, color: '#059669' },
          { key: 'disposed', title: 'Total Disposed', icon: FlameKindling, color: '#ef4444' },
        ].map((card) => {
          const unit = pickMassUnit(totals[card.key]);
          return (
            <KpiCard key={card.key} title={card.title} value={inUnit(totals[card.key], unit)} unit={unit.unit}
              deltaPct={pctChange(totals[card.key], previousTotals[card.key])} comparisonLabel={previous?.label}
              invertedColor={card.key === 'recovered'} icon={card.icon} sparkColor={card.color} />
          );
        })}
        <KpiCard title="Recovery Rate" value={totals.recoveryRate} unit="%" invertedColor
          deltaPct={pctChange(totals.recoveryRate, previousTotals.recoveryRate)} comparisonLabel={previous?.label}
          icon={Recycle} sparkColor="#059669" />
      </div>

      {/* ── Row 1: Monthly Trend (large) ───── */}
      <SectionCard title="Monthly Waste Trend" subtitle="Generated, Recovered & Disposed" accent={STONE[500]} testId="section-waste-trend">
        {hasData(monthlyTrend)
          ? <MonthlyTrendChart data={monthlyTrend} series={series.trend} dateRange={dateRange} yLabel={monthlyUnit.unit} height={300} testId="waste-trend-chart" />
          : <EmptyChart message="No monthly waste data" />}
      </SectionCard>

      {/* ── Row 2: Haz vs Non-Haz + Recovery Trend ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Hazardous vs Non-Hazardous Trend" subtitle="Monthly generation comparison" accent={RED[500]} testId="section-haz-nhaz-trend">
          {hasData(generationTrend)
            ? <MonthlyTrendChart data={generationTrend} series={series.generation} dateRange={dateRange} yLabel={generationUnit.unit} height={260} testId="waste-generation-chart" />
            : <EmptyChart message="No monthly hazardous/non-hazardous data" />}
        </SectionCard>

        <SectionCard title="Waste Recovery Trend" subtitle="Monthly recovered by waste type" accent={GREEN[500]} testId="section-recovery-trend">
          {hasData(recoveryTrend)
            ? <MonthlyTrendChart data={recoveryTrend} series={series.recovery} dateRange={dateRange} yLabel={recoveryUnit.unit} height={260} testId="waste-recovery-chart" />
            : <EmptyChart message="No recovery trend data" />}
        </SectionCard>
      </div>

      {/* ── Row 3: Disposal Trend + Waste Flow ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Waste Disposal Trend" subtitle="Monthly disposed by waste type" accent={RED[500]} testId="section-disposal-trend">
          {hasData(disposalTrend)
            ? <MonthlyTrendChart data={disposalTrend} series={series.disposal} dateRange={dateRange} yLabel={disposalUnit.unit} height={260} testId="waste-disposal-chart" />
            : <EmptyChart message="No disposal trend data" />}
        </SectionCard>

        <SectionCard title="Waste Flow Overview" subtitle="Generated → Type → Recovery / Disposal" accent={STONE[400]} testId="section-waste-flow">
          <WasteFlowCard hazardous={haz} nonHazardous={nhaz} />
        </SectionCard>
      </div>
    </div>
  );
}
