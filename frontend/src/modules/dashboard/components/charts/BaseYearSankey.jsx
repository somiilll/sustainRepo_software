
import React, { useState } from 'react';
import {
  ResponsiveContainer,
  Sankey,
  Tooltip,
  Layer,
  Rectangle,
} from 'recharts';
import { SCOPE_COLORS } from '../../scopeColors';
import { formatNumber } from '../../services/numberFormat';

const SCOPE_PALETTE = {
  'Scope 1': SCOPE_COLORS.scope1,
  'Scope 2': SCOPE_COLORS.scope2,
  'Scope 3': SCOPE_COLORS.scope3,
  Biogenic: SCOPE_COLORS.biogenic,
};

function nodeColor(payload) {
  return SCOPE_PALETTE[payload?.scope] || '#78716C';
}

/**
 * NODE
 */
function SankeyNode({ x, y, width, height, payload }) {
  const color = nodeColor(payload);

  return (
    <Layer>
      <Rectangle
        x={x}
        y={y}
        width={width}
        height={height}
        fill={color}
        fillOpacity={payload?.side === 'base' ? 0.45 : 0.9}
      />
    </Layer>
  );
}

/**
 * LINK
 */
function SankeyLink({
  sourceX,
  targetX,
  sourceY,
  targetY,
  sourceControlX,
  targetControlX,
  linkWidth,
  payload,
  activeScope,
  setActiveScope,
}) {
  const color = SCOPE_PALETTE[payload?.scope] || '#A8A29E';

  const isActive =
    !activeScope || activeScope === payload?.scope;

  const path = `M${sourceX},${sourceY}
    C${sourceControlX},${sourceY}
    ${targetControlX},${targetY}
    ${targetX},${targetY}`;

  return (
    <path
      d={path}
      fill="none"
      stroke={color}
      strokeWidth={linkWidth}
      strokeOpacity={isActive ? 0.75 : 0.08}
      onMouseEnter={() => setActiveScope(payload?.scope)}
      onMouseLeave={() => setActiveScope(null)}
      style={{ cursor: 'pointer' }}
    />
  );
}

/**
 * MAIN
 */
export default function BaseYearSankey({
  nodes = [],
  links = [],
  height = 320,
}) {
  const [activeScope, setActiveScope] = useState(null);

  if (!nodes.length || !links.length) {
    return (
      <div className="flex items-center justify-center h-[260px] text-sm text-stone-400">
        No Sankey data
      </div>
    );
  }

  return (
    <div style={{ position: 'relative' }}>
      <ResponsiveContainer width="100%" height={height}>
        <Sankey
          data={{ nodes, links }}
          node={(p) => <SankeyNode {...p} />}
          link={(p) => (
            <SankeyLink
              {...p}
              activeScope={activeScope}
              setActiveScope={setActiveScope}
            />
          )}
          nodePadding={18}
          nodeWidth={12}
          margin={{ top: 10, right: 10, bottom: 10, left: 10 }}
        >
          <Tooltip
            contentStyle={{
              borderRadius: 10,
              border: '1px solid #E7E5E4',
              fontSize: 12,
            }}
            formatter={(v, _, p) => {
              const pl = p?.payload?.payload || p?.payload;

              if (pl?.base != null && pl?.current != null) {
                return [
                  `Base ${formatNumber(pl.base)} → Current ${formatNumber(pl.current)} tCO₂e`,
                  pl.scope,
                ];
              }

              return `${formatNumber(Number(v))} tCO₂e`;
            }}
          />
        </Sankey>
      </ResponsiveContainer>
    </div>
  );
}