import { Boxes, Cog, Flame, Fuel, PackageCheck, Pickaxe, Recycle, Wind, Zap } from "lucide-react";

/** One icon per kind of flow, used on the diagram and in its legend. */
export const KIND_ICON = {
  electricity: Zap, heat: Flame, fuel: Fuel, waste_gas: Wind,
  raw_material: Pickaxe, intermediate_product: Cog, precursor_product: Boxes, final_product: PackageCheck, by_product: Recycle, co_product: Recycle,
};
