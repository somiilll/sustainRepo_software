export const IN_TYPES = {
  electricity: "Electricity", fuel: "Fuel", heat: "Heat", waste_gas: "Waste gases", flaring: "Flared gas", raw_material: "Raw material", intermediate_product: "Intermediate product", precursor_product: "Precursor product",
};
export const OUT_TYPES = {
  electricity: "Electricity", heat: "Heat", process_emissions: "Process emissions", waste_gas: "Waste gases", by_product: "By-product and waste",
  co_product: "Co-product", final_product: "Finished product", intermediate_product: "Intermediate product", precursor_product: "Precursor product",
};
export const PRODUCT_KIND = {
  raw_material: "raw", intermediate_product: "intermediate", precursor_product: "precursor", final_product: "final", by_product: "by_product", co_product: "co_product",
};
export const PRECURSOR_SOURCES = {
  self_route: "Self produced within this production route", self_separate: "Self produced using separate production route", purchased: "Purchased from a supplier",
};
export const ELECTRICITY_SOURCES = { grid: "Grid (Received from Grid)", private: "Private Supplier (Provided by directly connected installation)" };
export const UNITS = ["t", "kg", "g", "L", "kl", "m3", "Nm3"];
export const QTY_UNITS = { mass: ["t", "kg", "g"], electricity: ["MWh", "kWh", "GWh"], heat: ["TJ", "GJ", "MJ", "MWh"], wasteGas: ["TJ", "GJ", "MWh"] };
const MASS_TYPES = ["raw_material", "intermediate_product", "precursor_product", "final_product", "co_product", "by_product"];
/** Units a quantity of this input or output may be entered in. The first is the one the calculation uses. */
export const unitsOf = (type) => (MASS_TYPES.includes(type) ? QTY_UNITS.mass : QTY_UNITS[type] ?? null);
export const TIER_TONE = { none: "amber", custom: "purple", user: "gray", library: "blue" };
export const newRow = (type, uid) => ({ id: uid(), type });

export function rowLabel(io, types, products) {
  const product = products.find((p) => p.id === io.product_id)?.name;
  return product || types[io.type];
}
