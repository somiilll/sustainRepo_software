import { Flame, Fuel, Zap } from "lucide-react";
import { D, COLORS, LEGEND, layoutDiagram } from "./flowDiagramLayout";
import { Defs, G, Svg, SvgText } from "./svgParts";

const BUS_LABEL = { electricity: "Electricity", heat: "Heat", fuel: "Fuel" };
const BUS_ICON = { electricity: Zap, heat: Flame, fuel: Fuel };
const short = (t, n = 18) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

const ArrowHeads = () => (
  <Defs>
    {Object.entries(COLORS).map(([k, c]) => (
      <marker key={k} id={`dg-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill={c} /></marker>
    ))}
  </Defs>
);

const Legend = () => LEGEND.map(([k, label], i) => (
  <G key={k} transform={`translate(${D.left + (i % 3) * 200}, ${34 + Math.floor(i / 3) * 22})`}>
    <circle r={4} fill={COLORS[k]} /><SvgText x={10} y={4} fontSize={13} fill={COLORS[k]}>{label}</SvgText>
  </G>
));

function Bus({ layout }) {
  return layout.usedBus.map((t) => (
    <G key={t}>
      <line x1={D.left - 90} x2={layout.width + 20} y1={layout.busY[t]} y2={layout.busY[t]} stroke={COLORS[t]} strokeWidth={2} />
      <circle cx={D.left - 90} cy={layout.busY[t]} r={5} fill={COLORS[t]} />
      <SvgText x={D.left - 100} y={layout.busY[t] + 4} fontSize={11} textAnchor="end" fill="#374151">{BUS_LABEL[t]}</SvgText>
    </G>
  ));
}

function Marker({ type, x, y, toY }) {
  const Icon = BUS_ICON[type];
  return (
    <G data-testid={`diagram-marker-${type}`}>
      <line x1={x} x2={x} y1={y} y2={toY} stroke={COLORS[type]} strokeWidth={1.6} markerEnd={`url(#dg-${type})`} />
      <circle cx={x} cy={y} r={10} fill="#fff" stroke={COLORS[type]} strokeWidth={1.6} />
      <Icon x={x - 6} y={y - 6} size={12} strokeWidth={2.4} color={COLORS[type]} />
    </G>
  );
}

function ProcessBox({ n, layout }) {
  const mx = (i) => n.x + 26 + i * 36;
  return (
    <G data-testid={`diagram-node-${n.key}`}>
      {n.markers.map((t, i) => <Marker key={t} type={t} x={mx(i)} y={n.row === 0 ? layout.busY[t] : n.y - 40} toY={n.y} />)}
      <rect x={n.x} y={n.y} width={D.w} height={D.h} rx={14} fill="#fff" stroke="#374151" strokeWidth={1.2} />
      <foreignObject x={n.x + 8} y={n.y + 4} width={D.w - 16} height={D.h - 8}>
        <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 13, lineHeight: 1.25, color: "#111827" }}>{n.runs > 1 ? `${n.proc.name} (${n.run})` : n.proc.name}</div>
      </foreignObject>
      {n.externals.map((e, i) => <Stub key={`in-${i}`} x={n.x + 34 + i * 62} y={n.y + D.h} dir="up" kind={e.kind} label={e.label} />)}
      {n.outputs.map((o, i) => <Stub key={`out-${i}`} x={n.x + D.w - 34 - i * 62} y={n.y + D.h} dir="down" kind={o.kind} label={o.label} />)}
    </G>
  );
}

function Stub({ x, y, dir, kind, label }) {
  const far = y + 44;
  return (
    <G>
      {dir === "up" ? <line x1={x} x2={x} y1={far} y2={y} stroke={COLORS[kind]} strokeWidth={1.6} markerEnd={`url(#dg-${kind})`} />
        : <line x1={x} x2={x} y1={y} y2={far} stroke={COLORS[kind]} strokeWidth={1.6} markerEnd={`url(#dg-${kind})`} />}
      <SvgText x={x} y={far + 14} fontSize={10} textAnchor="middle" fill={COLORS[kind]}>{short(label || "Product", 16)}</SvgText>
    </G>
  );
}

const StageBoxes = ({ boxes }) => boxes.map((b) => (
  <G key={b.id ?? "process"} data-testid={`diagram-stage-${b.id}`}>
    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill="none" stroke="#dc2626" strokeWidth={1.4} strokeDasharray="7 5" />
    <rect x={b.x + 14} y={b.y - 9} width={b.name.length * 7 + 16} height={18} fill="#fff" />
    <SvgText x={b.x + 22} y={b.y + 4} fontSize={12} fontWeight={600} fill="#dc2626">{b.name}</SvgText>
  </G>
));

function Edge({ e }) {
  const d = e.points.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const mid = e.points.length === 2 ? [(e.points[0][0] + e.points[1][0]) / 2, e.points[0][1] + 14] : [(e.points[2][0] + e.points[3][0]) / 2, e.points[2][1] + 13];
  return (
    <G data-testid={`diagram-edge-${e.from}-${e.to}`}>
      <path d={d} fill="none" stroke={COLORS[e.kind]} strokeWidth={2.6} strokeLinejoin="round" markerEnd={`url(#dg-${e.kind})`} />
      {e.label && <SvgText x={mid[0]} y={mid[1]} fontSize={10} textAnchor="middle" fill="#374151">{short(e.label, 22)}</SvgText>}
    </G>
  );
}

export function FlowDiagram({ doc, title = "Production route" }) {
  const layout = layoutDiagram(doc);
  const bx = D.left - 60, by = layout.busY.electricity - 30, bh = layout.height - by + 60;
  return (
    <div className="overflow-auto rounded-xl border border-line bg-white p-4" data-testid="flow-diagram">
      <Svg width={layout.width + 60} height={layout.height + 110} fontFamily="inherit">
        <ArrowHeads />
        <SvgText x={D.left} y={16} fontSize={14} fill="#6b7280">{title}</SvgText>
        <Legend />
        <rect x={bx} y={by} width={layout.width - bx + 20} height={bh} rx={10} fill="none" stroke="#9ca3af" strokeDasharray="6 5" />
        <text transform={`translate(${bx - 8}, ${by + bh / 2}) rotate(-90)`} fontSize={10} textAnchor="middle" fill="#6b7280">Installation boundary</text>
        <StageBoxes boxes={layout.boxes} />
        <Bus layout={layout} />
        {layout.edges.map((e) => <Edge key={`${e.from}-${e.to}`} e={e} />)}
        {layout.nodes.map((n) => <ProcessBox key={n.key} n={n} layout={layout} />)}
      </Svg>
    </div>
  );
}
