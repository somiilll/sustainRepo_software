/** Public page for suppliers (no SustainRepo login): guided step-by-step wizard or bulk Excel upload, with FAQ. */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { Building2, CalendarDays, CheckCircle2, CircleDollarSign, Clock, Download, Factory, FileUp, ListChecks, Package, Plus, Send, ShieldCheck, Table2, Trash2, Upload, User } from "lucide-react";
import { api, fmt, CBAM_API } from "../api";
import { CarbonPriceFields, EMPTY_CP, cpEur } from "../components/CarbonPriceFields";
import { FixBanner, HelpPanel, PortalHero, ReviewBlock, Shell, StatusCard, StepCard, Stepper, daysLeft } from "../components/SupplierPortalUi";
import { ErrorNote, Loading } from "../../ui";

const FAQ = {
  installation: [
    ["Which installation?", "The site where the goods were produced (not your trading company). Use the name from your verified CBAM emissions report."],
    ["What is the production route?", "The route letter used in the EU tables, e.g. (C) blast furnace / basic oxygen, (E) scrap electric arc. Ask your verifier if unsure."],
  ],
  goods: [
    ["What is SEE?", "Specific embedded emissions: tonnes CO₂e per tonne of the good, from your verified report. Direct = fuels and processes; indirect = electricity consumed."],
    ["Do I fill indirect for steel or aluminium?", "Yes, please report it. The EU only charges indirect emissions for cement and fertilisers, but it is still declared."],
    ["What is SEFA?", "Specific embedded free allocation: the Column A benchmark × CBAM factor × CSCF, plus your precursors' SEFA. Your verifier's report states it."],
  ],
  precursors: [["What is a precursor?", "Another CBAM good consumed in your process (e.g. slabs for plate). Enter the tonnes consumed and the supplier's SEE."]],
  carbon: [
    ["What counts as a carbon price?", "A carbon tax, levy or fee, or allowances under an emissions trading system, actually paid for these emissions."],
    ["Can I include voluntary credits?", "No. Voluntary carbon credits are not a carbon price under the CBAM Regulation."],
    ["Rebates?", "Deduct any free allocation, refund or compensation you received – only the net amount counts."],
  ],
  verification: [["Do I need verification?", "Yes. Actual values must be verified by an accredited verifier; attach the verification report (English)."]],
  review: [["Before you submit", "Check each section. Missing required fields are listed above, and you can jump back with Edit."], ["What happens next?", "Your customer reviews the data. If something is missing they send the request back with a note and you can resubmit using the same link."]],
};
const IN = "input rounded-xl py-2.5 pl-11 text-sm";
const PLAIN = "input rounded-xl py-2.5 text-sm";

