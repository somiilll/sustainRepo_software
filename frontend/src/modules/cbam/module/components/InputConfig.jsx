import { Flame, PackageCheck, Thermometer, Zap } from "lucide-react";
import { Num } from "./QuantityFields";
import { FuelConfig } from "./FuelConfig";
import { ConfigCard, ConfigField, Segmented } from "./Segmented";
import { IN_TYPES, rowLabel } from "./processIo";
import { TRACKED } from "./ghgMatch";
import { TrackingBlock } from "./TrackingBlock";

const PRECURSORS = ["intermediate_product", "precursor_product"];
const ELECTRICITY_FACTORS = { cea: "CEA", own: "Own" };
const PRECURSOR_DATA = { verified: "Supplier's verified data", default: "Default value" };

export const isPurchasedPrecursor = (io) => PRECURSORS.includes(io.type) && (io.sources ?? []).includes("purchased");
export const needsConfig = (io) => TRACKED.includes(io.type) || isPurchasedPrecursor(io);

function ElectricityFactor({ io, set, tid }) {
  return (
    <ConfigField label="Emission factor" hint="Used to convert consumption to emissions">
      <Segmented value={io.ef_source} options={ELECTRICITY_FACTORS} tid={`${tid}-ef-source`} onChange={(ef_source) => set({ ef_source, ef: "" })} />
      {io.ef_source === "own" && <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF tCO₂e/MWh" w="w-40" testid={`${tid}-own-ef`} />}
    </ConfigField>
  );
}

function PrecursorData({ io, set, products, tid }) {
  return (
    <ConfigCard icon={PackageCheck} title={rowLabel(io, IN_TYPES, products)} hint="Purchased from a supplier" tid={`${tid}-precursor`}>
      <ConfigField label="Emission data" hint="Where the embedded emissions come from">
        <Segmented value={io.data_basis} options={PRECURSOR_DATA} tid={`${tid}-data-basis`} onChange={(data_basis) => set({ data_basis })} />
        {io.data_basis === "verified" && (
          <>
            <Num value={io.see_direct} onChange={(see_direct) => set({ see_direct })} placeholder="Direct SEE tCO₂e/t" w="w-44" testid={`${tid}-see-direct`} />
            <Num value={io.see_indirect} onChange={(see_indirect) => set({ see_indirect })} placeholder="Indirect SEE tCO₂e/t" w="w-44" testid={`${tid}-see-indirect`} />
            <Num value={io.sefa} onChange={(sefa) => set({ sefa })} placeholder="SEFA tCO₂e/t" w="w-36" testid={`${tid}-sefa`} />
          </>
        )}
      </ConfigField>
    </ConfigCard>
  );
}

const ICONS = { electricity: Zap, fuel: Flame, heat: Thermometer };

/** What a run asks for one input: how it is tracked and where its emission factor comes from. */
export function InputConfig({ io, set, products, tid }) {
  if (isPurchasedPrecursor(io)) return <PrecursorData io={io} set={set} products={products} tid={tid} />;
  return (
    <ConfigCard icon={ICONS[io.type]} title={rowLabel(io, IN_TYPES, products)} hint={io.type === "fuel" ? (io.fuels ?? []).join(", ") : undefined} tid={`${tid}-card`}>
      <TrackingBlock io={io} set={set} tid={tid} />
      {io.type === "electricity" && <ElectricityFactor io={io} set={set} tid={tid} />}
      {io.type === "fuel" && <FuelConfig io={io} set={set} tid={tid} />}
    </ConfigCard>
  );
}
