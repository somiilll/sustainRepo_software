import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, Factory, Flame, Layers, Pencil, Plug, Save, Waves } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, fmt } from "../api";

import { ShipmentsTab, VerificationTab } from "../components/InstallationExtras";
import { ProductsTab } from "../components/ProductsTab";
import { ProcessesTab } from "../components/ProcessesTab";
import { ActivityDataTab } from "../components/ActivityDataTab";
import { ConfigureDataTab } from "../components/ConfigureDataTab";
import { RefreshStructure } from "../components/RefreshStructure";
import { ChangeRunRoute } from "../components/ChangeRunRoute";
import { routeProblems } from "../components/routes";
import { ProductionRouteTab } from "../components/ProductionRouteTab";
import { InstallationForm } from "../components/InstallationForm";
import { fmtCn } from "../components/CnSelect";
import { Badge, ChartCard, ErrorNote, Field, FormSection, KpiCard, Loading, Modal, Segmented, Trace, statusTone, useToast } from "../../ui";

const TABS = { installation: ["Products", "Processes", "Production route", "Shipments"], run: ["Configure data", "Activity Data", "Steel data", "Results", "Verification", "Report"] };

const STEEL_LABELS = {
  reducing_agent: "Main reducing agent", mn_pct: "Mass % manganese (Mn)", cr_pct: "Mass % chromium (Cr)", ni_pct: "Mass % nickel (Ni)",
  other_alloys_pct: "Mass % other alloy elements (total)", carbon_pct: "Mass % carbon", scrap_t_per_t: "Scrap used (t per t of product)",
  preconsumer_scrap_pct: "Pre-consumer scrap (% of the scrap)",
};
const REDUCING_AGENTS = ["Coke / coal", "Natural gas", "Hydrogen", "Charcoal / biomass", "Electricity (electric arc furnace)", "Other"];

