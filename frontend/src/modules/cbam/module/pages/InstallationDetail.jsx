import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ModulePageHeader } from "../../../../components/ModulePageHeader";
import { ArrowLeft, Download, Factory, Flame, LayoutDashboard, Layers, Plug, Save, Waves } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, fmt } from "../api";

import { ShipmentsTab } from "../components/InstallationExtras";
import { VerificationTab } from "../components/VerificationTab";
import { ProductsTab } from "../components/ProductsTab";
import { ProcessesTab } from "../components/ProcessesTab";
import { ActivityDataTab } from "../components/ActivityDataTab";
import { ConfigureDataTab } from "../components/ConfigureDataTab";
import { RefreshStructure } from "../components/RefreshStructure";
import { SteelDataTab } from "../components/SteelDataTab";
import { GoodsTable } from "../components/GoodsTable";
import { ResultsNav } from "../components/ResultsNav";
import { ResultsOverview } from "../components/ResultsOverview";
import { compactT, processRows } from "../components/resultsOverview";
import { Chip, Collapsible, VerdictStrip } from "../components/ResultsBits";
import { StepTabs } from "../components/StepTabs";
import { routeProblems, routesOf } from "../components/routes";
import { EcTemplateButton } from "../components/EcTemplateButton";
import { InstallTabs } from "../components/InstallationUi";
import { ProductionRouteTab } from "../components/ProductionRouteTab";
import { Badge, ChartCard, ErrorNote, Field, FormSection, KpiCard, Loading, Modal, Trace, useToast } from "../../ui";

const TABS = { installation: ["Products", "Processes", "Production route", "Shipments"], run: ["Configure data", "Activity Data", "Steel data", "Results", "Verification", "Report"] };

