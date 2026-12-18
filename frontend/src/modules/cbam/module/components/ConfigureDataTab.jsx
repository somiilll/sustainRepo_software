import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { ProcessSection } from "./ProcessSection";
import { InputConfig, needsConfig } from "./InputConfig";
import { OutputConfig, needsOutputConfig } from "./OutputConfig";
import { JointProcessCard } from "./JointProcessCard";

/** How each electricity, fuel and heat input is tracked. No quantities here. */
export function ConfigureDataTab({ doc, upd, joint }) {
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const setOutput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, outputs: p.outputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const configurable = doc.processes.map((p, index) => ({ p, index, inputs: (p.inputs ?? []).filter((io) => needsConfig(io, doc.processes)), outputs: (p.outputs ?? []).filter(needsOutputConfig) })).filter((x) => x.inputs.length || x.outputs.length);
  const card = <JointProcessCard key="joint" doc={doc} joint={joint} upd={upd} />;
  if (!configurable.length) return [card, <Empty key="none" icon={<Settings2 size={22} />} title="Nothing to configure" body="Add processes with electricity, fuel, heat, raw material, purchased precursor inputs, or product outputs first." />];
  const heading = (text) => <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-soft">{text}</h4>;
  return [card, ...configurable.map(({ p, index, inputs, outputs }) => (
    <ProcessSection key={p.id} title={p.name} tid={`configure-${index}`}>
      {!!inputs.length && heading("Inputs")}
      {inputs.map((io, j) => <InputConfig key={io.id} io={io} set={setInput(p, io.id)} products={doc.products} processes={doc.processes} tid={`configure-${index}-${j}`} />)}
      {!!outputs.length && heading("Outputs")}
      {outputs.map((io, j) => <OutputConfig key={io.id} io={io} set={setOutput(p, io.id)} products={doc.products} tid={`configure-${index}-out-${j}`} />)}
    </ProcessSection>
  ))];
}
