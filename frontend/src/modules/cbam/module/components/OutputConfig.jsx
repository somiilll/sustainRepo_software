import { Cog } from "lucide-react";
import { ConfigCard, ConfigField, Segmented } from "./Segmented";
import { PercentInput } from "./PercentInput";
import { IN_TYPES, OUT_TYPES, rowLabel } from "./processIo";
import { WasteGasConfig } from "./WasteGasConfig";

const USE_SCOPES = { route: "Fully used in this route", partial: "Partly used outside the route" };
const CARBON_OUTPUTS = ["final_product", "by_product", "co_product"];

const isIntermediate = (o) => o.type === "intermediate_product" && !!o.product_id;
const leavesWithCarbon = (o) => CARBON_OUTPUTS.includes(o.type) || (isIntermediate(o) && o.use_scope === "partial");

export const needsOutputConfig = (o) => o.type === "waste_gas" || isIntermediate(o) || (CARBON_OUTPUTS.includes(o.type) && !!o.product_id);

/** What happens to a product made here: whether an intermediate stays in the route, and the carbon that leaves with a product or waste (mass balance). */
export function OutputConfig({ io, set, products, tid }) {
  if (io.type === "waste_gas") return <WasteGasConfig io={io} set={set} products={products} exported tid={tid} />;
  return (
    <ConfigCard icon={Cog} title={rowLabel(io, io.type === "intermediate_product" ? IN_TYPES : OUT_TYPES, products)} hint={OUT_TYPES[io.type]} tone="output" tid={`${tid}-output`}>
      {isIntermediate(io) && (
        <ConfigField label="Where it is used" hint="If some leaves the route, the quantity used outside and the quantity each process uses are asked in Activity Data">
          <Segmented value={io.use_scope ?? "route"} options={USE_SCOPES} tid={`${tid}-use-scope`} onChange={(use_scope) => set({ use_scope })} />
        </ConfigField>
      )}
      {leavesWithCarbon(io) && (
        <ConfigField label="Carbon content (optional)" hint="Carbon that leaves with this product is not emitted, so it is taken off the direct emissions of this process">
          <PercentInput value={io.carbon_pct} onChange={(carbon_pct) => set({ carbon_pct })} tid={`${tid}-carbon`} />
        </ConfigField>
      )}
    </ConfigCard>
  );
}
