const COMMON = { fuel: "Fuel", electricity: "Electricity", heat: "Heat", raw_material: "Raw material", intermediate_product: "Intermediate product" };
export const IN_TYPES = { ...COMMON, precursor_product: "Precursor product" };
export const OUT_TYPES = { ...COMMON, final_product: "Final product", by_product: "By-product" };
export const PRODUCT_KIND = { raw_material: "raw", intermediate_product: "intermediate", final_product: "final", precursor_product: "precursor", by_product: "by_product" };
export const UNITS = ["t", "kg", "L", "kl", "m3", "Nm3"];
export const ELECTRICITY_SOURCES = { grid: "Grid", private: "Private", chp: "CHP" };
export const newRow = (isInput, uid) => ({ id: uid(), type: isInput ? "fuel" : "final_product" });
export const TIER_TONE = { none: "amber", custom: "purple", user: "gray", library: "blue" };
