import { fmt } from "../api";
import { isSharedInput } from "./allocation";
import { GhgTag, Num, UnitSelect } from "./QuantityFields";
import { QTY_UNITS } from "./processIo";
import { totalOf } from "./logItems";

const fromLog = (doc, id, total) => (doc.activity_logs ?? []).some((l) => l.key === `shared:${id}` && totalOf(l.values) != null && totalOf(l.values) === Number(total));

/** The raw materials and bought precursors that have an allocation, with how each process takes its share. */
export function sharedGroups(doc) {
  const groups = {};
  for (const p of doc.processes) {
    for (const io of (p.inputs ?? []).filter(isSharedInput)) {
      const g = groups[io.product_id] ??= { id: io.product_id, name: doc.products.find((x) => x.id === io.product_id)?.name ?? "Product", parts: [] };
      g.parts.push({ process: p.name, pct: Number(io.allocation_pct) || 0 });
    }
  }
  return Object.values(groups);
}

/** Asked once for the run: each process takes its allocation % of the total. */
export function SharedInputs({ doc, upd, groups }) {
  const setTotal = (id, v) => upd({ shared_quantities: { ...doc.shared_quantities, [id]: v } });
  const setUnit = (id, unit) => upd({ shared_units: { ...doc.shared_units, [id]: unit } });
  return groups.map((g) => {
    const total = doc.shared_quantities?.[g.id];
    const unit = doc.shared_units?.[g.id] ?? "t";
    return (
      <div key={g.id} className="flex flex-wrap items-center gap-4 border-t border-slate-100 px-6 py-4 first:border-t-0" data-testid={`shared-${g.id}`}>
        <span className="w-64 truncate text-[15px] font-semibold text-slate-900">{g.name}</span>
        <Num value={total} onChange={(v) => setTotal(g.id, v)} placeholder="Total" testid={`shared-${g.id}-total`} />
        <UnitSelect value={unit} options={QTY_UNITS.mass} onChange={(u) => setUnit(g.id, u)} tid={`shared-${g.id}-unit`} />
        <GhgTag source={fromLog(doc, g.id, total) ? "log" : ""} />
        <span className="text-xs text-slate-500">{g.parts.map((x) => `${x.process} ${x.pct}%${total ? ` = ${fmt.n((total * x.pct) / 100, 3)} ${unit}` : ""}`).join(" · ")}</span>
      </div>
    );
  });
}
