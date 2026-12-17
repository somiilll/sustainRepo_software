import { Cog } from "lucide-react";
import { ConfigCard, ConfigField, Segmented } from "./Segmented";
import { IN_TYPES, rowLabel } from "./processIo";

const USE_SCOPES = { route: "Fully used in this route", partial: "Partly used outside the route" };

export const needsOutputConfig = (o) => o.type === "intermediate_product" && !!o.product_id;

/** Whether an intermediate product made here stays inside the system boundary. Partly outside means the quantities used must be entered. */
export function OutputConfig({ io, set, products, tid }) {
  return (
    <ConfigCard icon={Cog} title={rowLabel(io, IN_TYPES, products)} hint="Intermediate product made in this process" tid={`${tid}-output`}>
      <ConfigField label="Use of this product" hint="If some leaves the route, the quantity used outside and the quantity each process uses are asked in Activity Data">
        <Segmented value={io.use_scope ?? "route"} options={USE_SCOPES} tid={`${tid}-use-scope`} onChange={(use_scope) => set({ use_scope })} />
      </ConfigField>
    </ConfigCard>
  );
}
