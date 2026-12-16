export const IN_TYPES = { fuel: "Fuel", electricity: "Electricity", heat: "Heat", raw_material: "Raw material", intermediate_product: "Intermediate product" };
export const OUT_TYPES = { ...IN_TYPES, final_product: "Final product" };
export const PRODUCT_KIND = { raw_material: "raw", intermediate_product: "intermediate", final_product: "final" };
export const UNITS = ["t", "kg", "L", "kl", "m3", "Nm3"];
export const ELECTRICITY_SOURCES = { grid: "Grid", private: "Private", chp: "CHP" };
export const newRow = (isInput, uid) => ({ id: uid(), type: isInput ? "fuel" : "final_product" });
export const TIER_TONE = { none: "amber", custom: "purple", user: "gray", library: "blue" };
