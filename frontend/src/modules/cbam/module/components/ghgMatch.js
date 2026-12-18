const words = (t) => (t ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => w.replace(/s$/, ""));
/** Same fuel: every word of the shorter name is a whole word of the longer one. "Diesel" matches "Diesel oil" but not "Biodiesel". */
const near = (a, b) => {
  const x = words(a), y = words(b);
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return !!short.length && short.every((w) => long.includes(w));
};

export const TRACKED = ["electricity", "fuel", "heat"];
export const METHODS = {
  submetering: { label: "Process Level Monitoring", description: "Measured for this process alone" },
  allocation: { label: "Installation Level Monitoring", description: "Measured for the whole installation and split between processes by allocation %" },
};
const CATEGORY = { fuel: /stationary/i, electricity: /electric/i, heat: /heat|steam|cool/i };
const NOUN = { electricity: "Electricity", fuel: "Fuel", heat: "Heat", raw_material: "Raw Material", intermediate_product: "Precursor", precursor_product: "Precursor" };
/** The label names the item itself: the fuels of a fuel input, the product of a raw material or precursor. */
export const trackingLabel = (type, name) => `Method to track ${name || NOUN[type]} Consumption`;

/** True when a GHG record's period lies in the calendar year. Fiscal-year periods (FY 26-27) do not. */
export function inCalendarYear(period, year) {
  const p = String(period ?? "").trim();
  const month = p.match(/^(\d{4})-\d{2}$/), plain = p.match(/^(?:CY\s*)?(\d{4})$/i);
  return Number((month ?? plain)?.[1]) === Number(year);
}

/** The facility's GHG records that match an input, for one calendar year. A fuel input gives one group for each chosen fuel. */
export function ghgMatches(io, records, year) {
  const matching = records.filter((r) => CATEGORY[io.type].test(r.category ?? ""));
  const group = (label, rows) => ({ label, records: rows.filter((r) => inCalendarYear(r.period, year)), other: [...new Set(rows.filter((r) => !inCalendarYear(r.period, year)).map((r) => r.period))] });
  if (io.type === "fuel") return (io.fuels ?? []).filter((fuel) => !(io.custom_fuels ?? []).includes(fuel)).map((fuel) => group(fuel, matching.filter((r) => near(r.sub_category, fuel))));
  return [group(io.type === "electricity" ? "Purchased electricity" : "Purchased heat", matching)];
}
