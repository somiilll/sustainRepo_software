import { Empty, FormSection } from "../../ui";
import { Database } from "lucide-react";
import { IN_TYPES, OUT_TYPES, rowLabel } from "./processIo";
import { FuelQuantity, QuantityFields } from "./QuantityFields";

const Row = ({ label, kind, tid, children }) => (
  <div className="flex flex-wrap items-center gap-3 border-t border-line py-2 first:border-t-0" data-testid={tid}>
    <span className="w-56 truncate text-sm font-medium">{label} <span className="text-xs font-normal text-ink-soft">{kind}</span></span>{children}
  </div>
);

function FuelRows({ io, streams, set, tid }) {
  if (!io.fuels?.length) return <Row label="Fuel" kind="Choose fuels in the Processes tab" tid={tid} />;
  return io.fuels.map((fuel) => (
    <Row key={fuel} label={fuel} kind="Fuel" tid={`${tid}-${fuel}`}>
      <FuelQuantity datum={io.data?.[fuel]} stream={streams.find((s) => s.id === `${io.id}:${fuel}`)} tid={`${tid}-${fuel}`}
        set={(patch) => set({ data: { ...io.data, [fuel]: { ...io.data?.[fuel], ...patch } } })} />
    </Row>
  ));
}

function DataRows({ title, types, isInput, items, products, streams, onChange, index }) {
  const key = isInput ? "inputs" : "outputs";
  if (!items.length) return null;
  const setRow = (io) => (patch) => onChange({ [key]: items.map((x) => (x.id === io.id ? { ...x, ...patch } : x)) });
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-ink-soft">{title}</h4>
      {items.map((io, i) => {
        const tid = `data-${key}-${index}-${i}`;
        return io.type === "fuel"
          ? <FuelRows key={io.id} io={io} streams={streams} set={setRow(io)} tid={tid} />
          : <Row key={io.id} label={rowLabel(io, types, products)} kind={types[io.type]} tid={tid}><QuantityFields io={io} isInput={isInput} set={setRow(io)} tid={tid} /></Row>;
      })}
    </div>
  );
}

export function ActivityDataTab({ doc, upd }) {
  const setStep = (proc, id, patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, steps: p.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) })) });
  if (!doc.processes.length) return <Empty icon={<Database size={22} />} title="No processes yet" body="Add processes and choose their inputs and outputs first." />;
  return doc.processes.flatMap((p, pi) => p.steps.map((st, si) => (
    <FormSection key={st.id} title={`Activity data · ${p.name} › ${st.name}`} subtitle="Quantities for the reporting period. The finished or intermediate product quantity is the activity level.">
      <div className="grid gap-5">
        <DataRows title="Inputs" types={IN_TYPES} isInput items={st.inputs ?? []} products={doc.products} streams={doc.source_streams ?? []} onChange={(patch) => setStep(p, st.id, patch)} index={`${pi}-${si}`} />
        <DataRows title="Outputs" types={OUT_TYPES} items={st.outputs ?? []} products={doc.products} streams={[]} onChange={(patch) => setStep(p, st.id, patch)} index={`${pi}-${si}`} />
        {!(st.inputs?.length || st.outputs?.length) && <p className="text-xs text-ink-soft">Choose inputs and outputs in the Processes tab first.</p>}
      </div>
    </FormSection>
  )));
}
