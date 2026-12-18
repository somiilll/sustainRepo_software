import { fmt } from "../api";
import { isSharedInput } from "./allocation";
import { GhgTag, Num, UnitSelect } from "./QuantityFields";
import { QTY_UNITS } from "./processIo";
import { totalOf } from "./logItems";
import { ProcessSection } from "./ProcessSection";

const fromLog = (doc, id, total) => (doc.activity_logs ?? []).some((l) => l.key === `shared:${id}` && totalOf(l.values) != null && totalOf(l.values) === Number(total));

/** Raw materials and bought precursors with an allocation are asked once for the run. Each process gets its allocation % of the total. */
export function SharedInputs({ doc, upd }) {
  const groups = {};
  for (const p of doc.processes) {
    for (const io of (p.inputs ?? []).filter(isSharedInput)) {
      const g = groups[io.product_id] ??= { id: io.product_id, name: doc.products.find((x) => x.id === io.product_id)?.name ?? "Product", parts: [] };
      g.parts.push({ process: p.name, pct: Number(io.allocation_pct) || 0 });
    }
  }
  const shared = Object.values(groups);
  if (!shared.length) return null;
  const setTotal = (id, v) => upd({ shared_quantities: { ...doc.shared_quantities, [id]: v } });
  const setUnit = (id, unit) => upd({ shared_units: { ...doc.shared_units, [id]: unit } });
  return (
    <ProcessSection title="Shared inputs" subtitle="Asked once for the run and split between processes by their allocation %" tid="activity-shared">
      {shared.map((g) => {
        const total = doc.shared_quantities?.[g.id];
        const unit = doc.shared_units?.[g.id] ?? "t";
        return (
          <div key={g.id} className="flex flex-wrap items-center gap-3 border-t border-line py-2 first:border-t-0" data-testid={`shared-${g.id}`}>
            <span className="w-56 truncate text-sm font-medium">{g.name}</span>
            <Num value={total} onChange={(v) => setTotal(g.id, v)} placeholder="Total" testid={`shared-${g.id}-total`} />
            <UnitSelect value={unit} options={QTY_UNITS.mass} onChange={(u) => setUnit(g.id, u)} tid={`shared-${g.id}-unit`} />
            <GhgTag source={fromLog(doc, g.id, total) ? "log" : ""} />
            <span className="text-xs text-slate-500">{g.parts.map((x) => `${x.process} ${x.pct}%${total ? ` = ${fmt.n((total * x.pct) / 100, 3)} ${unit}` : ""}`).join(" · ")}</span>
          </div>
        );
      })}
    </ProcessSection>
  );
}
