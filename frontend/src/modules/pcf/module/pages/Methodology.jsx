import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Link2, Settings2 } from "lucide-react";
import { api } from "../api";
import { Badge, ErrorNote, Field, FormSection, Loading, PageHeader, useToast } from "../../ui";
export default function Methodology() {
  const qc = useQueryClient();
  const {
    toast,
    node
  } = useToast();
  const q = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.get("/settings")
  });
  const cbam = useQuery({
    queryKey: ["cbam-status"],
    queryFn: () => api.get("/integrations/cbam/status")
  });
  const [f, setF] = useState(null);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  const m = useMutation({
    mutationFn: () => api.put("/settings", f),
    onSuccess: () => {
      qc.invalidateQueries();
      toast("Methodology saved – all PCFs recalculated");
    }
  });
  if (q.isLoading || !f) return <Loading />;
  const mix = (cls, k, v) => setF({
    ...f,
    eol_mix: {
      ...f.eol_mix,
      [cls]: {
        ...f.eol_mix[cls],
        [k]: Number(v) / 100
      }
    }
  });
  return <div>
      {node}
      <PageHeader icon={<Settings2 size={22} />} title="Methodology" subtitle="Organisation-wide rules applied to every product footprint" actions={<button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}>Save changes</button>} />
      <div className="grid gap-5 p-6 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <FormSection title="Calculation rules" subtitle="ISO 14067:2018 settings.">
            <div className="grid grid-cols-3 gap-4">
              <Field label="Cut-off flag (%)" hint="Lines below this share are flagged in reports (never dropped)"><input className="input" type="number" min="0" max="5" step="0.1" value={f.cut_off_pct} onChange={e => setF({
                ...f,
                cut_off_pct: Number(e.target.value)
              })} /></Field>
              <Field label="GWP set"><input className="input-muted" readOnly value={f.gwp_set} /></Field>
              <Field label="Recycling approach"><input className="input-muted" readOnly value="Cut-off (recycled content)" /></Field>
              <Field label="Company name (PACT)"><input className="input" value={f.company_name} onChange={e => setF({
                ...f,
                company_name: e.target.value
              })} /></Field>
              <div className="col-span-2"><Field label="Company id (PACT URN)"><input className="input" value={f.company_id} onChange={e => setF({
                  ...f,
                  company_id: e.target.value
                })} /></Field></div>
            </div>
          </FormSection>
          <FormSection title="Default end-of-life scenario" subtitle="Treatment shares by material class, used when generating end of life from a bill of materials. Each row must add up to 100 %.">
            <table className="w-full">
              <thead><tr>{["Material class", "Recycling %", "Landfill %", "Incineration %", ""].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{Object.entries(f.eol_mix).map(([cls, v]) => {
                const sum = Math.round((v.recycling + v.landfill + v.incineration) * 100);
                return <tr key={cls}><td className="td font-medium capitalize">{cls}</td>
                    {["recycling", "landfill", "incineration"].map(k => <td key={k} className="td"><input className="input w-24" type="number" min="0" max="100" value={Math.round(v[k] * 100)} onChange={e => mix(cls, k, e.target.value)} /></td>)}
                    <td className="td">{sum === 100 ? <Badge tone="green">100%</Badge> : <Badge tone="red">{sum}%</Badge>}</td></tr>;
              })}</tbody>
            </table>
          </FormSection>
          <ErrorNote error={m.error} />
        </div>
        <div className="space-y-5">
          <FormSection title="Integrations" subtitle="Data the PCF module reuses.">
            <ul className="space-y-3 text-[13px]">
              <li className="flex items-start gap-2"><Link2 size={15} className="mt-0.5 text-brand" /><span><b>CBAM add-on</b> – default values by CN code and installation SEE for steel, aluminium, cement, fertilisers, hydrogen.{" "}
                {cbam.data?.connected ? <Badge tone="green" tiny>Connected</Badge> : <Badge tone="amber" tiny>Not reachable</Badge>}
                {!cbam.data?.connected && <span className="mt-1 block text-ink-soft">{cbam.data?.error ?? "Start the CBAM API"} ({cbam.data?.base})</span>}</span></li>
              <li className="flex items-start gap-2"><Link2 size={15} className="mt-0.5 text-brand" /><span><b>Suppliers</b> – SustainRepo supplier list, for supplier-specific PCFs (primary data).</span></li>
            </ul>
          </FormSection>
          <FormSection title="How the PCF is calculated" subtitle="Summary of the method behind every number.">
            <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-ink">
              <li><b>Materials:</b> net mass × (1 + scrap %) × factor; scrap goes to recycling.</li>
              <li><b>Inbound transport:</b> gross mass × km × tkm factor; "Auto" estimates road or sea legs from locations.</li>
              <li><b>Manufacturing:</b> per-unit amount, or site total × allocation % ÷ production volume. Electricity = generation + T&D losses (location-based) or contract factor (market-based).</li>
              <li><b>Biogenic carbon</b> in paper and wood is a removal, reported separately – never netted into the PCF.</li>
              <li><b>Data quality:</b> PACT DQR (technological, geographical, temporal; 1–3), emission-weighted. <b>Primary data share</b> = cradle-to-gate emissions from supplier or site data.</li>
              <li><b>Exports:</b> PDF report, XLSX inventory and PACT Pathfinder JSON (always cradle-to-gate, per kg).</li>
            </ul>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-soft"><BookOpen size={13} /> Full method and factor notes: sustainrepo-pcf/README.md</p>
          </FormSection>
        </div>
      </div>
    </div>;
}