export default function InstallationDetail({ mode = "installation" }) {
  const isRun = mode === "run";
  const base = isRun ? "/cbam/runs" : "/cbam/installations";
  const { id } = useParams();
  const qc = useQueryClient();
  const { toast, node } = useToast();
  const [tab, setTab] = useState(TABS[mode][0]);
  const q = useQuery({ queryKey: ["installation", id], queryFn: () => api.get(`/installations/${id}`) });
  const [doc, setDoc] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (q.data) { setDoc(q.data); setDirty(false); } }, [q.data]);
  const save = useMutation({
    mutationFn: (d) => api.put(`/installations/${id}`, {
      name: d.name, country: d.country, reporting_year: d.reporting_year, verification_status: d.verification_status, verifier: d.verifier,
      carbon_price_paid: d.carbon_price_paid, products: d.products, processes: d.processes, routes: d.routes, shared_quantities: d.shared_quantities,
    }),
    onSuccess: (r) => { qc.setQueryData(["installation", id], r); qc.invalidateQueries({ queryKey: [isRun ? "runs" : "installations"] }); toast("Saved"); },
    onError: (e) => toast(String((e ).message)),
  });
  if (q.isLoading || !doc) return <Loading />;
  if (q.error) return <div className="p-7"><ErrorNote error={q.error} /></div>;
  const upd = (patch) => { setDoc({ ...doc, ...patch }); setDirty(true); };
  const updProc = (pid, patch) => upd({ processes: doc.processes.map((p) => (p.id === pid ? { ...p, ...patch } : p)) });
  const res = q.data.results;

  return (
    <div>
      <div className="flex items-center justify-between border-b border-line bg-white px-7 py-4">
        <div className="flex items-center gap-4">
          <Link to={base} className="rounded p-1.5 hover:bg-gray-100"><ArrowLeft size={18} /></Link>
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600"><Factory size={20} /></span>
          <div>
            <h1 className="text-[22px] font-semibold text-[#0f2e22]">{isRun ? `${doc.name} · ${doc.reporting_year}${doc.route_name ? ` · ${doc.route_name}` : ""}` : doc.name}</h1>
            <p className="text-xs text-ink-soft">{isRun && "CBAM Run · "}{doc.country} · {(doc.cn_codes ?? []).map(fmtCn).join(", ") || "No CN codes"} · <Badge tone={statusTone(doc.verification_status)} tiny>{doc.verification_status}</Badge></p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {!isRun && <button className="btn-outline rounded-full" onClick={() => setEditing(true)} data-testid="edit-installation-btn"><Pencil size={14} />Edit details</button>}
          {isRun && <ChangeRunRoute run={doc} disabled={dirty} onDone={(r) => { qc.setQueryData(["installation", id], r); qc.invalidateQueries({ queryKey: ["runs"] }); toast("Production route changed"); }} />}
          {isRun && <RefreshStructure runId={id} disabled={dirty} onDone={(r) => { qc.setQueryData(["installation", id], r); qc.invalidateQueries({ queryKey: ["runs"] }); toast("Structure refreshed"); }} />}
          {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
          <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => { const problems = routeProblems(doc); if (problems.length) toast(problems[0]); else save.mutate(doc); }}><Save size={15} /> Save</button>
        </div>
      </div>

      <div className="space-y-5 p-6">
        <div className="overflow-x-auto"><Segmented pill value={tab} onChange={setTab} options={TABS[mode].map((t) => ({ value: t, label: t }))} /></div>

        {tab === "Products" && <ProductsTab doc={doc} upd={upd} />}
        {tab === "Processes" && <ProcessesTab doc={doc} upd={upd} setTab={setTab} />}
        {tab === "Production route" && <ProductionRouteTab doc={doc} upd={upd} dirty={dirty} />}
        {tab === "Configure data" && <ConfigureDataTab doc={doc} upd={upd} />}
        {tab === "Activity Data" && <ActivityDataTab doc={doc} upd={upd} />}

        {tab === "Steel data" && doc.processes.map((p) => {
          const t = res?.processes.find((r) => r.process_id === p.id)?.table_3_1;
          const setVal = (k, v) => updProc(p.id, { table_3_1: { ...(p.table_3_1 ?? {}), [k]: v } });
          return (
            <FormSection key={p.id} title={`Steel data (Table 3-1) · ${p.name}`} subtitle="Extra parameters that you report to the importer (Guidance 5d, Table 3-1). They do not change the embedded emissions.">
              {!t ? <p className="text-sm text-ink-soft" data-testid={`steel-data-none-${p.id}`}>No extra steel data is needed for this CN code. If you changed the CN code, save first.</p> : (
                <div data-testid={`steel-data-${p.id}`}>
                  <p className="mb-3 text-xs text-ink-soft">Category: <b>{t.category}</b>{t.missing.length > 0 && <span className="ml-2 text-amber-600">{t.missing.length} missing</span>}</p>
                  <div className="grid grid-cols-3 gap-4">
                    {t.fields.map((k) => (
                      <Field key={k} label={STEEL_LABELS[k]} hint={k === "reducing_agent" && ["Crude steel", "Iron or steel products"].includes(t.category) ? "Report it if known" : undefined}>
                        {k === "reducing_agent" ? (
                          <select className="input" data-testid={`steel-${k}-${p.id}`} value={p.table_3_1?.[k] ?? ""} onChange={(e) => setVal(k, e.target.value)}>
                            <option value="">Not set</option>{REDUCING_AGENTS.map((a) => <option key={a}>{a}</option>)}</select>
                        ) : (
                          <input type="number" step="any" min={0} className="input" data-testid={`steel-${k}-${p.id}`} value={p.table_3_1?.[k] ?? ""} onChange={(e) => setVal(k, e.target.value === "" ? "" : Number(e.target.value))} />
                        )}
                      </Field>
                    ))}
                  </div>
                </div>
              )}
            </FormSection>
          );
        })}

        {tab === "Results" && <Results inst={q.data} />}
        {tab === "Verification" && <VerificationTab instId={id} onChanged={() => qc.invalidateQueries({ queryKey: ["installation", id] })} toast={toast} />}
        {tab === "Shipments" && <ShipmentsTab inst={q.data} toast={toast} />}

        {tab === "Report" && (
          <FormSection title="Operator emissions report" subtitle="Summary for EU declarants (SEE, SEFA, precursors, calculation trace). Verify before sharing.">
            <div className="grid grid-cols-3 gap-4">
              <Field label="Verification status"><select className="input" value={doc.verification_status} onChange={(e) => upd({ verification_status: e.target.value })}>
                {["Draft", "Ready for verification", "Verified", "Rejected"].map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Accredited verifier"><input className="input" value={doc.verifier ?? ""} onChange={(e) => upd({ verifier: e.target.value })} /></Field>
              <Field label="Carbon price effectively paid (€/t good)" hint="Certified by an independent person"><input type="number" className="input" value={doc.carbon_price_paid ?? 0} onChange={(e) => upd({ carbon_price_paid: Number(e.target.value) })} /></Field>
            </div>
            <div className="mt-5 flex gap-3">
              <button className="btn-outline rounded-full" onClick={() => api.download(`/installations/${id}/report.xlsx`, `CBAM_operator_report_${doc.reporting_year}.xlsx`)}><Download size={15} />Download XLSX</button>
              <button className="btn-outline rounded-full" onClick={() => api.download(`/installations/${id}/report.pdf`, `CBAM_operator_report_${doc.reporting_year}.pdf`)}><Download size={15} />Download PDF</button>
              <button className="btn-outline rounded-full" onClick={() => api.download(`/installations/${id}/mmd.docx`, `CBAM_MMD_${doc.reporting_year}.docx`)}><Download size={15} />Monitoring methodology (MMD)</button>
            </div>
          </FormSection>
        )}
      </div>
      {editing && <InstallationForm title="Edit installation details" submitLabel="Save details" initial={doc} onClose={() => setEditing(false)}
        onSave={async (f) => { const r = await api.put(`/installations/${id}`, f); qc.setQueryData(["installation", id], r); qc.invalidateQueries({ queryKey: ["installations"] }); setEditing(false); toast("Installation details saved"); }} />}
      {node}
    </div>
  );
}

