import { ELECTRICITY_SOURCES, PRECURSOR_SOURCES } from "./processIo";

const productName = (products, id) => products.find((p) => p.id === id)?.name ?? "Product";

/** Hover text for a utility icon (electricity, heat, fuel) on a process. */
export function utilityTip(proc, type) {
  const rows = (proc.inputs ?? []).filter((i) => i.type === type);
  if (type === "fuel") return `Fuel: ${rows.flatMap((r) => r.fuels ?? []).join(", ") || "none chosen yet"}`;
  if (type === "electricity") return rows.map((r) => `Electricity: ${ELECTRICITY_SOURCES[r.source ?? "grid"]}`).join("\n");
  return "Heat input";
}

/** Hover text for a product that comes from outside the route or leaves it. */
export function supplyTip(io, products, verb) {
  const where = (io.sources ?? []).map((s) => PRECURSOR_SOURCES[s]).filter(Boolean).join(", ");
  return `${productName(products, io.product_id)} (${verb})${where ? `\nSource: ${where}` : ""}`;
}

/** Hover text for a process box: what goes in and what comes out. */
export function processTip(proc, products) {
  const list = (rows) => (rows ?? []).map((r) => (r.product_id ? productName(products, r.product_id) : r.type.replaceAll("_", " "))).join(", ") || "none";
  return `${proc.name}\nInputs: ${list(proc.inputs)}\nOutputs: ${list(proc.outputs)}`;
}
