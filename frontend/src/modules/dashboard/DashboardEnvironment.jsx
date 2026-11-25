/**
 * DashboardEnvironment — Environment overview: summary cards plus GHG, Energy, Water and Waste sections.
 * Data comes from the shared dashboard hook (environment-detail + esg-analytics).
 */
import React, { useMemo } from 'react';
import { format } from 'date-fns';
import { Cloud, Zap, Droplets, Trash2, RefreshCw, RadioTower } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useDashboardApi } from './hooks/useDashboardApi';
import { formatNumber } from './services/numberFormat';
import { pickVolumeUnit, pickMassUnit, inUnit } from './services/unitScale';
import { SCOPE_COLORS } from './scopeColors';

import StickyFilterBar from './components/filters/StickyFilterBar';
import SectionCard from './components/layout/SectionCard';
import MonthlyTrendChart from './components/charts/MonthlyTrendChart';
import StackedMonthlyBars from './components/charts/StackedMonthlyBars';
import SummaryCards, { ENV_COLORS } from './components/environment/SummaryCards';
import SectionHeader from './components/environment/SectionHeader';
import ProgressRow from './components/environment/ProgressRow';
import GhgCards from './components/environment/GhgCards';
import { summarizeEnvironment, sentenceCase } from './components/environment/environmentSummary';
import { sourceColor, WATER_COLORS } from './components/water/waterColors';
import { WASTE_COLORS } from './components/waste/wasteColors';
import { DashboardExportButton } from './pdf-export';

const EmptyChart = ({ message }) => <div className="flex h-48 items-center justify-center text-xs text-stone-400">{message}</div>;
const hasValues = (rows, keys) => rows.some((r) => keys.some((k) => (r[k] || 0) > 0));

function WaterBalance({ water }) {
  const rows = [
    { key: 'withdrawn', label: 'Withdrawal', color: WATER_COLORS.withdrawn },
    { key: 'consumed', label: 'Consumption', color: WATER_COLORS.consumed },
    { key: 'discharged', label: 'Discharge', color: WATER_COLORS.discharged },
    { key: 'recycled', label: 'Recycled', color: WATER_COLORS.recycled },
  ];
  if (!(water.withdrawn > 0)) return <EmptyChart message="No water data recorded" />;
  const unit = pickVolumeUnit(water.withdrawn);
  return (
    <div className="flex flex-1 flex-col justify-between gap-[18px]" data-testid="env-water-balance">
      {rows.map((r) => {
        const share = (water[r.key] / water.withdrawn) * 100;
        return <ProgressRow key={r.key} color={r.color} label={r.label} value={formatNumber(inUnit(water[r.key], unit))} unit={unit.unit}
          pct={share} caption={`${formatNumber(share, r.key === 'withdrawn' ? 0 : 2)}% of withdrawal`} testId={`env-water-${r.key}`} />;
      })}
    </div>
  );
}

function WaterSources({ sources }) {
  const total = sources.reduce((s, x) => s + x.value, 0);
  const max = Math.max(...sources.map((s) => s.value), 0) || 1;
  const unit = pickVolumeUnit(max);
  return (
    <div className="flex flex-1 flex-col justify-between gap-[18px]" data-testid="env-water-sources">
      {sources.map((s, i) => {
        return <ProgressRow key={s.name} color={sourceColor(s.name, i)} label={sentenceCase(s.name)} value={formatNumber(inUnit(s.value, unit))} unit={unit.unit}
          pct={(s.value / max) * 100} caption={`${formatNumber((s.value / total) * 100, 2)}% of listed sources`} />;
      })}
    </div>
  );
}

