import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, FileText, Layers, Link2, Mail, Minus, Plus, ShieldCheck, X } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ErrorNote, Loading, Segmented, statusTone } from "../../ui";

const Card = ({ children, tid }) => <section className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={tid}>{children}</section>;

const Step = ({ n, title, subtitle, children, tid }) => (
  <Card tid={tid}>
    <div className="flex items-center gap-4 border-b border-slate-100 bg-slate-50/60 px-6 py-4">
      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800">{n}</span>
      <div><h3 className="text-base font-semibold text-slate-900">{title}</h3><p className="text-sm text-slate-500">{subtitle}</p></div>
    </div>
    <div className="grid gap-x-6 gap-y-5 p-6 md:grid-cols-2">{children}</div>
  </Card>
);

const Label = ({ label, hint, children, span }) => (
  <label className={`block ${span ? "md:col-span-2" : ""}`}>
    <span className="mb-2 block text-sm font-medium text-slate-800">{label}</span>
    {children}
    {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
  </label>
);

function Ring({ passing, total }) {
  const r = 42, c = 2 * Math.PI * r, share = total ? passing / total : 0;
  return (
    <div className="relative h-28 w-28 shrink-0" data-testid="verification-ring">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#dc2626" strokeOpacity="0.75" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#15803d" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${c * share} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-xl font-semibold text-slate-900">{passing}/{total}</span><span className="text-xs text-slate-500">passing</span></div>
    </div>
  );
}

function CheckList({ title, items, ok }) {
  if (!items.length) return null;
  return (
    <div className="mt-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
      <ul className="space-y-3">
        {items.map((c) => (
          <li key={c.item} className="flex gap-3 text-sm" data-testid={`verification-check-${ok ? "pass" : "fail"}`}>
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>{ok ? <Check size={12} /> : <X size={12} />}</span>
            <span><span className="block text-slate-800">{c.item}</span><span className="block text-xs text-slate-500">{c.detail}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Readiness({ v }) {
  const passing = v.checks.filter((c) => c.ok), failing = v.checks.filter((c) => !c.ok);
  return (
    <Card tid="verification-readiness">
      <div className="p-6">
        <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Readiness</h3>
        <div className="flex items-center gap-5">
          <Ring passing={passing.length} total={v.checks.length} />
          <div><p className="text-base font-semibold text-slate-900" data-testid="verification-status">Status: {v.status}</p>
            <p className="mt-1 text-sm text-slate-500">{failing.length ? `${failing.length} item${failing.length === 1 ? "" : "s"} need attention before the verifier can sign off.` : "Everything the verifier needs is in place."}</p></div>
        </div>
        <CheckList title="Needs attention" items={failing} ok={false} />
        <CheckList title="Passing" items={passing} ok />
      </div>
    </Card>
  );
}

const CHIPS = [[FileText, "Report"], [Layers, "Calculation trace"], [ShieldCheck, "Evidence"]];

function InviteCard({ instId, v, onChanged, toast }) {
  const qc = useQueryClient();
  const [invite, setInvite] = useState({ email: "", name: "" });
  const [link, setLink] = useState(null);
  const inv = useMutation({
    mutationFn: () => api.post(`/installations/${instId}/verification/invite`, invite),
    onSuccess: (r) => { setLink(r.link); qc.invalidateQueries({ queryKey: ["verification", instId] }); onChanged(); toast(r.notification?.sent ? "Invite emailed to the verifier" : "Invite created – the e-mail could not be sent, share the link"); },
  });
  return (
    <Card tid="verification-invite">
      <div className="p-6">
        <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500"><Mail size={14} />Invite the verifier</h3>
        <p className="text-sm text-slate-500">They get a read-only link to the report, calculation trace and evidence, and submit their opinion there.</p>
        <div className="mt-4 flex flex-wrap gap-2">{CHIPS.map(([Icon, label]) => <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800"><Icon size={13} />{label}</span>)}</div>
        <div className="mt-5"><Label label={<>Verifier e-mail <span className="text-red-500">*</span></>}>
          <input className="input" type="email" placeholder="name@verifier.com" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} data-testid="verification-invite-email" />
        </Label></div>
        <div className="mt-4"><Label label="Verification body"><input className="input" placeholder="Same as above" value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} data-testid="verification-invite-body" /></Label></div>
        <button className="btn-primary mt-5 w-full justify-center !rounded-xl" disabled={!invite.email || inv.isPending} onClick={() => inv.mutate()} data-testid="verification-invite-btn"><Link2 size={15} /> Create invite</button>
        <ErrorNote error={inv.error} />
        {link && <p className="mt-4 break-all rounded-xl bg-emerald-50 p-3 text-sm" data-testid="verification-invite-link">Share this link: <a className="font-medium text-brand underline" href={link} target="_blank" rel="noreferrer">{link}</a></p>}
        {v.opinion && (
          <div className="mt-5 rounded-xl border border-slate-200 p-4 text-sm" data-testid="verification-opinion">
            <div className="flex items-center gap-2"><b>Verifier opinion:</b> <Badge tone={v.opinion.opinion === "negative" ? "red" : "green"}>{v.opinion.opinion.replace(/_/g, " ")}</Badge></div>
            {v.opinion.comments && <p className="mt-1 text-slate-500">{v.opinion.comments}</p>}
            {v.materiality.map((m) => <div key={m.cn_code} className="mt-1 text-xs">{m.cn_code}: SEE {fmt.pct(m.see_rel)} · SEFA {fmt.pct(m.sefa_rel)} {m.material ? <Badge tiny tone="red">material</Badge> : <Badge tiny tone="green">below 5%</Badge>}</div>)}
          </div>
        )}
      </div>
    </Card>
  );
}

function Stepper({ value, onChange }) {
  const step = (d) => onChange(Math.max(0, Math.min(5, value + d)));
  return (
    <div className="flex items-center gap-3">
      <button type="button" className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50" onClick={() => step(-1)} aria-label="Fewer" data-testid="verification-consecutive-minus"><Minus size={16} /></button>
      <span className="flex h-10 w-16 items-center justify-center rounded-xl border border-slate-200 text-sm font-medium" data-testid="verification-consecutive">{value}</span>
      <button type="button" className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50" onClick={() => step(1)} aria-label="More" data-testid="verification-consecutive-plus"><Plus size={16} /></button>
      <span className="ml-1 flex gap-1.5">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-1.5 w-6 rounded-full ${i < value ? "bg-emerald-600" : "bg-slate-200"}`} />)}</span>
    </div>
  );
}

const VISITS = [{ value: "physical", label: "Physical" }, { value: "virtual", label: "Virtual" }, { value: "waived", label: "Waived" }];
const YES_NO = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];

/** Who verifies the report, the audit team and site visit, what is still missing, and the invite to the verifier. */
export function VerificationTab({ instId, onChanged, toast, bind }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["verification", instId], queryFn: () => api.get(`/installations/${instId}/verification`) });
  const [v, setV] = useState(null);
  useEffect(() => { if (q.data) setV(q.data); }, [q.data]);
  const save = useMutation({
    mutationFn: (payload) => api.put(`/installations/${instId}/verification`, payload),
    onSuccess: (r) => { qc.setQueryData(["verification", instId], r); onChanged(); toast("Verification details saved"); },
  });
  const dirty = !!v && !!q.data && JSON.stringify(v) !== JSON.stringify(q.data);
  const { mutate, isPending } = save;
  useEffect(() => { bind({ dirty, pending: isPending, save: () => mutate(v) }); }, [bind, dirty, isPending, mutate, v]);
  useEffect(() => () => bind(null), [bind]);
  if (q.isLoading || !v) return <Loading />;
  const set = (p) => setV({ ...v, ...p });
  const text = (key) => ({ className: "input", value: v[key] ?? "", onChange: (e) => set({ [key]: e.target.value }), "data-testid": `verification-${key}` });
  const site = v.site_visit ?? {};
  return (
    <div className="grid gap-5 pt-5 xl:grid-cols-[minmax(0,1fr)_24rem]" data-testid="verification-tab">
      <div className="space-y-5">
        <Card tid="verification-header">
          <div className="flex items-center gap-4 p-5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 ring-1 ring-emerald-100"><ShieldCheck size={20} /></span>
            <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold text-slate-900">Verifier & assurance</h2><p className="text-sm text-slate-500">Third-party verification by an accredited verifier (Impl. Reg. 2025/2546)</p></div>
            <Badge tone={statusTone(v.status)}>{v.status}</Badge>
          </div>
        </Card>
        <Step n={1} title="Verifier" subtitle="Who verifies the report and how they are accredited" tid="verification-step-verifier">
          <Label label="Verification body"><input {...text("verifier_body")} /></Label>
          <Label label="Accreditation number"><input {...text("accreditation_no")} /></Label>
          <Label label="Accreditation valid until" hint="Accreditation lasts up to 5 years"><input type="date" {...text("accreditation_expiry")} /></Label>
          <Label label="Report language"><select {...text("report_language")} value={v.report_language ?? "English"}>{["English", "Other"].map((x) => <option key={x}>{x}</option>)}</select></Label>
        </Step>
        <Step n={2} title="Audit team" subtitle="Independence and rotation rules for the people signing off" tid="verification-step-team">
          <Label label="Lead auditor"><input {...text("lead_auditor")} /></Label>
          <Label label="Consecutive verifications by this lead auditor" hint="Max 5, then a 3-year break"><Stepper value={v.lead_auditor_consecutive ?? 0} onChange={(lead_auditor_consecutive) => set({ lead_auditor_consecutive })} /></Label>
          <Label label="Independent reviewer" hint="Must not be the lead auditor"><input {...text("independent_reviewer")} /></Label>
          <Label label="First verification of this installation?"><Segmented soft value={v.first_year ? "yes" : "no"} onChange={(x) => set({ first_year: x === "yes" })} options={YES_NO} /></Label>
        </Step>
        <Step n={3} title="Site visit" subtitle="How and when the verifier visits the installation" tid="verification-step-site">
          <Label label="Site visit"><Segmented soft value={site.type ?? "physical"} onChange={(type) => set({ site_visit: { ...site, type } })} options={VISITS} /></Label>
          <Label label="Site visit date"><input type="date" className="input" value={site.date ?? ""} onChange={(e) => set({ site_visit: { ...site, date: e.target.value } })} data-testid="verification-site-date" /></Label>
          {site.type && site.type !== "physical" && (
            <Label span label="Condition relied on" hint="Virtual visits or waivers are only allowed under specific conditions, state which one">
              <input className="input" value={site.condition ?? ""} onChange={(e) => set({ site_visit: { ...site, condition: e.target.value } })} data-testid="verification-site-condition" />
            </Label>
          )}
        </Step>
        <ErrorNote error={save.error} />
      </div>
      <div className="space-y-5 xl:self-start">
        <Readiness v={v} />
        <InviteCard instId={instId} v={v} onChanged={onChanged} toast={toast} />
      </div>
    </div>
  );
}
