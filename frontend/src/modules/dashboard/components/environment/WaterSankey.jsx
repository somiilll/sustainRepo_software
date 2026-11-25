import React from 'react';
import { formatNumber } from '../../services/numberFormat';
import { pickVolumeUnit, inUnit } from '../../services/unitScale';
import { WATER_COLORS } from '../water/waterColors';

const W = 400;
const BAR = 10;
const LEFT_X = 12;
const RIGHT_X = 200;
const TOP = 34;
const USABLE = 230;
const GAP = 16;
const MIN_H = 7;

/** Flow from withdrawal into consumption, discharge, recycled and the unaccounted remainder (all in kilolitres). */
export default function WaterSankey({ withdrawn, consumed, discharged, recycled }) {
  const unit = pickVolumeUnit(withdrawn);
  const notAccounted = Math.max(withdrawn - consumed - discharged - recycled, 0);
  const targets = [
    { key: 'consumed', label: 'Consumption', value: consumed, color: WATER_COLORS.consumed },
    { key: 'discharged', label: 'Discharge', value: discharged, color: WATER_COLORS.discharged },
    { key: 'recycled', label: 'Recycled', value: recycled, color: WATER_COLORS.recycled },
    { key: 'unaccounted', label: 'Not accounted', value: notAccounted, color: '#C9CCCB' },
  ];
  const scale = (USABLE - GAP * (targets.length - 1)) / withdrawn;
  let sourceY = TOP;
  let targetY = TOP;
  const nodes = targets.map((t) => {
    const flow = Math.max(t.value * scale, 0);
    const height = Math.max(flow, MIN_H);
    const node = { ...t, flow, height, sy: sourceY, ty: targetY };
    sourceY += flow;
    targetY += height + GAP;
    return node;
  });
  const barHeight = Math.max(sourceY - TOP, MIN_H);
  const midX = (LEFT_X + BAR + RIGHT_X) / 2;
  const fmt = (v) => `${formatNumber(inUnit(v, unit))} ${unit.unit}`;
  const h = React.createElement;
  const label = (x, y, props, text) => h('text', { x, y, fontSize: 11, fill: '#292524', ...props }, text);
  const parts = [
    h('rect', { key: 'bar', x: LEFT_X, y: TOP, width: BAR, height: barHeight, rx: 2, fill: WATER_COLORS.withdrawn }),
    label(LEFT_X, TOP - 12, { key: 'wl', fontWeight: 700 }, 'Withdrawal'),
    label(LEFT_X + 66, TOP - 12, { key: 'wv', fontSize: 10, fill: '#78716C' }, fmt(withdrawn)),
    ...nodes.map((n) => h('g', { key: n.key, 'data-testid': `env-sankey-${n.key}` },
      h('path', { fill: n.color, fillOpacity: 0.32, d: `M${LEFT_X + BAR},${n.sy} C${midX},${n.sy} ${midX},${n.ty} ${RIGHT_X},${n.ty} L${RIGHT_X},${n.ty + n.height} C${midX},${n.ty + n.height} ${midX},${n.sy + n.flow} ${LEFT_X + BAR},${n.sy + n.flow} Z` }),
      h('rect', { x: RIGHT_X, y: n.ty, width: BAR, height: n.height, rx: 2, fill: n.color }),
      label(RIGHT_X + BAR + 12, n.ty + n.height / 2 + 4, { fontWeight: 700 }, n.label),
      label(W - 4, n.ty + n.height / 2 + 4, { fontSize: 10, textAnchor: 'end', fill: '#78716C' }, fmt(n.value)))),
  ];
  return h('svg', { viewBox: `0 0 ${W} ${targetY - GAP + 16}`, className: 'w-full', role: 'img', 'aria-label': 'Water balance flow', 'data-testid': 'env-water-sankey' }, parts);
}
