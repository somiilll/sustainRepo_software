import React, { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from 'recharts';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { SOURCE_COLORS } from './waterColors';

function Tip({ active, payload, unit }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div className="rounded-lg border border-stone-200 bg-white p-2.5 text-xs shadow-lg">
      <p className="font-semibold text-stone-700">{p.payload.name}</p>
      <p className="font-semibold text-stone-900">{formatNumber(Number(p.value))} {unit}</p>
    </div>
  );
}

/** `destinations` is [{name, value}] in kilolitres; shown as horizontal bars in one auto-scaled unit. */
const X_AXIS_H = 28;

/** `destinations` is [{name, value}] in kilolitres; shown as horizontal bars in one auto-scaled unit. */
export default function DischargeDestinations({ destinations, height = 280 }) {
  const unit = pickVolumeUnit(Math.max(0, ...destinations.map((d) => d.value)));
  const data = useMemo(() => destinations.map((d) => ({ name: d.name, value: inUnit(d.value, unit) })), [destinations, unit]);
  const colors = data.map((_, i) => SOURCE_COLORS[i % SOURCE_COLORS.length]);
  return (
    <div className="flex" style={{ height }} data-testid="discharge-destinations">
      <ul className="flex w-[140px] shrink-0 flex-col" style={{ height: height - X_AXIS_H }}>
        {data.map((d, i) => (
          <li key={d.name} className="flex flex-1 items-center gap-2 pr-2 text-xs leading-tight text-stone-700" data-testid={`discharge-label-${i}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[i] }} />
            <span>{d.name}</span>
          </li>
        ))}
      </ul>
      <div className="min-w-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 88, left: 8, bottom: 0 }}>
            <CartesianGrid stroke="#EFEDEA" horizontal={false} />
            <XAxis type="number" height={X_AXIS_H} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#78716C' }} tickFormatter={(v) => formatNumber(v, 0)} />
            <YAxis type="category" dataKey="name" hide />
            <Tooltip cursor={{ fill: 'rgba(0,0,0,0.03)' }} content={<Tip unit={unit.unit} />} />
            <Bar dataKey="value" barSize={28} radius={[0, 6, 6, 0]}>
              {data.map((d, i) => <Cell key={d.name} fill={colors[i]} />)}
              <LabelList dataKey="value" position="right" fontSize={12} fontWeight={700} fill="#1C1917" formatter={(v) => `${formatNumber(v)} ${unit.unit}`} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
