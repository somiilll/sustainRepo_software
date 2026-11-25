import React from 'react';
import { Cloud, Zap, Droplets, Trash2 } from 'lucide-react';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, pickMassUnit, inUnit } from '../../services/unitScale';
import { SCOPE_COLORS } from '../../scopeColors';
import { WATER_COLORS } from '../water/waterColors';
import { WASTE_COLORS } from '../waste/wasteColors';

export const ENV_COLORS = { ghg: SCOPE_COLORS.scope1, energy: '#D2783C', water: WATER_COLORS.withdrawn, waste: WASTE_COLORS.generated, renewable: '#489672' };

function Card({ icon: Icon, color, tint, label, title, value, unit, badge, testId }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-stone-200/70 bg-white p-5 shadow-sm" data-testid={testId}>
      <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: `linear-gradient(90deg, ${color}00, ${color}, ${color}00)` }} />
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: tint || `${color}1a`, color }}><Icon className="h-4 w-4" /></span>
        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color }}>{label}</span>
        {badge && (
          <span className="ml-auto text-right tabular-nums" data-testid={badge.testId}>
            <b className="text-lg" style={{ color: badge.color }}>{formatNumber(badge.pct)}</b><span className="ml-0.5 text-xs text-stone-400">%</span>
            <span className="block text-[10px] font-medium uppercase tracking-wider text-stone-400">{badge.label}</span>
          </span>
        )}
      </div>
      <p className="mt-4 text-xs text-stone-500">{title}</p>
      <p className="mt-1 tabular-nums"><span className="text-3xl font-bold text-stone-900">{value}</span><span className="ml-1.5 text-xs text-stone-400">{unit}</span></p>
    </div>
  );
}

export default function SummaryCards({ summary }) {
  const { emissions, energy, water, waste } = summary;
  const waterUnit = pickVolumeUnit(water.withdrawn);
  const wasteUnit = pickMassUnit(waste.generated);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="env-kpi-row">
      <Card icon={Cloud} color={ENV_COLORS.ghg} tint="#F6E8F1" label="Greenhouse gas" title="Total emissions" value={formatNumber(emissions.total)} unit="tCO₂e" testId="env-card-ghg" />
      <Card icon={Zap} color={ENV_COLORS.energy} label="Energy" title="Energy consumed" value={formatNumber(energy.total)} unit="MWh" testId="env-card-energy"
        badge={{ pct: energy.renewablePct, color: ENV_COLORS.renewable, label: 'Renewable', testId: 'env-renewable-share' }} />
      <Card icon={Droplets} color={ENV_COLORS.water} label="Water" title="Water withdrawal" value={formatNumber(inUnit(water.withdrawn, waterUnit))} unit={waterUnit.unit} testId="env-card-water"
        badge={{ pct: water.recycledPct, color: WATER_COLORS.recycled, label: 'Recycled', testId: 'env-water-recycled' }} />
      <Card icon={Trash2} color={ENV_COLORS.waste} label="Waste" title="Waste generated" value={formatNumber(inUnit(waste.generated, wasteUnit))} unit={wasteUnit.unit} testId="env-card-waste"
        badge={{ pct: waste.recoveredPct, color: WASTE_COLORS.recovered, label: 'Recovered', testId: 'env-waste-recovered' }} />
    </div>
  );
}
