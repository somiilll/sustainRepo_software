import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { ProcessSection } from "./ProcessSection";
import { InputConfig, needsConfig } from "./InputConfig";
import { OutputConfig, needsOutputConfig } from "./OutputConfig";

/** How each electricity, fuel and heat input is tracked. No quantities here. */
export function ConfigureDataTab({ doc, upd }) {
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const setOutput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, outputs: p.outputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const configurable = doc.processes.map((p, index) => ({ p, index, inputs: (p.inputs ?? []).filter((io) => needsConfig(io, doc.processes)), outputs: (p.outputs ?? []).filter(needsOutputConfig) })).filter((x) => x.inputs.length || x.outputs.length);
  if (!configurable.length) return <Empty icon={<Settings2 size={22} />} title="Nothing to configure" body="Add processes with electricity, fuel, heat, raw material, purchased precursor inputs, or product outputs first." />;
  const heading = (text, tone) => (
    <div className="mb-3 mt-1 flex items-center gap-3">
      <span className={`rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${tone}`}>{text}</span>
      <span className="h-px flex-1 bg-slate-200/80" />
    </div>
  );
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [
    <p key="intro" className="mb-5 mt-4 text-sm text-slate-500" data-testid="configure-intro">Choose how each input is measured and where its emission data comes from. Quantities are entered in Activity Data.</p>,
    ...configurable.map(({ p, index, inputs, outputs }) => (
    <ProcessSection key={p.id} title={p.name} index={index} tid={`configure-${index}`}
      subtitle={[inputs.length && plural(inputs.length, "input"), outputs.length && plural(outputs.length, "output")].filter(Boolean).join(" · ")}>
      {!!inputs.length && heading("Inputs", "border-emerald-200 bg-emerald-50 text-emerald-900")}
      {inputs.map((io, j) => <InputConfig key={io.id} io={io} set={setInput(p, io.id)} products={doc.products} processes={doc.processes} tid={`configure-${index}-${j}`} />)}
      {!!outputs.length && heading("Outputs", "border-teal-200 bg-teal-50 text-teal-900")}
      {outputs.map((io, j) => <OutputConfig key={io.id} io={io} set={setOutput(p, io.id)} products={doc.products} tid={`configure-${index}-out-${j}`} />)}
    </ProcessSection>
    )),
  ];
}
