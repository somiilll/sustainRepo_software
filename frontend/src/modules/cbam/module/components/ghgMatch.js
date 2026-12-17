const norm = (t) => (t ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const near = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

export const TRACKED = ["electricity", "fuel", "heat"];
export const METHODS = { submetering: "Process sub-metering", allocation: "Allocation method" };
const CATEGORY = { fuel: /stationary/i, electricity: /electric/i, heat: /heat|steam|cool/i };
const NOUN = { electricity: "Electricity", fuel: "Fuel", heat: "Heat" };
export const trackingLabel = (type) => `Method to track ${NOUN[type]} Consumption`;

/** The facility's GHG records that match an input. A fuel input gives one group for each chosen fuel. */
export function ghgMatches(io, records) {
  const inCategory = records.filter((r) => CATEGORY[io.type].test(r.category ?? ""));
  if (io.type === "fuel") return (io.fuels ?? []).map((fuel) => ({ label: fuel, records: inCategory.filter((r) => near(r.sub_category, fuel)) }));
  return [{ label: io.type === "electricity" ? "Purchased electricity" : "Purchased heat", records: inCategory }];
}
