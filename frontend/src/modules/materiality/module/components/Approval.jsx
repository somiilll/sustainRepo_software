import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, FileDown, FileSpreadsheet, History, Lock, LockOpen, Send, ShieldCheck } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ErrorNote, FormSection, KpiCard, Modal } from "../../ui";
import SectorCheck from "./SectorCheck";
export default function Approval({ a, reload, canEdit, role }) {
    const [reopen, setReopen] = useState(false);
    const [reason, setReason] = useState("");
    const [note, setNote] = useState("");
    const r = a.results.summary;
    const preview = useQuery({ queryKey: ["scope-preview", a.id, a.updated_at, r.material, r.overridden], queryFn: () => api.get(`/scope/preview?aid=${a.id}`) });
    const text = useQuery({ queryKey: ["dtext", a.id, a.updated_at, r.material], queryFn: () => api.get(`/assessments/${a.id}/disclosure-text`) });
    const versions = useQuery({ queryKey: ["versions", a.id, a.status], queryFn: () => api.get(`/assessments/${a.id}/versions`) });
    const submit = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/submit`), onSuccess: reload });
    const approve = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/approve`, { note }), onSuccess: reload });
    const reopenM = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/reopen`, { reason }), onSuccess: () => { setReopen(false); reload(); } });
    const gaps = a.type === "double" ? a.results.rows.filter((x) => (x.unassessed ?? []).length > 0) : [];
    const confirmNone = useMutation({ mutationFn: (b) => api.put(`/topics/${b.id}`, { [`none_${b.side}`]: true }), onSuccess: reload });
    const checks = [
        { ok: r.topics > 0, label: `${r.topics} topics selected` },
        { ok: r.topics > 0 && r.complete === r.topics, label: `All topics scored or justified (${r.complete}/${r.topics})` },
        { ok: r.material > 0, label: `At least one material topic (${r.material})` },
        ...(a.type === "double" ? [{ ok: gaps.length === 0, label: gaps.length ? `Both sides considered for every topic (${gaps.length} topic${gaps.length > 1 ? "s" : ""} to check)` : "Both sides considered for every topic" }] : []),
    ];
    const ready = checks.every((c) => c.ok);
    const isApprover = role === "admin" || role === "approver";
    const sc = preview.data;
    return (<div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Material topics" value={r.material} unit={`of ${r.topics}`} icon={<ShieldCheck size={18}/>} accent="green"/>
        <KpiCard label="KPIs switched on" value={sc ? sc.items.filter((i) => i.id !== "3-3: 2021").length : "–"} icon={<CheckCircle2 size={18}/>} accent="teal" delta="Disclosures asked for this FY"/>
        <KpiCard label="From material topics" value={sc?.counts?.material ?? "–"} icon={<CheckCircle2 size={18}/>} accent="blue"/>
        <KpiCard label="Always required" value={sc?.counts?.mandatory ?? "–"} icon={<Lock size={18}/>} accent="slate" delta="GRI 2 + 3-1 / 3-2 (+ org settings)"/>
      </div>

      {a.status !== "approved" && <SectorCheck a={a} canEdit={canEdit}/>}
      <div className="grid gap-5 xl:grid-cols-2">
        <FormSection title="Approval" subtitle="Approval locks the assessment and publishes its reporting scope for the financial year.">
          <ul className="space-y-2">{checks.map((c) => <li key={c.label} className="flex items-center gap-2 text-sm">{c.ok ? <CheckCircle2 size={17} className="text-green-600"/> : <Circle size={17} className="text-gray-300"/>}{c.label}</li>)}</ul>
          {gaps.length > 0 && a.status !== "approved" && (<div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-sm font-semibold text-amber-900">One side was never assessed</div>
              <p className="mt-0.5 text-[13px] text-amber-800">For each topic below, either add an impact, risk or opportunity in the scoring step, or tick the box to confirm your team considered that side and found nothing significant.</p>
              <div className="mt-2 divide-y divide-amber-200/70">
                {gaps.flatMap((x) => (x.unassessed ?? []).map((side) => (<label key={x.topic_id + side} className={`flex items-center gap-2.5 py-1.5 text-sm ${canEdit ? "cursor-pointer" : ""}`}>
                    <input type="checkbox" className="accent-green-800" disabled={!canEdit || confirmNone.isPending} checked={false} onChange={() => confirmNone.mutate({ id: x.topic_id, side })}/>
                    <span><b>{x.name}</b>: no {side === "impact" ? "impact" : "risk or opportunity"} recorded. <span className="text-amber-800">We considered the {side} side and found nothing significant.</span></span>
                  </label>)))}
              </div>
              <ErrorNote error={confirmNone.error}/>
            </div>)}
          <div className="mt-4 space-y-3">
            {a.status === "approved" ? (<>
                <div className="rounded-lg bg-mint px-3 py-2 text-sm text-green-800">Approved by <b>{a.approved_by}</b> on {fmt.dateTime(a.approved_at)}. Scope is live for {a.fy}.</div>
                {role === "admin" ? <button className="btn-outline" onClick={() => setReopen(true)}><LockOpen size={15}/> Reopen (admin)</button> : <p className="text-xs text-ink-soft">Only an admin can reopen an approved assessment.</p>}
              </>) : (<>
                {a.status === "draft" && canEdit && <button className="btn-outline" disabled={!ready || submit.isPending} onClick={() => submit.mutate()}><Send size={15}/> Submit for review</button>}
                {a.status === "in_review" && <Badge tone="amber">Waiting for an approver</Badge>}
                {isApprover ? (<div className="space-y-2">
                    <textarea className="input" rows={2} placeholder="Approval note (optional) - e.g. board / committee reference" value={note} onChange={(e) => setNote(e.target.value)}/>
                    <button className="btn-primary" disabled={!ready || approve.isPending} onClick={() => confirm(`Approve and publish the reporting scope for ${a.fy}? Non-material KPIs will be hidden.`) && approve.mutate()}><ShieldCheck size={15}/> Approve & publish scope</button>
                  </div>) : <p className="text-xs text-ink-soft">Your role ({role}) can submit but not approve.</p>}
              </>)}
            <ErrorNote error={submit.error ?? approve.error}/>
          </div>
        </FormSection>

        <FormSection title="Exports" subtitle="Evidence for auditors and the sustainability report.">
          <div className="flex flex-wrap gap-3">
            <button className="btn-outline" onClick={() => api.download(`/assessments/${a.id}/export.pdf`, `materiality-${a.fy}.pdf`)}><FileDown size={15}/> PDF report</button>
            <button className="btn-outline" onClick={() => api.download(`/assessments/${a.id}/export.xlsx`, `materiality-${a.fy}.xlsx`)}><FileSpreadsheet size={15}/> Excel register</button>
          </div>
          <p className="mt-2 text-xs text-ink-soft">The Excel register includes the scores, the IRO list with evidence and scorer, stakeholder comments, a BRSR-style table of material issues (risk or opportunity, rationale, mitigation, financial effect) and the reporting scope. The BRSR table follows the layout as we understand it: check it against the current SEBI format before filing.</p>
          <h4 className="mb-1 mt-5 text-sm font-semibold">Draft disclosure text</h4>
          <div className="space-y-2 rounded-lg bg-gray-50 p-3 text-[13px] leading-relaxed text-ink">
            <p>{text.data?.gri_3_1}</p><p>{text.data?.gri_3_2}</p>
          </div>
          <h4 className="mb-1 mt-5 flex items-center gap-2 text-sm font-semibold"><History size={14}/> Approved versions</h4>
          {versions.data?.length ? <ul className="text-sm">{versions.data.map((v) => <li key={v.id} className="flex justify-between border-t border-line/70 py-1.5"><span>{v.label} · {v.by}</span><span className="text-ink-soft">{v.material} material · {fmt.dateTime(v.created_at)}</span></li>)}</ul> : <p className="text-sm text-ink-soft">None yet.</p>}
        </FormSection>
      </div>

      <FormSection title="What will be asked after approval" subtitle={`Preview of the reporting scope for ${a.fy} (${sc?.items.length ?? 0} lines).`} right={<Link to="/materiality/scope" className="btn-outline">Open reporting scope</Link>}>
        <div className="max-h-[320px] overflow-y-auto rounded-lg border border-line">
          <table className="w-full"><thead className="sticky top-0 bg-white"><tr>{["KPI id", "Title", "Topic", "Why"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{sc?.items.filter((i) => i.reason !== "mandatory").map((i, n) => <tr key={n}><td className="td font-mono text-xs">{i.id}</td><td className="td max-w-[380px] truncate" title={i.title}>{i.title}</td><td className="td">{i.topic ?? "–"}</td><td className="td"><Badge tone={i.legacy ? "amber" : "green"} tiny>{i.legacy ? "legacy standard kept" : i.reason}</Badge></td></tr>)}</tbody></table>
        </div>
      </FormSection>

      {reopen && (<Modal title="Reopen approved assessment" onClose={() => setReopen(false)} wide={false}>
          <FormSection title="Reason" subtitle="Reopening withdraws the reporting scope for this financial year until it is approved again. The reason is kept in the audit trail.">
            <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. New facility acquired - re-assess water and biodiversity"/>
          </FormSection>
          <ErrorNote error={reopenM.error}/>
          <div className="flex justify-end gap-3"><button className="btn-outline" onClick={() => setReopen(false)}>Cancel</button><button className="btn-primary" disabled={!reason.trim() || reopenM.isPending} onClick={() => reopenM.mutate()}>Reopen</button></div>
        </Modal>)}
    </div>);
}