export default function InstallationDetail({ mode = "installation" }) {
  const isRun = mode === "run";
  const base = isRun ? "/cbam/runs" : "/cbam/installations";
  const { id } = useParams();
  const qc = useQueryClient();
  const { toast, node } = useToast();
  const [tab, setTab] = useState(TABS[mode][0]);
  const [verif, setVerif] = useState(null);
  const onVerification = tab === "Verification" && !!verif;
  const q = useQuery({ queryKey: ["installation", id], queryFn: () => api.get(`/installations/${id}`) });
  const [doc, setDoc] = useState(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (q.data) { setDoc(q.data); setDirty(false); } }, [q.data]);
  const save = useMutation({
    mutationFn: (d) => api.put(`/installations/${id}`, {
      name: d.name, country: d.country, reporting_year: d.reporting_year, verification_status: d.verification_status, verifier: d.verifier,
      carbon_price_paid: d.carbon_price_paid, products: d.products, processes: d.processes, routes: d.routes, shared_quantities: d.shared_quantities, shared_units: d.shared_units, activity_logs: d.activity_logs, steel_data: d.steel_data, route_mix: d.route_mix,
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
      <ModulePageHeader testId="cbam-detail" icon={<Factory className="h-6 w-6" />} iconClassName="border-teal-200 bg-teal-50 text-teal-700"
        title={<span className="inline-flex items-center gap-3"><Link to={base} className="rounded p-1 text-stone-500 hover:bg-stone-100" aria-label="Back"><ArrowLeft size={20} /></Link>{isRun ? (doc.route_name || doc.name) : doc.name}</span>}
        aside={<>
          {isRun && <RefreshStructure runId={id} disabled={dirty} onDone={(r) => { qc.setQueryData(["installation", id], r); qc.invalidateQueries({ queryKey: ["runs"] }); toast("Structure refreshed"); }} />}
          {(dirty || verif?.dirty) && <span className="text-xs text-amber-600">Unsaved changes</span>}
          <button className="btn-primary" data-testid="run-save-btn" disabled={onVerification ? !verif.dirty || verif.pending : !dirty || save.isPending} onClick={() => { if (onVerification) return verif.save(); const problems = routeProblems(doc); if (problems.length) toast(problems[0]); else save.mutate(doc); }}><Save size={15} /> Save</button>
        </>} />

      <div className="space-y-5 pt-6">
        {mode === "run" ? <StepTabs steps={TABS.run} value={tab} onChange={setTab} /> : <InstallTabs tabs={TABS[mode]} value={tab} onChange={setTab} counts={{ Products: doc.products.length, Processes: doc.processes.length, "Production route": routesOf(doc).length }} />}

        {tab === "Products" && <ProductsTab doc={doc} upd={upd} />}
        {tab === "Processes" && <ProcessesTab doc={doc} upd={upd} setTab={setTab} />}
        {tab === "Production route" && <ProductionRouteTab doc={doc} upd={upd} dirty={dirty} />}
        {tab === "Configure data" && <ConfigureDataTab doc={doc} upd={upd} />}
        {tab === "Activity Data" && <ActivityDataTab doc={doc} upd={upd} />}

        {tab === "Steel data" && <SteelDataTab doc={doc} res={res} upd={upd} />}

        {tab === "Results" && <Results inst={q.data} />}
        {tab === "Verification" && <VerificationTab bind={setVerif} instId={id} onChanged={() => qc.invalidateQueries({ queryKey: ["installation", id] })} toast={toast} />}
        {tab === "Shipments" && <ShipmentsTab inst={q.data} toast={toast} />}

        {tab === "Report" && (
          <div className="pt-5"><FormSection title="Operator emissions report" subtitle="Summary for EU declarants (SEE, SEFA, precursors, calculation trace). Verify before sharing.">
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
              <EcTemplateButton id={id} year={doc.reporting_year} />
            </div>
          </FormSection></div>
        )}
      </div>
      {node}
    </div>
  );
}

const statusBadge = (x) => (x.error ? { text: "Error", tone: "red" } : x.sefa_incomplete ? { text: "Incomplete", tone: "amber" } : x.warnings?.length ? { text: "Warning", tone: "amber" } : { text: "OK", tone: "green" });

const visibleProcesses = (inst) => (inst.results?.processes ?? []).filter((x) => !x.bubbled_into);

function Results({ inst }) {
  const procs = visibleProcesses(inst);
  const [pid, setPid] = useState("overview");
  const nav = procs.map((x) => ({ id: x.process_id, name: [x.name, ...(x.bubbled_from ?? []).map((b) => b.name)].join(" + "), subtitle: x.utility ? "Energy only" : x.error ? "Needs data" : `${fmt.n(x.see, 3)} tCO₂e/t`, done: null, badge: statusBadge(x) }));
  const overview = { id: "overview", avatar: <LayoutDashboard size={16} />, title: "Overview", subtitle: "All processes compared", tid: "results-nav-overview" };
  return (
    <div className="space-y-5 pt-5" data-testid="results-layout">
      <ResultsNav overview={overview} processes={nav} selected={pid} onSelect={setPid} />
      <div className="min-w-0"><ResultsContent inst={inst} procs={procs} pid={pid} /></div>
    </div>
  );
}

function ResultsContent({ inst, procs, pid }) {
  const overview = pid === "overview";
  const routeTotal = processRows(inst.results).reduce((a, r) => a + r.direct, 0);
  const p = overview ? undefined : procs.find((x) => x.process_id === pid) ?? procs[0];
  const routeShare = p && routeTotal ? (p.attr_direct / routeTotal) * 100 : 0;
  const waterfall = useMemo(() => {
    if (!p?.attribution_steps) return [];
    const steps = p.attribution_steps.slice(0, -1).filter((s) => Math.abs(s.value) > 0.001);
    let acc = 0;
    return [...steps.map((s) => { const start = acc; acc += s.value; return { name: s.label.replace("Directly attributable emissions", "Direct emissions"), base: Math.min(start, acc), value: Math.abs(s.value), neg: s.value < 0 }; }),
      { name: "Attributed emissions", base: 0, value: p.attr_direct ?? 0, neg: false, total: true }];
  }, [p]);
  if (!overview && !p) return <FormSection title="No processes" subtitle="Add a production process first."><span /></FormSection>;
  if (overview) return <div className="space-y-5"><ResultsOverview inst={inst} /></div>;
  if (p.error) return <div className="space-y-5"><ErrorNote error={p.error} /></div>;
  if (p.utility) return (
    <div className="space-y-5">
      
      <div className="rounded-xl border border-line bg-white p-5" data-testid="results-utility">
        <p className="text-sm font-semibold text-slate-800">{p.name}: makes energy, not a CBAM good</p>
        <p className="mt-1 text-sm text-ink-soft">This process has no CN code, so it has no specific embedded emissions of its own. Other processes take its electricity, heat or waste gas through their own emission factors.</p>
        <p className="mt-3 text-2xl font-semibold" data-testid="results-utility-emissions">{fmt.n(p.stream_emissions, 0)} <span className="text-sm font-normal text-ink-soft">tCO₂e from its fuels</span></p>
        {p.el_factor != null && <p className="mt-2 text-sm text-ink-soft" data-testid="results-utility-factor">Emission factor of its electricity: <b className="text-slate-800">{fmt.n(p.el_factor, 3)} tCO₂e/MWh</b>. It is applied automatically to processes linked from this plant in the production route.</p>}
      </div>
      {!!p.warnings?.length && <div className="space-y-1">{p.warnings.map((w) => <p key={w} className="text-xs text-amber-700">{w}</p>)}</div>}
    </div>
  );
  return (
    <div className="space-y-5">
      
      {!!p.units && <p className="text-sm text-stone-500" data-testid="results-units">Physical units: {p.units}</p>}
      <div className="grid grid-cols-5 gap-4">
        <KpiCard label="Attributed direct" value={compactT(p.attr_direct)} unit="tCO₂e" icon={<Flame size={18} />} accent="slate" delta={<Chip tone="slate">{fmt.n(routeShare, 0)}% of route direct</Chip>} />
        <KpiCard label="SEE total" value={fmt.n(p.see, 3)} unit="tCO₂e/t" icon={<Layers size={18} />} accent="green" delta={<Chip tone="green">direct {fmt.n(p.see ? (p.see_direct / p.see) * 100 : 0, 0)}% · indirect {fmt.n(p.see ? (p.see_indirect / p.see) * 100 : 0, 0)}%</Chip>} />
        <KpiCard label="SEFA" value={fmt.n(p.sefa, 3)} unit="tCO₂e/t" icon={<Waves size={18} />} accent="teal" delta={p.sefa_incomplete ? <span className="text-amber-700" data-testid="results-sefa-incomplete">Incomplete: enter precursor quantities</span> : <>BM* Column A {fmt.n(p.bm_a, 3)}</>} />
        <KpiCard label="Net exposure" value={fmt.n(p.net_per_t, 3)} unit="tCO₂e/t" icon={<Factory size={18} />} accent="purple" delta={<Chip tone={p.net_per_t > 0 ? "red" : "green"}>{p.net_per_t > 0 ? "Certificates due" : "Covered by free allocation"}</Chip>} />
        <KpiCard label="Indirect in scope" value={p.indirect_in_scope ? "Yes" : "No"} icon={<Plug size={18} />} accent="amber" delta={<Chip tone="amber">{fmt.n(p.attr_indirect_monitored, 0)} tCO₂e monitored</Chip>} />
      </div>
      {p.warnings.map((w) => <div key={w} className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800">{w}</div>)}
      <VerdictStrip goods={(p.goods ?? []).map((g) => ({ id: g.product_id, name: g.name, see: p.see, sefa: g.sefa, net: g.net_per_t }))} />
      <GoodsTable goods={p.goods} see={p.see} />
      <div className="grid grid-cols-2 gap-5">
        <ChartCard title="Attribution waterfall" accent="slate">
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
        <Collapsible tid="see-buildup" title="SEE build-up" summary={`SEE ${fmt.n(p.see, 3)} tCO₂e/t`}><Trace steps={p.see_steps ?? []} formulas={false} /></Collapsible>
      </div>
      <div className="grid grid-cols-2 gap-5">
        <Collapsible tid="sefa-buildup" title="SEFA build-up" summary={`SEFA ${fmt.n(p.sefa, 3)} tCO₂e/t`}><Trace steps={p.sefa_steps ?? []} formulas={false} /></Collapsible>
        <ChartCard title="Precursors used" accent="purple">
          <table className="w-full">
            <thead><tr>{["Precursor", "Mass (t)", "SEE dir", "SEFA", "Source"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{p.precursors?.map((x, i, all) => (
              <Fragment key={x.id}>
                <tr><td className="td">{x.name}</td><td className="td tabular-nums">{fmt.n(x.mass_t, 0)}</td><td className="td tabular-nums">{fmt.n(x.see_direct_used, 3)}</td>
                  <td className="td tabular-nums">{fmt.n(x.sefa_used, 3)}</td><td className="td"><Badge tone={x.basis === "verified" || x.internal_from ? "green" : "blue"}>{x.basis === "verified" ? "Verified" : x.internal_from ? "Own production (actual)" : x.default_source ?? "Default"}</Badge></td></tr>
                {x.weighted_average && all.map((y) => y.cn_code).lastIndexOf(x.cn_code) === i && (
                  <tr className="bg-gray-50" data-testid={`precursor-weighted-average-${x.id}`}><td className="td font-semibold">Weighted average · {x.weighted_average.sources} sources</td>
                    <td className="td tabular-nums font-semibold">{fmt.n(x.weighted_average.mass_t, 0)}</td><td className="td tabular-nums font-semibold">{fmt.n(x.weighted_average.see_direct, 3)}</td>
                    <td className="td tabular-nums font-semibold">{fmt.n(x.weighted_average.sefa, 3)}</td><td className="td whitespace-normal text-xs text-ink-soft">Mass-weighted. Totals unchanged.</td></tr>
                )}
              </Fragment>
            ))}</tbody>
          </table>
        </ChartCard>
      </div>
    </div>
  );
}

