import React from 'react';
import { formatNumber } from '../../services/numberFormat';
import { SCOPE_COLORS } from '../../scopeColors';
import SectionCard from '../layout/SectionCard';
import { sentenceCase } from './environmentSummary';

const SHADES = { scope1: ['#86306F', '#B05E97', '#D3A3C6', '#E8CDE0'], scope2: ['#0EA5E9', '#7DD3FC', '#BAE6FD'], scope3: ['#4F46E5', '#7C79F2', '#A5B4FC', '#C7D2FE'] };

const sumOf = (items) => items.reduce((total, item) => total + item.value, 0);
const pct = (value, total) => (total > 0 ? (value / total) * 100 : 0);

function ScopeBlock({ color, shades, title, subtitle, items: rawItems, grandTotal, testId }) {
  const items = [...rawItems].sort((a, b) => b.value - a.value);
  const total = sumOf(items);
  const max = Math.max(...items.map((i) => i.value), 0) || 1;
  return (
    <div className="rounded-xl border border-stone-100 bg-white p-4 shadow-sm" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
        <span className="text-sm font-semibold text-stone-800">{title}</span>
        <span className="text-xs text-stone-400">{subtitle}</span>
        <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: `${color}1a`, color }}>{formatNumber(pct(total, grandTotal), 1)}% of total</span>
        <span className="tabular-nums"><b className="text-lg text-stone-900">{formatNumber(total)}</b><span className="ml-1 text-xs text-stone-400">tCO₂e</span></span>
      </div>
      <ul className="mt-4 flex flex-col gap-3">
        {items.filter((i) => i.value > 0).map((item, idx) => (
          <li key={item.name} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_auto_auto] items-center gap-3 text-xs">
            <span className="text-stone-600">{sentenceCase(item.name)}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-stone-100"><span className="block h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, backgroundColor: shades[idx % shades.length] }} /></span>
            <span className="text-right font-semibold tabular-nums text-stone-800">{formatNumber(item.value)}</span>
            <span className="w-14 text-right tabular-nums text-stone-400">{formatNumber(pct(item.value, total), 2)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScopeStack({ scopes, total }) {
  return (
    <div className="mb-4" data-testid="ghg-scope-stack">
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full">{scopes.map((s) => <div key={s.name} style={{ width: `${pct(s.value, total)}%`, backgroundColor: s.color }} />)}</div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-stone-600">
        {scopes.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ backgroundColor: s.color }} />{s.name} <b className="tabular-nums text-stone-900">{formatNumber(s.value)}</b><span className="text-stone-400">{formatNumber(pct(s.value, total), 1)}%</span></span>
        ))}
      </div>
    </div>
  );
}

function TopSources({ hotspots, total, colorOf }) {
  const top = hotspots.slice(0, 5);
  return (
    <div className="mt-6" data-testid="ghg-top-sources">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Top emission sources · all scopes</p>
      <ol className="mt-4 flex flex-col gap-[11px]">
        {top.map((h, i) => (
          <li key={h.name} className="grid grid-cols-[1rem_minmax(0,1.3fr)_minmax(0,1.6fr)_3rem] items-center gap-3 text-xs">
            <span className="text-stone-400">{i + 1}</span>
            <span className="flex items-center gap-2 text-stone-700"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(h.name) }} />{sentenceCase(h.name)}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-stone-100"><span className="block h-full rounded-full" style={{ width: `${(h.value / (top[0]?.value || 1)) * 100}%`, backgroundColor: colorOf(h.name) }} /></span>
            <span className="text-right font-semibold tabular-nums text-stone-800">{formatNumber(pct(h.value, total), 1)}%</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function GhgCards({ detail }) {
  const scope1 = (detail?.scope1_breakdown || []).filter((i) => i.value > 0);
  const scope2 = (detail?.scope2_breakdown || []).filter((i) => i.value > 0);
  const upstream = detail?.scope3_upstream || [];
  const downstream = detail?.scope3_downstream || [];
  const hotspots = detail?.hotspots || [];
  const s1 = sumOf(scope1); const s2 = sumOf(scope2); const s3 = sumOf(upstream) + sumOf(downstream);
  const total = s1 + s2 + s3;
  const names1 = new Set(scope1.map((i) => i.name)); const names2 = new Set(scope2.map((i) => i.name));
  const colorOf = (name) => (names1.has(name) ? SCOPE_COLORS.scope1 : names2.has(name) ? SCOPE_COLORS.scope2 : SCOPE_COLORS.scope3);
  const stack = [{ name: 'Scope 1', value: s1, color: SCOPE_COLORS.scope1 }, { name: 'Scope 2', value: s2, color: SCOPE_COLORS.scope2 }, { name: 'Scope 3', value: s3, color: SCOPE_COLORS.scope3 }];
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <SectionCard title="Direct & indirect emissions" subtitle="Scope 1 and Scope 2 composition · tCO₂e" accent={SCOPE_COLORS.scope1} testId="section-scope-1-2">
        <div className="flex flex-col gap-6">
          <ScopeStack scopes={stack} total={total} />
          {s1 > 0 && <ScopeBlock color={SCOPE_COLORS.scope1} shades={SHADES.scope1} title="Scope 1" subtitle="Direct emissions" items={scope1} grandTotal={total} testId="ghg-scope1-block" />}
          {s2 > 0 && <ScopeBlock color={SCOPE_COLORS.scope2} shades={SHADES.scope2} title="Scope 2" subtitle="Indirect grid energy" items={scope2} grandTotal={total} testId="ghg-scope2-block" />}
        </div>
      </SectionCard>
      <SectionCard title="Value chain emissions" subtitle="Scope 3 composition · tCO₂e" accent={SCOPE_COLORS.scope3} testId="section-scope-3">
        <div className="flex flex-col gap-6">
          {upstream.length > 0 && <ScopeBlock color={SCOPE_COLORS.scope3} shades={SHADES.scope3} title="Scope 3" subtitle="Upstream" items={upstream} grandTotal={total} testId="ghg-scope3-upstream" />}
          {downstream.length > 0 && <ScopeBlock color={SCOPE_COLORS.scope3} shades={SHADES.scope3} title="Scope 3" subtitle="Downstream" items={downstream} grandTotal={total} testId="ghg-scope3-downstream" />}
          {s3 === 0 && <p className="py-6 text-center text-xs text-stone-400">No Scope 3 emissions recorded</p>}
        </div>
        {hotspots.length > 0 && <TopSources hotspots={hotspots} total={total} colorOf={colorOf} />}
      </SectionCard>
    </div>
  );
}
