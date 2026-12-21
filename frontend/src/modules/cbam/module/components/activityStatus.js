import { isDerivedInput, isSharedInput, isSharedIntermediate } from "./allocation";
import { QTY_UNITS, unitsOf } from "./processIo";

const MASS_FACTOR = { t: 1, kg: 1e-3, g: 1e-6 };
const GOODS = ["intermediate_product", "precursor_product", "final_product"];
const filled = (v) => v !== "" && v != null;
const isMass = (io) => unitsOf(io.type) === QTY_UNITS.mass;

/** The number of inputs and outputs of a process, counted the same way in Configure data and Activity Data. */
export const ioCounts = (p) => `${(p.inputs ?? []).length} in · ${(p.outputs ?? []).length} out`;

/** The inputs and outputs of a process that are asked for in Activity Data. */
export const shownRows = (p, doc) => ({
  inputs: (p.inputs ?? []).filter((io) => !isDerivedInput(io, doc.processes) && !isSharedInput(io)),
  outputs: p.outputs ?? [],
});

const fuelQuantities = (io) => (io.fuels ?? []).map((f) => filled(io.data?.[f]?.quantity));

/** How many of the quantities a process needs are filled in. A fully used intermediate output is optional. */
export function entryProgress(p, doc) {
  const { inputs, outputs } = shownRows(p, doc);
  const flags = [
    ...inputs.flatMap((io) => (io.type === "fuel" ? fuelQuantities(io) : [filled(io.quantity)])),
    ...outputs.filter((o) => !(o.type === "intermediate_product" && o.use_scope !== "partial")).map((o) => filled(o.quantity)),
  ];
  return { done: flags.filter(Boolean).length, total: flags.length };
}

const tonnes = (io) => (filled(io.quantity) ? Number(io.quantity) * (MASS_FACTOR[io.unit] ?? 1) : 0);
const share = (io) => (io.tracking === "allocation" && filled(io.allocation_pct) ? Number(io.allocation_pct) / 100 : 1);

/** Tonnes of an input of this process. A product made in the route or shared across the run is looked up where it is entered. */
function inputTonnes(io, doc) {
  if (isSharedInput(io)) return (Number(doc.shared_quantities?.[io.product_id]) || 0) * (MASS_FACTOR[doc.shared_units?.[io.product_id]] ?? 1) * share(io);
  if (isDerivedInput(io, doc.processes)) {
    const made = doc.processes.flatMap((q) => q.outputs ?? []).filter((o) => o.product_id === io.product_id && GOODS.includes(o.type));
    return made.reduce((a, o) => a + Math.max(tonnes(o) - (o.use_scope === "partial" && filled(o.outside_quantity) ? Number(o.outside_quantity) * (MASS_FACTOR[o.unit] ?? 1) : 0), 0), 0) * (isSharedIntermediate(io, doc.processes) ? share(io) : 1);
  }
  return tonnes(io);
}

/** Mass going in against the goods coming out, in tonnes. Null when there is nothing to compare. */
export function massCheck(p, doc) {
  const inT = (p.inputs ?? []).filter(isMass).reduce((a, io) => a + inputTonnes(io, doc), 0);
  const outT = (p.outputs ?? []).filter((o) => GOODS.includes(o.type)).reduce((a, io) => a + tonnes(io), 0);
  return inT > 0 && outT > 0 ? { inT, outT, ratio: (outT / inT) * 100 } : null;
}
