import { IN_TYPES, OUT_TYPES, UNITS, rowLabel, unitsOf, QTY_UNITS } from "./processIo";
import { isDerivedInput, isSharedInput } from "./allocation";

export const FREQUENCIES = { monthly: "Monthly", quarterly: "Quarterly", annual: "Annual" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const UNIT_OF = { electricity: "MWh", heat: "TJ", waste_gas: "TJ", flaring: "Nm³", process_emissions: "tCO₂e" };
const TJ_PER = { TJ: 1, GJ: 1e-3, MWh: 0.0036 };

export function periodsOf(frequency, year) {
  if (frequency === "monthly") return MONTHS.map((label, i) => ({ key: `${year}-${String(i + 1).padStart(2, "0")}`, label }));
  if (frequency === "quarterly") return [1, 2, 3, 4].map((q) => ({ key: `${year}-Q${q}`, label: `Q${q}` }));
  return [{ key: String(year), label: String(year) }];
}

export const totalOf = (values = {}) => {
  const filled = Object.values(values).filter((v) => v !== "" && v != null);
  return filled.length ? filled.reduce((a, b) => a + Number(b), 0) : null;
};

const setRow = (doc, pid, key, rid, patch) => ({
  processes: doc.processes.map((p) => (p.id !== pid ? p : { ...p, [key]: (p[key] ?? []).map((x) => (x.id === rid ? { ...x, ...patch } : x)) })),
});

/** Everything the Data tab asks a quantity for, with how a logged total is written back to it. */
export function logItems(doc) {
  const items = [];
  const sharedSeen = new Set();
  for (const p of doc.processes) {
    for (const [key, types, isInput] of [["inputs", IN_TYPES, true], ["outputs", OUT_TYPES, false]]) {
      for (const io of p[key] ?? []) {
        if (isInput && (isDerivedInput(io, doc.processes) || (isSharedInput(io) && sharedSeen.has(io.product_id)))) continue;
        if (isInput && isSharedInput(io)) {
          sharedSeen.add(io.product_id);
          items.push({ key: `shared:${io.product_id}`, label: rowLabel(io, types, doc.products), group: "Shared inputs", unit: doc.shared_units?.[io.product_id] ?? "t", units: QTY_UNITS.mass,
            apply: (d, total, unit) => ({ shared_quantities: { ...d.shared_quantities, [io.product_id]: total }, shared_units: { ...d.shared_units, [io.product_id]: unit ?? "t" } }) });
        } else if (io.type === "fuel") {
          for (const fuel of io.fuels ?? []) {
            items.push({ key: `fuel:${io.id}:${fuel}`, label: fuel, group: p.name, unit: io.data?.[fuel]?.unit ?? "t",
              units: UNITS, apply: (d, total, unit) => setRow(d, p.id, key, io.id, { data: { ...io.data, [fuel]: { ...io.data?.[fuel], quantity: total, unit: unit ?? io.data?.[fuel]?.unit, quantity_source: "log" } } }) });
          }
        } else {
          const wasteGas = io.type === "waste_gas";
          const units = wasteGas ? QTY_UNITS.wasteGas : unitsOf(io.type);
          const patch = (total, unit) => (wasteGas
            ? { quantity: total === "" ? "" : total * TJ_PER[unit ?? "TJ"], energy_value: total, wg_unit: unit ?? "TJ", volume_nm3: undefined, ncv_mj_nm3: undefined }
            : { quantity: total, ...(units ? { unit: unit ?? units[0] } : {}) });
          items.push({ key: `row:${io.id}`, label: `${rowLabel(io, types, doc.products)}${isInput ? "" : " (output)"}`, group: p.name, unit: (wasteGas ? io.wg_unit : io.unit) ?? UNIT_OF[io.type] ?? "t", units,
            apply: (d, total, unit) => setRow(d, p.id, key, io.id, { ...patch(total, unit), quantity_source: "log", stock: undefined }) });
        }
      }
    }
  }
  return items;
}
