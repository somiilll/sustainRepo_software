import { Empty, FormSection } from "../../ui";
import { Database } from "lucide-react";
import { IN_TYPES, OUT_TYPES, rowLabel } from "./processIo";
import { QuantityFields } from "./QuantityFields";

function DataRows({ title, types, isInput, items, products, streams, onChange, index }) {
  const key = isInput ? "inputs" : "outputs";
  if (!items.length) return null;
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-ink-soft">{title}</h4>
      {items.map((io, i) => (
        <div key={io.id} className="flex flex-wrap items-center gap-3 border-t border-line py-2 first:border-t-0" data-testid={`data-${key}-${index}-${i}`}>
          <span className="w-56 truncate text-sm font-medium">{rowLabel(io, types, products)} <span className="text-xs font-normal text-ink-soft">{types[io.type]}</span></span>
          <QuantityFields io={io} isInput={isInput} stream={streams.find((s) => s.id === io.id)} tid={`data-${key}-${index}-${i}`}
            set={(patch) => onChange({ [key]: items.map((x) => (x.id === io.id ? { ...x, ...patch } : x)) })} />
        </div>
      ))}
    </div>
  );
}

export function ActivityDataTab({ doc, upd }) {
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  if (!doc.processes.length) return <Empty icon={<Database size={22} />} title="No processes yet" body="Add processes and choose their inputs and outputs first." />;
  return doc.processes.map((p, i) => (
    <FormSection key={p.id} title={`Activity data · ${p.name}`} subtitle="Quantities for the reporting period. The finished or intermediate product quantity is the activity level.">
      <div className="grid gap-5">
        <DataRows title="Inputs" types={IN_TYPES} isInput items={p.inputs ?? []} products={doc.products} streams={doc.source_streams ?? []} onChange={(patch) => setProc(p.id, patch)} index={i} />
        <DataRows title="Outputs" types={OUT_TYPES} items={p.outputs ?? []} products={doc.products} streams={[]} onChange={(patch) => setProc(p.id, patch)} index={i} />
        {!(p.inputs?.length || p.outputs?.length) && <p className="text-xs text-ink-soft">Choose inputs and outputs in the Processes tab first.</p>}
      </div>
    </FormSection>
  ));
}
