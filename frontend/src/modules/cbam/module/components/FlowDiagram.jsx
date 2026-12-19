import { useLayoutEffect, useRef, useState } from "react";
import { D, COLORS, LEGEND, layoutDiagram } from "./flowDiagramLayout";
import { DiagramToolbar } from "./DiagramToolbar";
import { KIND_ICON } from "./diagramIcons";
import { downloadPdf, downloadPng } from "./diagramExport";
import { Defs, G, Svg, SvgText, Title } from "./svgParts";

const short = (t, n = 18) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Split a process name over up to three lines. */
function wrap(name, max = 22) {
  const lines = [];
  name.split(/\s+/).forEach((w) => {
    if (lines.length && `${lines[lines.length - 1]} ${w}`.length <= max) lines[lines.length - 1] += ` ${w}`;
    else lines.push(w);
  });
  return lines.slice(0, 3).map((l, i, a) => (i === 2 && lines.length > 3 ? `${l}…` : l)).filter(Boolean);
}

const ArrowHeads = () => (
  <Defs>
    {Object.entries(COLORS).map(([k, c]) => (
      <marker key={k} id={`dg-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill={c} /></marker>
    ))}
  </Defs>
);

const Legend = () => LEGEND.map(([k, label], i) => {
  const Icon = KIND_ICON[k];
  return (
    <G key={k} transform={`translate(${D.left + (i % 4) * 175}, ${36 + Math.floor(i / 4) * 24})`}>
      <circle r={9} fill="#fff" stroke={COLORS[k]} strokeWidth={1.5} />
      <Icon x={-5.5} y={-5.5} size={11} strokeWidth={2.4} color={COLORS[k]} />
      <SvgText x={16} y={4} fontSize={13} fill={COLORS[k]}>{label}</SvgText>
    </G>
  );
});

function Marker({ type, tip, x, y, toY }) {
  const Icon = KIND_ICON[type];
  return (
    <G data-testid={`diagram-marker-${type}`}>
      <Title>{tip}</Title>
      <line x1={x} x2={x} y1={y} y2={toY} stroke={COLORS[type]} strokeWidth={1.8} markerEnd={`url(#dg-${type})`} />
      <circle cx={x} cy={y} r={11} fill="#fff" stroke={COLORS[type]} strokeWidth={1.8} />
      <Icon x={x - 6.5} y={y - 6.5} size={13} strokeWidth={2.4} color={COLORS[type]} />
    </G>
  );
}

/** A label of at most two lines of about `max` characters. */
function labelLines(text, max) {
  const words = (text || "Product").split(/\s+/), lines = [];
  words.forEach((w) => {
    const cut = w.length > max ? `${w.slice(0, max - 1)}…` : w;
    if (lines.length && `${lines[lines.length - 1]} ${cut}`.length <= max) lines[lines.length - 1] += ` ${cut}`;
    else lines.push(cut);
  });
  return lines.length > 2 ? [lines[0], `${lines.slice(1).join(" ").slice(0, max - 1)}…`] : lines;
}

const Lines = ({ x, y, lines, anchor, kind, bold, size }) => lines.map((l, i) => (
  <SvgText key={i} x={x} y={y + (i - (lines.length - 1) / 2) * (size + 2) + size / 3} fontSize={size} fontWeight={bold ? 700 : 400} textAnchor={anchor} fill={COLORS[kind]}>{l}</SvgText>
));

const SIDE_LEN = 56;

/** A product that crosses the route boundary on the side of its box: the arrow leaves (or enters) the box edge, the icon and the name follow. */
function SideStub({ x, y, sign, kind, label, tip, incoming }) {
  const Icon = KIND_ICON[kind], final = kind === "final_product";
  const cx = x + sign * (SIDE_LEN + 12), start = incoming ? x + sign * (SIDE_LEN + 2) : x, end = incoming ? x : x + sign * SIDE_LEN;
  return (
    <G data-testid={`diagram-side-${incoming ? "in" : "out"}-${kind}`}>
      <Title>{tip}</Title>
      <line x1={start} x2={end} y1={y} y2={y} stroke={COLORS[kind]} strokeWidth={final ? 2.4 : 1.8} markerEnd={`url(#dg-${kind})`} />
      <circle cx={cx} cy={y} r={10} fill="#fff" stroke={COLORS[kind]} strokeWidth={1.6} />
      <Icon x={cx - 6} y={y - 6} size={12} strokeWidth={2.4} color={COLORS[kind]} />
      <Lines x={cx + sign * 17} y={y} lines={labelLines(label, 14)} anchor={sign > 0 ? "start" : "end"} kind={kind} bold={final} size={11} />
    </G>
  );
}

const BELOW_X = { 1: [100], 2: [58, 142], 3: [34, 100, 166] };

/** A product under the box: it comes in from below (up) or leaves downwards. */
function BelowStub({ x, y, dir, kind, label, tip, chars }) {
  const Icon = KIND_ICON[kind];
  const far = y + (dir === "up" ? 36 : 30), cy = dir === "up" ? far : far + 14;
  return (
    <G>
      <Title>{tip}</Title>
      <line x1={x} x2={x} y1={dir === "up" ? far : y} y2={dir === "up" ? y : far} stroke={COLORS[kind]} strokeWidth={1.8} markerEnd={`url(#dg-${kind})`} />
      <circle cx={x} cy={cy} r={10} fill="#fff" stroke={COLORS[kind]} strokeWidth={1.6} />
      <Icon x={x - 6} y={cy - 6} size={12} strokeWidth={2.4} color={COLORS[kind]} />
      <Lines x={x} y={cy + 24} lines={labelLines(label, chars)} anchor="middle" kind={kind} size={10} />
    </G>
  );
}

const sideYs = (n, y0) => { const gap = n > 1 ? Math.min(36, 84 / (n - 1)) : 0; return Array.from({ length: n }, (_, k) => y0 + D.h / 2 + (k - (n - 1) / 2) * gap); };

function belowItems(items) {
  if (items.length <= 3) return items;
  const more = items.slice(2);
  return [...items.slice(0, 2), { ...more[0], label: `+${more.length} more`, tip: more.map((m) => m.label).join("\n") }];
}

function ProcessBox({ n }) {
  const lines = wrap(n.runs > 1 ? `${n.proc.name} (${n.run})` : n.proc.name);
  const top = n.y + D.h / 2 - ((lines.length - 1) * 16) / 2 + 4;
  return (
    <G data-testid={`diagram-node-${n.key}`}>
      <Title>{n.tip}</Title>
      {n.markers.map((m, i) => <Marker key={m.type} {...m} x={n.x + 26 + i * 40} y={n.y - 40} toY={n.y} />)}
      <rect x={n.x} y={n.y} width={D.w} height={D.h} rx={14} fill="#fff" stroke="#374151" strokeWidth={1.3} />
      {lines.map((l, i) => <SvgText key={i} x={n.x + D.w / 2} y={top + i * 16} fontSize={13} textAnchor="middle" fill="#111827">{l}</SvgText>)}
      {sideYs(n.sideIn.length, n.y).map((y, i) => <SideStub key={`in-${i}`} x={n.dir === 1 ? n.x : n.x + D.w} y={y} sign={-n.dir} incoming {...n.sideIn[i]} />)}
      {sideYs(n.sideOut.length, n.y).map((y, i) => <SideStub key={`out-${i}`} x={n.dir === 1 ? n.x + D.w : n.x} y={y} sign={n.dir} {...n.sideOut[i]} />)}
      {belowItems(n.below).map((b, i, a) => <BelowStub key={`below-${i}`} x={n.x + BELOW_X[a.length][i]} y={n.y + D.h} chars={a.length === 3 ? 10 : 13} {...b} />)}
    </G>
  );
}

const StageBoxes = ({ boxes }) => boxes.map((b) => (
  <G key={b.id} data-testid={`diagram-stage-${b.id}`}>
    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill="none" stroke="#dc2626" strokeWidth={1.4} strokeDasharray="7 5" />
    <rect x={b.x + 14} y={b.y - 9} width={b.name.length * 7 + 16} height={18} fill="#fff" />
    <SvgText x={b.x + 22} y={b.y + 4} fontSize={12} fontWeight={600} fill="#dc2626">{b.name}</SvgText>
  </G>
));

function Edge({ e }) {
  const d = e.points.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const { x, y, anchor } = e.labelPos;
  const w = Math.min(e.label.length, 22) * 6 + 10;
  return (
    <G data-testid={`diagram-edge-${e.from}-${e.to}`}>
      <Title>{e.tip}</Title>
      <path d={d} fill="none" stroke={COLORS[e.kind]} strokeWidth={2.6} strokeLinejoin="round" markerEnd={`url(#dg-${e.kind})`} />
      {e.label && <rect x={x - w / 2} y={y - 11} width={w} height={15} rx={3} fill="#fff" fillOpacity={0.9} />}
      {e.label && <SvgText x={x} y={y} fontSize={10} textAnchor={anchor} fill="#374151">{short(e.label, 22)}</SvgText>}
    </G>
  );
}

function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function FlowDiagram({ doc, title = "Production route" }) {
  const layout = layoutDiagram(doc);
  const box = useRef(null);
  const [zoom, setZoom] = useState(null);
  const available = useWidth(box);
  const fit = available ? Math.min(1, (available - 32) / layout.width) : 1;
  const scale = zoom ?? fit;
  const svgEl = () => box.current.querySelector("svg");
  const run = (fn) => fn(svgEl(), layout.width, layout.height, title);
  return (
    <div className="rounded-xl border border-line bg-white" data-testid="flow-diagram">
      <DiagramToolbar scale={scale} onZoom={(f) => setZoom(Math.min(2.5, Math.max(0.2, scale * f)))} onFit={() => setZoom(null)} onActual={() => setZoom(1)}
        onPng={() => run(downloadPng)} onPdf={() => run(downloadPdf)} />
      <div ref={box} className="overflow-auto p-4">
        <Svg width={layout.width * scale} height={layout.height * scale} viewBox={`0 0 ${layout.width} ${layout.height}`} fontFamily="inherit">
          <ArrowHeads />
          <SvgText x={D.left} y={16} fontSize={14} fill="#6b7280">{title}</SvgText>
          <Legend />
          <StageBoxes boxes={layout.boxes} />
          {layout.edges.map((e) => <Edge key={`${e.from}-${e.to}`} e={e} />)}
          {layout.nodes.map((n) => <ProcessBox key={n.key} n={n} />)}
        </Svg>
      </div>
    </div>
  );
}