function Results({ inst }) {
  const procs = (inst.results?.processes ?? []).filter((x) => !x.bubbled_into);
  const [pid, setPid] = useState(procs[0]?.process_id);
  const p = procs.find((x) => x.process_id === pid) ?? procs[0];
  const waterfall = useMemo(() => {
    if (!p?.attribution_steps) return [];
    const steps = p.attribution_steps.slice(0, -1).filter((s) => Math.abs(s.value) > 0.001);
    let acc = 0;
    return [...steps.map((s) => { const start = acc; acc += s.value; return { name: s.label.replace("Directly attributable emissions", "DirEm*"), base: Math.min(start, acc), value: Math.abs(s.value), neg: s.value < 0 }; }),
      { name: "AttrEm_dir", base: 0, value: p.attr_direct ?? 0, neg: false, total: true }];
  }, [p]);
  if (!p) return <FormSection title="No processes" subtitle="Add a production process first."><span /></FormSection>;
  const tabs = procs.length > 1 && <Segmented value={pid} onChange={setPid} options={procs.map((x) => ({ value: x.process_id, label: [x.name, ...(x.bubbled_from ?? []).map((b) => b.name)].join(" + ") }))} />;
  if (p.error) return <div className="space-y-5">{tabs}<ErrorNote error={p.error} /></div>;
  if (p.utility) return (
    <div className="space-y-5">
      {tabs}
      <div className="rounded-xl border border-line bg-white p-5" data-testid="results-utility">
        <p className="text-sm font-semibold text-slate-800">{p.name}: makes energy, not a CBAM good</p>
        <p className="mt-1 text-sm text-ink-soft">This process has no CN code, so it has no specific embedded emissions of its own. Other processes take its electricity, heat or waste gas through their own emission factors.</p>
        <p className="mt-3 text-2xl font-semibold" data-testid="results-utility-emissions">{fmt.n(p.stream_emissions, 0)} <span className="text-sm font-normal text-ink-soft">tCO₂e from its fuels</span></p>
      </div>
      {!!p.warnings?.length && <div className="space-y-1">{p.warnings.map((w) => <p key={w} className="text-xs text-amber-700">{w}</p>)}</div>}
    </div>
  );
  return (
    <div className="space-y-5">
      {tabs}
      {!!p.bubbled_from?.length && (
        <div className="rounded-xl border border-line bg-mint/40 p-4 text-sm" data-testid="results-combined-note">
          <p className="font-medium text-slate-800">Combined with {p.bubbled_from.map((b) => b.name).join(", ")} (bubble approach)</p>
          <p className="mt-1 text-xs text-ink-soft">
            {p.bubbled_from.map((b) => `${b.name}: ${fmt.n(b.attr_direct, 0)} tCO₂e direct, ${fmt.n(b.attr_indirect_monitored, 0)} tCO₂e indirect`).join(" · ")}.
            All of it is used by {p.name}, so these emissions are carried into its results below as precursor emissions.
          </p>
        </div>
      )}
      <div className="grid grid-cols-5 gap-4">
        <KpiCard label="Attributed direct" value={fmt.n(p.attr_direct, 0)} unit="tCO₂e" icon={<Flame size={18} />} accent="slate" />
        <KpiCard label="SEE total" value={fmt.n(p.see, 3)} unit="tCO₂e/t" icon={<Layers size={18} />} accent="green" delta={<>direct {fmt.n(p.see_direct, 3)} · indirect {fmt.n(p.see_indirect, 3)}</>} />
        <KpiCard label="SEFA" value={fmt.n(p.sefa, 3)} unit="tCO₂e/t" icon={<Waves size={18} />} accent="teal" delta={<>BM* Column A {fmt.n(p.bm_a, 3)}</>} />
        <KpiCard label="Net exposure" value={fmt.n(p.net_per_t, 3)} unit="tCO₂e/t" icon={<Factory size={18} />} accent="purple" delta={<>SEE − SEFA per tonne</>} />
        <KpiCard label="Indirect in scope" value={p.indirect_in_scope ? "Yes" : "No"} icon={<Plug size={18} />} accent="amber" delta={<>{fmt.n(p.attr_indirect_monitored, 0)} tCO₂e monitored</>} />
      </div>
      {p.warnings.map((w) => <div key={w} className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800">{w}</div>)}
      <div className="grid grid-cols-2 gap-5">
        <ChartCard title="Attribution waterfall" subtitle="Eq. 55 – from directly attributable to attributed direct emissions" accent="slate">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={waterfall}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748b" }} interval={0} />
              <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
              <Tooltip formatter={(v) => fmt.n(v, 1)} />
              <Bar dataKey="base" stackId="a" fill="transparent" />
              <Bar dataKey="value" stackId="a" radius={[4, 4, 0, 0]}>
                {waterfall.map((d, i) => <Cell key={i} fill={d.total ? "#334155" : d.neg ? "#10b981" : "#f59e0b"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="SEE build-up" subtitle="Own attributed emissions + precursors ÷ activity level" accent="green"><Trace steps={p.see_steps ?? []} /></ChartCard>
      </div>
      <div className="grid grid-cols-2 gap-5">
        <ChartCard title="SEFA build-up" subtitle="Column A × CBAM factor × CSCF + Σ m_i × SEFA_i" accent="teal"><Trace steps={p.sefa_steps ?? []} /></ChartCard>
        <ChartCard title="Precursors used" subtitle="Values actually applied (defaults include the mark-up)" accent="purple">
          <table className="w-full">
            <thead><tr>{["Precursor", "Mass (t)", "SEE dir", "SEFA", "Source"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{p.precursors?.map((x, i, all) => (
              <Fragment key={x.id}>
                <tr><td className="td">{x.name}</td><td className="td tabular-nums">{fmt.n(x.mass_t, 0)}</td><td className="td tabular-nums">{fmt.n(x.see_direct_used, 3)}</td>
                  <td className="td tabular-nums">{fmt.n(x.sefa_used, 3)}</td><td className="td"><Badge tone={x.basis === "verified" ? "green" : "blue"}>{x.basis === "verified" ? "Verified" : x.default_source ?? "Default"}</Badge></td></tr>
                {x.weighted_average && all.map((y) => y.cn_code).lastIndexOf(x.cn_code) === i && (
                  <tr className="bg-gray-50" data-testid={`precursor-weighted-average-${x.id}`}><td className="td font-semibold">Weighted average · {x.weighted_average.sources} sources</td>
                    <td className="td tabular-nums font-semibold">{fmt.n(x.weighted_average.mass_t, 0)}</td><td className="td tabular-nums font-semibold">{fmt.n(x.weighted_average.see_direct, 3)}</td>
                    <td className="td tabular-nums font-semibold">{fmt.n(x.weighted_average.sefa, 3)}</td><td className="td text-xs text-ink-soft">Σ(mass × value) ÷ Σ mass. Totals are unchanged.</td></tr>
                )}
              </Fragment>
            ))}</tbody>
          </table>
        </ChartCard>
      </div>
    </div>
  );
}

