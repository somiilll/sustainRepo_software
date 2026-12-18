import { Wind } from "lucide-react";
import { Num } from "./QuantityFields";
import { ConfigCard, ConfigField } from "./Segmented";
import { ENERGY_EF_UNITS } from "./fuelUnits";
import { IN_TYPES, OUT_TYPES, rowLabel } from "./processIo";
import { NCV_LABELS, ncvOf, tjFromVolume } from "./wasteGas";

/** What the waste gas is worth in energy and emissions. The user enters every value. The volume is entered in Activity Data. */
export function WasteGasConfig({ io, set, products, exported = false, tid }) {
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
      <ConfigField label="Emission factor" hint="Used for the emissions of this gas where it is burned. Enter the value from your monitoring plan">
        <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF" w="w-32" testid={`${tid}-ef`} />
        <select className="input w-32" value={io.ef_unit ?? "tCO2/TJ"} onChange={(e) => set({ ef_unit: e.target.value })} data-testid={`${tid}-ef-unit`}>
          {Object.entries(ENERGY_EF_UNITS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </ConfigField>
      {exported && (
        <ConfigField label="Correction factor" hint="Applied to the emissions of waste gas sent to another process, to avoid counting them twice">
          <Num value={io.corr} onChange={(corr) => set({ corr })} placeholder="Factor" w="w-32" testid={`${tid}-corr`} />
        </ConfigField>
      )}
    </ConfigCard>
  );
}
