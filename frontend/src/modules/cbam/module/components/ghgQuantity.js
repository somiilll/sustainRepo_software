// unit -> [kind, size in the base unit: t, m3 or MWh]
const SIZE = {
  t: ["mass", 1], kg: ["mass", 1e-3], g: ["mass", 1e-6], L: ["volume", 1e-3], kl: ["volume", 1], m3: ["volume", 1], Nm3: ["volume", 1],
  MWh: ["energy", 1], kWh: ["energy", 1e-3], GWh: ["energy", 1e3], GJ: ["energy", 1 / 3.6], TJ: ["energy", 1000 / 3.6],
};
const ALIAS = { l: "L", litre: "L", litres: "L", liter: "L", liters: "L", tonne: "t", tonnes: "t", ton: "t", tons: "t", nm3: "Nm3" };

const unitKey = (u) => {
  const s = String(u ?? "").trim().toLowerCase().replace("³", "3");
  return ALIAS[s] ?? Object.keys(SIZE).find((k) => k.toLowerCase() === s);
};
const kindOf = (u) => SIZE[u]?.[0];
const pick = (units, current) => (units.includes(current) ? current : units.includes("t") ? "t" : units[0]);

/** The total quantity of GHG records as one of the allowed units. A volume becomes a mass through the density (kg/L) when only mass units are allowed.
 *  A density entered for the fuel wins over the record's own (from the fuel database). */
export function ghgQuantity({ records, units, current, density }) {
  const rows = records.filter((r) => r.quantity !== null && r.quantity !== undefined && r.quantity !== "").map((r) => ({ q: Number(r.quantity), u: unitKey(r.unit), density: Number(density) > 0 ? Number(density) : Number(r.density) }));
  if (!rows.length) return { reason: "The GHG Data records have no quantity." };
  if (rows.some((r) => !r.u)) return { reason: "The GHG Data quantity is in a unit that cannot be converted." };
  const kind = kindOf(rows[0].u);
  if (rows.some((r) => kindOf(r.u) !== kind)) return { reason: "The GHG Data records use different kinds of units." };
  const base = rows.reduce((n, r) => n + r.q * SIZE[r.u][1], 0);
  const same = units.filter((u) => kindOf(u) === kind);
  if (same.length) {
    const unit = pick(same, current);
    return { quantity: base / SIZE[unit][1], unit };
  }
  if (kind !== "volume" || !units.some((u) => kindOf(u) === "mass")) return { reason: `This input cannot take a quantity in ${rows[0].u}.` };
  if (rows.some((r) => !(r.density > 0))) return { reason: "No density is known for this fuel. Enter it (kg/L) in Configure data to change the volume to kg, g or t." };
  const unit = pick(units, current);
  return { quantity: rows.reduce((n, r) => n + r.q * SIZE[r.u][1] * r.density, 0) / SIZE[unit][1], unit };
}