function WasteByType({ hazardous, nonHazardous }) {
  const rows = ['generated', 'recovered', 'disposed'].map((key) => ({
    key, label: sentenceCase(key), haz: hazardous?.[key] || 0, nonHaz: nonHazardous?.[key] || 0,
  }));
  const max = Math.max(...rows.map((r) => r.haz + r.nonHaz), 0) || 1;
  const unit = pickMassUnit(max);
  const types = [['Hazardous', WASTE_COLORS.hazardous], ['Non-hazardous', WASTE_COLORS.nonHazardous]];
  return (
    <div className="flex flex-1 flex-col" data-testid="env-waste-by-type">
      <div className="flex gap-4 text-xs text-stone-600">
        {types.map(([name, color]) => <span key={name} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />{name}</span>)}
      </div>
      <div className="mt-4 flex flex-1 flex-col justify-between gap-[18px]">
        {rows.map((r) => {
          const total = r.haz + r.nonHaz;
          return (
            <div key={r.key} data-testid={`env-waste-type-${r.key}`}>
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-700">{r.label}</span>
                <span className="tabular-nums"><b className="text-stone-900">{formatNumber(inUnit(total, unit))}</b><span className="ml-1 text-xs text-stone-400">{unit.unit}</span></span>
              </div>
              <div className="mt-2 flex h-2 gap-[2px] overflow-hidden rounded-full bg-stone-100" style={{ width: `${Math.max((total / max) * 100, total > 0 ? 2 : 0)}%` }}>
                <div style={{ width: `${total > 0 ? (r.haz / total) * 100 : 0}%`, backgroundColor: WASTE_COLORS.hazardous }} />
                <div style={{ width: `${total > 0 ? (r.nonHaz / total) * 100 : 0}%`, backgroundColor: WASTE_COLORS.nonHazardous }} />
              </div>
              <p className="mt-1.5 text-[11px] text-stone-400">Hazardous {formatNumber(inUnit(r.haz, unit))} · Non-hazardous {formatNumber(inUnit(r.nonHaz, unit))} {unit.unit}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardEnvironment({ data }) {
  const { getAuthHeader } = useAuth();
  const {
    loading, organization, facilities, selectedFacilities, setSelectedFacilities,
    dateRange, setDateRange, showFilters, setShowFilters,
    showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef, isLive,
  } = data;

  const { data: envDetail, loading: detailLoading } = useDashboardApi('environment-detail', dateRange, selectedFacilities, getAuthHeader);
  const { data: analytics, loading: analyticsLoading } = useDashboardApi('esg-analytics', dateRange, selectedFacilities, getAuthHeader);

  const summary = useMemo(() => summarizeEnvironment(analytics), [analytics]);
  const energy = analytics?.energy || [];
  const water = analytics?.water || [];
  const waste = analytics?.waste || [];

  const renewableTrend = useMemo(() => energy.map((e) => {
    const total = (e.renewable || 0) + (e.nonRenewable || 0);
    return { period: e.period, pct: total > 0 ? ((e.renewable || 0) / total) * 100 : 0, __hasData: total > 0 };
  }), [energy]);
  const intensityTrend = useMemo(() => {
    let cumulative = 0;
    return energy.map((e, i) => { cumulative += (e.renewable || 0) + (e.nonRenewable || 0); return { period: e.period, intensity: cumulative / (i + 1), __hasData: cumulative > 0 }; });
  }, [energy]);
  const waterUnit = pickVolumeUnit(Math.max(0, ...water.flatMap((w) => [w.withdrawn, w.consumed, w.discharged].map((v) => v || 0))));
  const waterTrend = useMemo(() => water.map((w) => ({
    period: w.period, withdrawn: inUnit(w.withdrawn, waterUnit), consumed: inUnit(w.consumed, waterUnit), discharged: inUnit(w.discharged, waterUnit),
  })), [water, waterUnit]);
  const wasteUnit = pickMassUnit(Math.max(0, ...waste.flatMap((w) => [w.generated, w.recovered, w.disposed].map((v) => v || 0))));
  const wasteTrend = useMemo(() => waste.map((w) => ({
    period: w.period, generated: inUnit(w.generated, wasteUnit), recovered: inUnit(w.recovered, wasteUnit), disposed: inUnit(w.disposed, wasteUnit),
  })), [waste, wasteUnit]);

  const series = {
    energy: [{ key: 'renewable', name: 'Renewable', color: ENV_COLORS.renewable }, { key: 'nonRenewable', name: 'Non-renewable', color: ENV_COLORS.energy }],
    renewable: [{ key: 'pct', name: 'Renewable share', color: ENV_COLORS.renewable }],
    intensity: [{ key: 'intensity', name: 'Rolling average', color: '#9A4A1E' }],
    water: [
      { key: 'withdrawn', name: 'Withdrawal', color: WATER_COLORS.withdrawn },
      { key: 'consumed', name: 'Consumption', color: WATER_COLORS.consumed },
      { key: 'discharged', name: 'Discharge', color: WATER_COLORS.discharged, dashed: true },
    ],
    waste: [
      { key: 'generated', name: 'Generated', color: WASTE_COLORS.generated },
      { key: 'recovered', name: 'Recovered', color: WASTE_COLORS.recovered },
      { key: 'disposed', name: 'Disposed', color: WASTE_COLORS.disposed },
    ],
  };

  const dateRangeLabel = dateRange.from && dateRange.to
    ? `${format(dateRange.from, 'MMM yyyy')} – ${format(dateRange.to, 'MMM yyyy')}` : 'All time';
  const liveBadge = isLive ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-100/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
      <RadioTower className="h-3 w-3" /> Live
    </span>
  ) : null;

  if (loading || detailLoading || analyticsLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-emerald-600" />
          <p className="text-sm text-stone-500">Loading Environment Dashboard...</p>
        </div>
      </div>
    );
  }

  const { emissions, energy: energyTotals, water: waterTotals, waste: wasteTotals } = summary;
  const waterHeadline = pickVolumeUnit(waterTotals.withdrawn);
  const wasteHeadline = pickMassUnit(wasteTotals.generated);

  return (
    <div className="space-y-6 pb-8" data-testid="dashboard-environment">
      <StickyFilterBar
        title={organization?.name ? `${organization.name} · Environment` : 'Environment Dashboard'}
        organizationLogo={organization?.logo}
        organizationName={organization?.name}
        subtitle={`Reporting: ${dateRangeLabel}`}
        liveBadge={liveBadge}
        showFilters={showFilters}
        setShowFilters={setShowFilters}
        filterProps={{ facilities, selectedFacilities, setSelectedFacilities, dateRange, setDateRange, showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef }}
        showExport={true}
        exportButton={
          <DashboardExportButton
            dashboardType="environment"
            data={{
              kpis: {
                total_emissions: { value: emissions.total }, net_emissions: { value: emissions.total },
                total_energy: { value: energyTotals.total }, water_withdrawn: { value: waterTotals.withdrawn },
                water_recycled_pct: { value: waterTotals.recycledPct }, waste_generated: { value: wasteTotals.generated },
                waste_recovered_pct: { value: wasteTotals.recoveredPct },
              },
              emissions: { total: emissions.total, net: emissions.total, scope1: emissions.s1, scope2: emissions.s2, scope3: emissions.s3 },
              energy: { total: energyTotals.total, renewable: energyTotals.renewable, non_renewable: energyTotals.total - energyTotals.renewable, renewable_pct: energyTotals.renewablePct },
              water: { withdrawn: waterTotals.withdrawn, recycled: waterTotals.recycled, recycled_pct: waterTotals.recycledPct, consumed: waterTotals.consumed, discharged: waterTotals.discharged },
              waste: { generated: wasteTotals.generated, recovered: wasteTotals.recovered, disposed: wasteTotals.disposed, recovered_pct: wasteTotals.recoveredPct },
              analytics: { envDetail, esgAnalytics: analytics },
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

      <SummaryCards summary={summary} />

      <SectionHeader icon={Cloud} color={SCOPE_COLORS.scope1} tint="#F6E8F1" title="Greenhouse gas emissions" testId="env-section-ghg"
        subtitle={`${formatNumber(emissions.total)} tCO₂e across Scope 1, 2 and 3`} to="/ghg/analysis" linkLabel="GHG dashboard" />
      <GhgCards detail={envDetail} />

      <SectionHeader icon={Zap} color={ENV_COLORS.energy} title="Energy" testId="env-section-energy"
        subtitle={`${formatNumber(energyTotals.total)} MWh consumed · ${formatNumber(energyTotals.renewablePct)}% renewable`} to="/environment/energy/analysis" linkLabel="Energy dashboard" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Energy consumption" subtitle="Monthly renewable vs non-renewable · MWh" accent={ENV_COLORS.energy} testId="section-energy-consumption">
          {hasValues(energy, ['renewable', 'nonRenewable'])
            ? <StackedMonthlyBars data={energy} series={series.energy} dateRange={dateRange} unit="MWh" height={240} compact testId="env-energy-chart" />
            : <EmptyChart message="No energy data recorded yet" />}
        </SectionCard>
        <SectionCard title="Renewable energy %" subtitle="Monthly renewable share · %" accent={ENV_COLORS.renewable} testId="section-renewable-pct">
          {hasValues(renewableTrend, ['pct'])
            ? <MonthlyTrendChart data={renewableTrend} series={series.renewable} dateRange={dateRange} yLabel="%" decimals={1} legendTop height={240} compact testId="env-renewable-chart" />
            : <EmptyChart message="No renewable energy data" />}
        </SectionCard>
        <SectionCard title="Energy intensity" subtitle="Average MWh per month (rolling)" accent="#9A4A1E" testId="section-energy-intensity">
          {hasValues(intensityTrend, ['intensity'])
            ? <MonthlyTrendChart data={intensityTrend} series={series.intensity} dateRange={dateRange} yLabel="MWh" legendTop height={240} compact testId="env-intensity-chart" />
            : <EmptyChart message="No energy intensity data" />}
        </SectionCard>
      </div>

      <SectionHeader icon={Droplets} color={ENV_COLORS.water} title="Water" testId="env-section-water"
        subtitle={`${formatNumber(inUnit(waterTotals.withdrawn, waterHeadline))} ${waterHeadline.unit} withdrawn · ${formatNumber(waterTotals.recycledPct)}% recycled`} to="/environment/water/analysis" linkLabel="Water dashboard" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Water balance" subtitle="Withdrawal → consumption → discharge → recycle" accent={WATER_COLORS.withdrawn} testId="section-water-balance" className="h-full" contentClassName="flex h-full flex-col">
          <WaterBalance water={waterTotals} />
        </SectionCard>
        <SectionCard title="Water withdrawal sources" subtitle="Breakdown by source type" accent={sourceColor('ground water')} testId="section-water-sources" className="h-full" contentClassName="flex h-full flex-col">
          {(envDetail?.water_sources || []).length > 0 ? <WaterSources sources={envDetail.water_sources} /> : <EmptyChart message="No water source data recorded" />}
        </SectionCard>
        <SectionCard title="Water trends" subtitle={`Monthly withdrawal, consumption and discharge · ${waterUnit.unit}`} accent={WATER_COLORS.discharged} testId="section-water-trends">
          {hasValues(waterTrend, ['withdrawn', 'consumed', 'discharged'])
            ? <MonthlyTrendChart data={waterTrend} series={series.water} dateRange={dateRange} yLabel={waterUnit.unit} legendTop height={240} compact testId="env-water-chart" />
            : <EmptyChart message="No water trend data" />}
        </SectionCard>
      </div>

      <SectionHeader icon={Trash2} color={ENV_COLORS.waste} title="Waste" testId="env-section-waste"
        subtitle={`${formatNumber(inUnit(wasteTotals.generated, wasteHeadline))} ${wasteHeadline.unit} generated · ${formatNumber(wasteTotals.recoveredPct)}% recovered`} to="/environment/waste/analysis" linkLabel="Waste dashboard" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Waste overview" subtitle={`Generated vs recovered vs disposed · ${wasteUnit.unit}`} accent={ENV_COLORS.waste} testId="section-waste-overview" className="h-full lg:col-span-2">
          {hasValues(wasteTrend, ['generated', 'recovered', 'disposed'])
            ? <StackedMonthlyBars data={wasteTrend} series={series.waste} dateRange={dateRange} unit={wasteUnit.unit} grouped height={300} testId="env-waste-chart" />
            : <EmptyChart message="No waste data recorded yet" />}
        </SectionCard>
        <SectionCard title="Hazardous vs non-hazardous" subtitle="Generated / recovered / disposed by waste type" accent={WASTE_COLORS.hazardous} testId="section-hazardous-waste" className="h-full" contentClassName="flex h-full flex-col">
          {(envDetail?.hazardous_waste?.generated || 0) + (envDetail?.non_hazardous_waste?.generated || 0) > 0
            ? <WasteByType hazardous={envDetail.hazardous_waste} nonHazardous={envDetail.non_hazardous_waste} />
            : <EmptyChart message="No waste type data" />}
        </SectionCard>
      </div>
    </div>
  );
}
