import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { ProcessSection } from "./ProcessSection";
import { InputConfig, needsConfig } from "./InputConfig";

/** How each electricity, fuel and heat input is tracked. No quantities here. */
export function ConfigureDataTab({ doc, upd }) {
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const configurable = doc.processes.map((p, index) => ({ p, index, inputs: (p.inputs ?? []).filter((io) => needsConfig(io, doc.processes)) })).filter((x) => x.inputs.length);
  if (!configurable.length) return <Empty icon={<Settings2 size={22} />} title="Nothing to configure" body="Add processes with electricity, fuel, heat, raw material or purchased precursor inputs first." />;
  return configurable.map(({ p, index, inputs }) => (
    <ProcessSection key={p.id} title={p.name} tid={`configure-${index}`}>
      <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-soft">Inputs</h4>
      {inputs.map((io, j) => <InputConfig key={io.id} io={io} set={setInput(p, io.id)} products={doc.products} processes={doc.processes} tid={`configure-${index}-${j}`} />)}
    </ProcessSection>
  ));
}
