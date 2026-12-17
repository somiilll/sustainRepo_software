const norm = (t) => (t ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const near = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

export const TRACKED = ["electricity", "fuel", "heat"];
export const METHODS = { submetering: "Process sub-metering", allocation: "Allocation method" };
const CATEGORY = { fuel: /stationary/i, electricity: /electric/i, heat: /heat|steam|cool/i };
const NOUN = { electricity: "Electricity", fuel: "Fuel", heat: "Heat" };
export const trackingLabel = (type) => `Method to track ${NOUN[type]} Consumption`;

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
  if (io.type === "fuel") return (io.fuels ?? []).map((fuel) => group(fuel, matching.filter((r) => near(r.sub_category, fuel))));
  return [group(io.type === "electricity" ? "Purchased electricity" : "Purchased heat", matching)];
}
