/** PCF-specific display helpers shared across pages. */

import { Factory, Leaf, Package, Recycle, Truck, Zap, Boxes } from "lucide-react";
import { Badge } from "../ui";

/** Life-cycle stage colours (fixed across every chart and bar). */
export const STAGE = {
  materials: {
    label: "Materials & components",
    color: "#7c3aed",
    icon: <Boxes size={15} />
  },
  packaging: {
    label: "Packaging",
    color: "#f59e0b",
    icon: <Package size={15} />
  },
  inbound_transport: {
    label: "Inbound transport",
    color: "#3b82f6",
    icon: <Truck size={15} />
  },
  manufacturing: {
    label: "Manufacturing",
    color: "#10b981",
    icon: <Factory size={15} />
  },
  distribution: {
    label: "Distribution",
    color: "#0d9488",
    icon: <Truck size={15} />
  },
  use: {
    label: "Use phase",
    color: "#334155",
    icon: <Zap size={15} />
  },
  eol: {
    label: "End of life",
    color: "#ea580c",
    icon: <Recycle size={15} />
  }
};
export const STAGE_ORDER = ["materials", "packaging", "inbound_transport", "manufacturing", "distribution", "use", "eol"];
export const unitLabel = u => u === "kg" ? "kg" : "unit";
export function DqrBadge({
  dqr
}) {
  if (!dqr) return <Badge tone="gray">No data</Badge>;
  const tone = dqr.overall <= 1.5 ? "green" : dqr.overall <= 2.0 ? "green" : dqr.overall <= 2.5 ? "amber" : "red";
  return <Badge tone={tone}>{dqr.rating} · {dqr.overall.toFixed(2)}</Badge>;
}
export function QualityBadge({
  q
}) {
  const map = {
    primary: ["Primary", "green"],
    official: ["Official", "blue"],
    calculated: ["Calculated", "blue"],
    indicative: ["Indicative", "amber"],
    custom: ["Custom", "purple"]
  };
  const [label, tone] = map[q || ""] ?? [q || "–", "gray"];
  return <Badge tone={tone} tiny>{label}</Badge>;
}
export function PriorityBadge({
  p
}) {
  return <Badge tone={p === "High" ? "red" : p === "Medium" ? "amber" : "gray"}>{p}</Badge>;
}
export function BoundaryBadge({
  b
}) {
  return <Badge tone={b === "cradle-to-grave" ? "purple" : "blue"}>{b === "cradle-to-grave" ? "Cradle-to-grave" : "Cradle-to-gate"}</Badge>;
}

/** Horizontal stacked bar of stage shares. */
export function StageBar({
  stages,
  height = 10
}) {
  const tot = stages.reduce((a, s) => a + Math.max(0, s.co2e), 0);
  if (!tot) return <div className="rounded-full bg-gray-100" style={{
    height
  }} />;
  return <div className="flex w-full overflow-hidden rounded-full bg-gray-100" style={{
    height
  }}>
      {stages.filter(s => s.co2e > 0).map(s => <span key={s.key} title={`${STAGE[s.key].label}: ${(s.co2e / tot * 100).toFixed(1)}%`} style={{
      width: `${s.co2e / tot * 100}%`,
      background: STAGE[s.key].color
    }} />)}
    </div>;
}
export function Mono({
  children
}) {
  return <span className="tabular-nums">{children}</span>;
}
export const LeafIcon = Leaf;