const L = ({ label, required, hint, icon: Icon, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-semibold text-slate-900">{label}{required && <span className="ml-2 text-red-500">*</span>}</span>
    <span className="relative block">{Icon && <Icon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />}{children}</span>
    {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
  </label>
);

export default function SupplierPortal() {
  const { token } = useParams();
  const q = useQuery({ queryKey: ["portal", token], queryFn: () => api.publicGet(`/supplier/${token}`) });
  const draftKey = `cbam-supplier-draft-${token}`;
  const [mode, setMode] = useState("wizard");
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [inst, setInst] = useState({ installation_name: "", route: "", verifier: "", verification_report: "" });
  const [goods, setGoods] = useState([]);
  const [precs, setPrecs] = useState([]);
  const [hasCp, setHasCp] = useState(false);
  const [cp, setCp] = useState({ ...EMPTY_CP });
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(false);
  const [bulk, setBulk] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const d = q.data;
    if (!d) return;
    const s = d.submission;
    setGoods(d.cn_codes.map((cn) => {
      const g = s?.goods?.find((x) => x.cn_code === cn) ?? (s && !s.goods ? s : null);
      return { cn_code: cn, see_direct: g?.see_direct?.toString() ?? "", see_indirect: g?.see_indirect?.toString() ?? "", sefa: g?.sefa?.toString() ?? "", route: g?.route ?? "" };
    }));
    if (s) {
      setInst({ installation_name: s.installation_name ?? "", route: s.route ?? "", verifier: s.verifier ?? "", verification_report: s.verification_report ?? "" });
      if (s.carbon_price) { setHasCp(true); setCp(s.carbon_price); }
      return;
    }
    try {
      const dr = JSON.parse(localStorage.getItem(draftKey) || "null");
      if (!dr) return;
      setInst(dr.inst); setGoods(dr.goods); setPrecs(dr.precs); setHasCp(dr.hasCp); setCp(dr.cp); setStep(dr.step); setReached(dr.step);
    } catch { /* ignore a broken draft */ }
  }, [q.data, draftKey]);

  if (q.isLoading) return <Shell><Loading /></Shell>;
  if (q.error) return <Shell><ErrorNote error={q.error} /></Shell>;
  const d = q.data;
  if (done || d.status === "Verified")
    return <Shell><div className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200/60 bg-white p-14 text-center shadow-sm"><CheckCircle2 size={46} className="text-emerald-600" />
      <h2 className="text-2xl font-semibold">Thank you – data submitted</h2><p className="text-slate-500">{d.org_name} will review your submission. You can close this page.</p></div></Shell>;

  const steps = [
    { key: "installation", label: "Installation" }, { key: "goods", label: "Emissions per good" },
    ...(d.steps.precursors ? [{ key: "precursors", label: "Precursors", optional: true }] : []),
    ...(d.steps.carbon_price ? [{ key: "carbon", label: "Carbon price", optional: true }] : []),
    { key: "verification", label: "Verification" }, { key: "review", label: "Review & submit" },
  ];
  const cur = steps[step].key;
  const goTo = (i) => { setStep(i); setReached((r) => Math.max(r, i)); };
  const gset = (i, k, v) => setGoods(goods.map((g, j) => (j === i ? { ...g, [k]: v } : g)));
  const many = goods.length > 1;
  const missing = [
    ...(inst.installation_name.trim() ? [] : [{ step: "installation", label: "Installation name" }]),
    ...goods.flatMap((g) => [...(g.see_direct === "" ? [{ step: "goods", label: `SEE direct${many ? ` (${g.cn_code})` : ""}` }] : []), ...(g.sefa === "" ? [{ step: "goods", label: `SEFA${many ? ` (${g.cn_code})` : ""}` }] : [])]),
    ...(inst.verification_report ? [] : [{ step: "verification", label: "Verification report" }]),
  ];
  const total = 2 + goods.length * 2, filled = total - missing.length;
  const valid = { installation: !!inst.installation_name.trim(), goods: !missing.some((m) => m.step === "goods"), precursors: true, carbon: !hasCp || cp.type !== "voluntary_credit", verification: !!inst.verification_report, review: true };
  const state = Object.fromEntries(steps.map((s, i) => [s.key, i > reached ? undefined : s.key === "review" ? undefined : valid[s.key] ? "done" : "attention"]));
  const payload = () => ({ ...inst, goods, precursors: precs, carbon_price: hasCp ? cp : null });
  const saveDraft = () => { localStorage.setItem(draftKey, JSON.stringify({ inst, goods, precs, hasCp, cp, step })); setSaved(true); setTimeout(() => setSaved(false), 2500); };
  const submit = async () => { setErr(null); try { await api.publicPost(`/supplier/${token}`, payload()); localStorage.removeItem(draftKey); setDone(true); } catch (e) { setErr(e); } };
  const upload = async (f) => {
    const fd = new FormData(); fd.append("file", f);
    try { const r = await api.publicForm(`/supplier/${token}/file`, fd); setInst((x) => ({ ...x, verification_report: r.file })); } catch (e) { setErr(e); }
  };
  const bulkSend = async (f, confirm) => {
    setErr(null);
    const fd = new FormData(); fd.append("file", f); fd.append("confirm", String(confirm));
    fd.append("verifier", inst.verifier); fd.append("verification_report", inst.verification_report);
    try { const r = await api.publicForm(`/supplier/${token}/bulk`, fd); if (r.submitted) setDone(true); else setBulk({ file: f, sub: r.submission }); }
    catch (e) { setErr(e); }
  };
  const left = daysLeft(d.due_date);
  const chips = [
    { icon: Building2, label: "Supplier", value: d.supplier_name }, { icon: Package, label: "Goods", value: d.cn_codes.join(", ") },
    { icon: CalendarDays, label: "Reporting period", value: d.reporting_year },
    { icon: Clock, label: `Due ${fmt.date(d.due_date)}`, value: left >= 0 ? `${left} days left` : `${-left} days overdue`, tone: left <= 14 ? "text-amber-700" : "text-slate-900" },
  ];
  const resubmit = d.status === "Needs completion";
  const footer = (last) => (
    <>
      <button className="px-4 text-sm text-slate-500 hover:text-slate-900 disabled:opacity-40" disabled={step === 0} onClick={() => goTo(step - 1)} data-testid="portal-back">Back</button>
      <div className="flex items-center gap-3">
        {saved && <span className="text-sm text-emerald-700" data-testid="portal-draft-saved">Draft saved on this device</span>}
        <button className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm hover:bg-slate-50" onClick={saveDraft} data-testid="portal-save-draft">Save draft</button>
        {last ?? <button className="rounded-xl bg-emerald-950 px-6 py-2.5 text-sm text-white shadow-md transition-colors hover:bg-emerald-900 disabled:opacity-40" disabled={cur === "carbon" && !valid.carbon} onClick={() => goTo(step + 1)} data-testid="portal-next">Next</button>}
      </div>
    </>
  );
  const goEdit = (key) => goTo(steps.findIndex((s) => s.key === key));

  return (
    <Shell>
      <PortalHero org={d.org_name} chips={chips} message={d.message} note={resubmit ? d.review_note : null}
        status={<StatusCard label={resubmit ? "Needs completion" : "Draft, not submitted"} tone="bg-amber-50 text-amber-800" done={filled} total={total} />} />
      {d.steps.bulk_upload && (
        <div className="inline-flex gap-1 rounded-full border border-slate-200/70 bg-white p-1.5 shadow-sm" data-testid="portal-mode">
          {[["wizard", "Step by step", ListChecks], ["bulk", "Bulk upload (Excel)", Table2]].map(([k, label, Icon]) => (
            <button key={k} type="button" onClick={() => setMode(k)} data-testid={`portal-mode-${k}`}
              className={`flex items-center gap-2.5 rounded-full px-5 py-2 text-sm transition-colors ${mode === k ? "bg-emerald-950 text-white" : "text-slate-700 hover:bg-slate-50"}`}><Icon size={16} />{label}</button>
          ))}
        </div>
      )}
      {mode === "wizard" && <Stepper steps={steps} current={step} state={state} onGo={goTo} />}
      <div className={`grid items-start gap-6 ${d.steps.faq ? "lg:grid-cols-[minmax(0,1fr)_24rem]" : ""}`}>
        <div className="min-w-0 space-y-4">
          {mode === "bulk" ? (
            <StepCard icon={Upload} title="Bulk upload" subtitle="For many CN codes: fill the template (one row per CN code) and upload it.">
              <div className="space-y-5">
                <a className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm hover:bg-slate-50" href={`${CBAM_API}/public/supplier/${token}/template.xlsx`}><Download size={16} /> Download template</a>
                <div className="grid gap-5 md:grid-cols-2">
                  <L label="Accredited verifier" icon={User}><input className={IN} value={inst.verifier} onChange={(e) => setInst({ ...inst, verifier: e.target.value })} /></L>
                  <L label="Verification report" hint={inst.verification_report || "PDF"}><input type="file" className={PLAIN} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></L>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-950 px-5 py-2.5 text-sm text-white"><FileUp size={16} /> Upload completed template
                  <input type="file" accept=".xlsx" hidden onChange={(e) => e.target.files?.[0] && bulkSend(e.target.files[0], false)} /></label>
                {bulk && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                    <div className="font-medium">Check before submitting – {bulk.sub.installation_name}</div>
                    <GoodsTable goods={bulk.sub.goods} />
                    {bulk.sub.carbon_price && <p className="text-sm">Carbon price: {fmt.eur(bulk.sub.carbon_price_paid, 2)} per tonne</p>}
                    <button className="rounded-2xl bg-emerald-950 px-6 py-3 text-white" onClick={() => bulkSend(bulk.file, true)}>Submit {bulk.sub.goods.length} good(s)</button>
                  </div>
                )}
                <ErrorNote error={err} />
              </div>
            </StepCard>
          ) : (
            <>
              {cur === "installation" && (
                <StepCard icon={Building2} title="Producing installation" subtitle="Where the goods were made" footer={footer()}>
                  <div className="grid gap-6 md:grid-cols-2">
                    <L label="Installation name" required icon={Factory} hint="Use the name from your verified CBAM emissions report."><input className={IN} placeholder="e.g. Baotou smelter" value={inst.installation_name} onChange={(e) => setInst({ ...inst, installation_name: e.target.value })} data-testid="portal-installation-name" /></L>
                    <div><L label="Production route"><input className={PLAIN} placeholder="e.g. (C), (E)" value={inst.route} onChange={(e) => setInst({ ...inst, route: e.target.value })} data-testid="portal-route" /></L>
                      <div className="mt-3 flex flex-wrap gap-2">{["(C) Blast furnace / basic oxygen", "(E) Scrap electric arc"].map((r) => <button key={r} type="button" className="rounded-full border border-dashed border-slate-300 px-3.5 py-1 text-sm text-slate-700 hover:bg-slate-50" onClick={() => setInst({ ...inst, route: r.slice(0, 3) })}>{r}</button>)}</div></div>
                  </div>
                </StepCard>
              )}
              {cur === "goods" && (
                <StepCard icon={Package} title="Emissions per good" subtitle="tCO₂e per tonne of good, from your verified emissions report" footer={footer()}>
                  <div className="space-y-4">
                    {goods.map((g, i) => (
                      <div key={g.cn_code} className="rounded-2xl border border-slate-200/80 p-5" data-testid={`portal-good-${i}`}>
                        <p className="mb-3 text-base font-semibold">CN {g.cn_code}</p>
                        <div className="grid gap-4 md:grid-cols-4">
                          <L label="SEE direct" required><input type="number" step="any" className={PLAIN} value={g.see_direct} onChange={(e) => gset(i, "see_direct", e.target.value)} data-testid={`portal-see-direct-${i}`} /></L>
                          <L label="SEE indirect"><input type="number" step="any" className={PLAIN} value={g.see_indirect} onChange={(e) => gset(i, "see_indirect", e.target.value)} data-testid={`portal-see-indirect-${i}`} /></L>
                          <L label="SEFA" required><input type="number" step="any" className={PLAIN} value={g.sefa} onChange={(e) => gset(i, "sefa", e.target.value)} data-testid={`portal-sefa-${i}`} /></L>
                          <L label="Route"><input className={PLAIN} value={g.route} placeholder={inst.route} onChange={(e) => gset(i, "route", e.target.value)} /></L>
                        </div>
                      </div>
                    ))}
                  </div>
                </StepCard>
              )}
              {cur === "precursors" && (
                <StepCard icon={Package} title="Precursors" badge="Optional" subtitle="CBAM goods consumed in your process, e.g. slabs for plate" footer={footer()}>
                  <button className="mb-4 inline-flex items-center gap-2 rounded-full border border-dashed border-slate-300 px-4 py-1.5 text-sm hover:bg-slate-50" onClick={() => setPrecs([...precs, { name: "", cn_code: "", country: "", mass_t: "", see_direct: "", see_indirect: "" }])} data-testid="portal-add-precursor"><Plus size={14} /> Add precursor</button>
                  {!precs.length ? <p className="text-sm text-slate-500">No precursors – continue.</p> : precs.map((p, i) => (
                    <div key={i} className="mb-3 grid gap-2 md:grid-cols-7">
                      {["name", "cn_code", "country", "mass_t", "see_direct", "see_indirect"].map((k) => (
                        <input key={k} className={PLAIN} placeholder={{ name: "Name", cn_code: "CN", country: "Country", mass_t: "Tonnes", see_direct: "SEE dir", see_indirect: "SEE ind" }[k]}
                          value={p[k]} onChange={(e) => setPrecs(precs.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
                      ))}
                      <button className="text-slate-400 hover:text-red-600" onClick={() => setPrecs(precs.filter((_, j) => j !== i))} aria-label="Remove precursor"><Trash2 size={16} /></button>
                    </div>
                  ))}
                </StepCard>
              )}
              {cur === "carbon" && (
                <StepCard icon={CircleDollarSign} title="Carbon price paid" badge="Optional" subtitle="Only if you paid a carbon tax or ETS allowances for these emissions" footer={footer()}>
                  <label className="mb-4 flex cursor-pointer items-center gap-4 rounded-2xl border border-slate-200 p-5">
                    <input type="checkbox" className="h-5 w-5 rounded accent-emerald-800" checked={hasCp} onChange={(e) => setHasCp(e.target.checked)} data-testid="portal-has-carbon-price" />
                    <span><span className="block text-sm font-semibold">A carbon price was paid</span><span className="text-xs text-slate-500">Tick this to declare the amount you paid</span></span></label>
                  {hasCp && <CarbonPriceFields value={cp} onChange={setCp} />}
                </StepCard>
              )}
              {cur === "verification" && (
                <StepCard icon={ShieldCheck} title="Verification" subtitle="Actual values must be verified by an accredited verifier" footer={footer()}>
                  <div className="space-y-6">
                    <div className="max-w-xl"><L label="Accredited verifier" icon={User}><input className={IN} placeholder="Name of the verification body" value={inst.verifier} onChange={(e) => setInst({ ...inst, verifier: e.target.value })} data-testid="portal-verifier" /></L></div>
                    <div><span className="mb-1.5 block text-sm font-semibold">Verification report<span className="ml-2 text-red-500">*</span></span>
                      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50/50 px-6 py-10 text-center hover:bg-slate-50">
                        <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white"><Upload size={22} /></span>
                        <span className="text-base font-semibold">{inst.verification_report ? `Attached: ${inst.verification_report}` : "Drop the PDF here or click to browse"}</span>
                        <span className="text-xs text-slate-500">PDF, in English</span>
                        <input type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} data-testid="portal-report-file" />
                      </label></div>
                  </div>
                </StepCard>
              )}
              {cur === "review" && (
                <StepCard icon={ListChecks} title="Review & submit" subtitle={`Check your answers before sending them to ${d.org_name}`}
                  footer={footer(<button className="inline-flex items-center gap-2 rounded-xl bg-emerald-950 px-6 py-2.5 text-sm text-white shadow-md hover:bg-emerald-900 disabled:opacity-40" disabled={!!missing.length || !confirmed} onClick={submit} data-testid="portal-submit"><Send size={16} />Submit to {d.org_name}</button>)}>
                  <FixBanner items={missing.map((m) => m.label)} />
                  <ReviewBlock tid="review-installation" title="Producing installation" status={valid.installation ? "Complete" : "Needs attention"} onEdit={() => goEdit("installation")}
                    rows={[{ label: "Installation name", required: true, value: inst.installation_name }, { label: "Production route", value: inst.route }]} />
                  {goods.map((g, i) => (
                    <ReviewBlock key={g.cn_code} tid={`review-good-${i}`} title={`Emissions per good · ${g.cn_code}`} status={g.see_direct !== "" && g.sefa !== "" ? "Complete" : "Needs attention"} onEdit={() => goEdit("goods")}
                      rows={[{ label: "SEE direct", required: true, value: g.see_direct }, { label: "SEE indirect", value: g.see_indirect }, { label: "SEFA", required: true, value: g.sefa }, { label: "Route", value: g.route }]} />
                  ))}
                  {d.steps.precursors && <ReviewBlock tid="review-precursors" title="Precursors" status={precs.length ? `${precs.length} added` : "None"} onEdit={() => goEdit("precursors")} rows={[{ label: "Precursors", value: precs.length ? precs.map((p) => p.name || p.cn_code).join(", ") : "None declared" }]} />}
                  {d.steps.carbon_price && <ReviewBlock tid="review-carbon" title="Carbon price paid" status={hasCp ? "Declared" : "None"} onEdit={() => goEdit("carbon")} rows={[{ label: "Carbon price", value: hasCp ? `${cp.scheme || cp.type} → ${fmt.eur(cpEur(cp), 2)} per tonne` : "No carbon price was paid" }]} />}
                  <ReviewBlock tid="review-verification" title="Verification" status={inst.verification_report ? "Complete" : "Needs attention"} onEdit={() => goEdit("verification")}
                    rows={[{ label: "Accredited verifier", value: inst.verifier }, { label: "Verification report", required: true, value: inst.verification_report }]} />
                  <label className="flex cursor-pointer items-center gap-4 rounded-3xl border border-slate-200/70 p-6">
                    <input type="checkbox" className="h-5 w-5 rounded accent-emerald-800" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="portal-confirm" />
                    <span><span className="block text-sm font-semibold">I confirm the data is accurate and verified</span><span className="text-xs text-slate-500">The values reflect the verified emissions report for reporting period {d.reporting_year}</span></span></label>
                  <div className="mt-4"><ErrorNote error={err} /></div>
                </StepCard>
              )}
            </>
          )}
        </div>
        {d.steps.faq && <HelpPanel items={FAQ[mode === "bulk" ? "goods" : cur] ?? []} />}
      </div>
    </Shell>
  );
}

function GoodsTable({ goods }) {
  return (
    <table className="w-full rounded-lg border border-slate-200 text-[14px]">
      <thead className="bg-slate-50"><tr><th className="px-3 py-2 text-left">CN</th><th className="px-3 py-2 text-right">SEE direct</th><th className="px-3 py-2 text-right">SEE indirect</th><th className="px-3 py-2 text-right">SEFA</th></tr></thead>
      <tbody>{goods.map((g, i) => <tr key={i} className="border-t border-slate-200"><td className="px-3 py-2">{g.cn_code}</td><td className="px-3 py-2 text-right">{g.see_direct}</td>
        <td className="px-3 py-2 text-right">{g.see_indirect || 0}</td><td className="px-3 py-2 text-right">{g.sefa}</td></tr>)}</tbody>
    </table>
  );
}
