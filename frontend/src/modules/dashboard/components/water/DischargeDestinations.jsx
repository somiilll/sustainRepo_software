import React, { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from 'recharts';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { SOURCE_COLORS } from './waterColors';

function wrap(name, max = 14) {
  const lines = [];
  let line = '';
  name.split(' ').forEach((w) => {
    if (line && `${line} ${w}`.length > max) { lines.push(line); line = w; } else { line = line ? `${line} ${w}` : w; }
  });
  if (line) lines.push(line);
  return lines;
}

function NameTick({ x, y, payload, colors }) {
  const lines = wrap(payload.value);
  return (
    <g transform={`translate(${x},${y})`}>
      <circle cx={-142} cy={0} r={4} fill={colors[payload.value]} />
      <text x={-132} y={0} dy={lines.length > 1 ? -2 : 4} fontSize={12} fill="#44403C">
        {lines.map((l, i) => <tspan key={l} x={-132} dy={i === 0 ? undefined : 16}>{l}</tspan>)}
      </text>
    </g>
  );
}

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
export default function DischargeDestinations({ destinations, height = 280 }) {
  const unit = pickVolumeUnit(Math.max(0, ...destinations.map((d) => d.value)));
  const data = useMemo(() => destinations.map((d) => ({ name: d.name, value: inUnit(d.value, unit) })), [destinations, unit]);
  const colors = Object.fromEntries(data.map((d, i) => [d.name, SOURCE_COLORS[i % SOURCE_COLORS.length]]));
  return (
    <div data-testid="discharge-destinations">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 56, left: 0, bottom: 4 }}>
          <CartesianGrid stroke="#EFEDEA" horizontal={false} />
          <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#78716C' }} tickFormatter={(v) => formatNumber(v, 0)} />
          <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} tick={<NameTick colors={colors} />} />
          <Tooltip cursor={{ fill: 'rgba(0,0,0,0.03)' }} content={<Tip unit={unit.unit} />} />
          <Bar dataKey="value" barSize={28} radius={[0, 6, 6, 0]}>
            {data.map((d) => <Cell key={d.name} fill={colors[d.name]} />)}
            <LabelList dataKey="value" position="right" content={({ x, y, width, height: h, value }) => (
              <text x={x + width + 10} y={y + h / 2} dy={4} fontSize={12} fontWeight={700} fill="#1C1917">
                {formatNumber(value)}<tspan fontSize={10} fontWeight={400} fill="#A8A29E" dx={3}>{unit.unit}</tspan>
              </text>
            )} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
