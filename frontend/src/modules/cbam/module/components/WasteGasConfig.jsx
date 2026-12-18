import { Wind } from "lucide-react";
import { Num } from "./QuantityFields";
import { ConfigCard, ConfigField } from "./Segmented";
import { IN_TYPES, OUT_TYPES, rowLabel } from "./processIo";
import { NCV_LABELS, ncvOf, tjFromVolume } from "./wasteGas";

/** The net calorific value that turns a waste gas volume into energy. The volume itself is entered in Activity Data. */
export function WasteGasConfig({ io, set, products, tid }) {
  const change = (patch) => {
    const next = { ncv: ncvOf(io), ncv_unit: io.ncv_unit ?? "MJ/Nm3", ...patch };
    set({ ...patch, ncv_mj_nm3: undefined, ...(io.wg_unit && io.wg_unit !== "Nm3" ? {} : { quantity: tjFromVolume(io, next) }) });
  };
  return (
    <ConfigCard icon={Wind} title={rowLabel(io, { ...IN_TYPES, ...OUT_TYPES }, products)} hint="Waste gas" tone="heat" tid={`${tid}-waste-gas`}>
      <ConfigField label="Net calorific value (NCV)" hint="Converts the volume of waste gas into energy. Not needed if you enter the energy directly in TJ, GJ or MWh">
        <Num value={ncvOf(io)} onChange={(ncv) => change({ ncv })} placeholder="NCV" w="w-32" testid={`${tid}-ncv`} />
        <select className="input w-32" value={io.ncv_unit ?? "MJ/Nm3"} onChange={(e) => change({ ncv_unit: e.target.value })} data-testid={`${tid}-ncv-unit`}>
          {Object.entries(NCV_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </ConfigField>
    </ConfigCard>
  );
}
