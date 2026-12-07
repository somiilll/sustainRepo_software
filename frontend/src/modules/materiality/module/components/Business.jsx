import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, ExternalLink, Lock, Pencil, Plus, Send, Trash2, Users } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ErrorNote, Field, FormSection, useToast } from "../../ui";
import { Hint, RefreshButton } from "../shared";
import { EditParticipant } from "./Stakeholders";
const BUSINESS_PRESETS = ["Senior management", "Operations", "Finance", "Sustainability / ESG", "Legal & Compliance", "Risk", "Procurement & supply chain", "HR", "Strategy", "Sales & marketing"];
/** One plain-language status per person: responded > invited > failed > not emailed. */
const statusOf = (x) => {
    if (x.responded_at)
        return { label: "Responded", tone: "green", title: `Submitted on ${fmt.dateTime(x.responded_at)}` };
    if (x.last_email_status === "sent")
        return { label: "Invited, no response yet", tone: "amber", title: `Invitation emailed on ${fmt.dateTime(x.last_email_at)}` };
    if (x.last_email_status === "failed")
        return { label: "Email failed", tone: "red", title: "The email could not be sent - see the Outbox for the reason" };
    return { label: "Not emailed yet", tone: "gray", title: "No invitation email has gone out to this person. Send one, or share the survey link yourself." };
};
function useBusiness(ctx) {
    const { a, reload } = ctx;
    const { toast, node } = useToast();
    const [nb, setNb] = useState({ name: "", email: "", group_id: "" });
    const [bname, setBname] = useState("");
    const [edit, setEdit] = useState(null);
    const biz = a.participants.filter((x) => x.audience === "business");
    const bmap = Object.fromEntries(a.bgroups.map((g) => [g.id, g.name]));
    const updG = useMutation({ mutationFn: (b) => api.put(`/groups/${b.id}`, { weight: b.weight }), onSuccess: reload });
    const delG = useMutation({ mutationFn: (id) => api.del(`/groups/${id}`), onSuccess: reload });
    const addBG = useMutation({ mutationFn: (name) => api.post(`/assessments/${a.id}/groups`, { name, audience: "business" }), onSuccess: () => { setBname(""); reload(); } });
    const eqB = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/groups/equalise?audience=business`), onSuccess: reload });
    const addB = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/participants`, { ...nb, group_id: nb.group_id || a.bgroups[0]?.id, audience: "business" }), onSuccess: () => { setNb({ name: "", email: "", group_id: nb.group_id }); reload(); } });
    const delP = useMutation({ mutationFn: (id) => api.del(`/participants/${id}`), onSuccess: reload });
    const invite = useMutation({
        mutationFn: (ids) => api.post(`/assessments/${a.id}/invitations`, { participant_ids: ids }),
        onSuccess: (r) => { reload(); toast(r.configured ? `${r.sent} invitation(s) sent${r.failed ? `, ${r.failed} failed` : ""}` : `${r.logged} invitation(s) prepared - see the Outbox on the Stakeholders step`); },
    });
    const copy = async (text, msg = "Link copied") => { if (text) {
        await navigator.clipboard?.writeText(text);
        toast(msg);
    } };
    return { toast, node, nb, setNb, bname, setBname, edit, setEdit, biz, bmap, updG, delG, addBG, eqB, addB, delP, invite, copy };
}
/** Business groups (functions such as Finance or Operations) with their % weights. Used in manual mode inside Stakeholders, and in the Business tab. */
export function BusinessGroups(ctx) {
    const { a, canEdit } = ctx;
    const h = useBusiness(ctx);
    const survey = a.settings.business_mode === "survey";
    const total = a.bgroups.reduce((x, g) => x + g.weight, 0);
    return (<>
          <FormSection title="Business groups" subtitle="Functions whose view of the business counts, such as Finance or Operations. Weights are percentage points: how much each group counts towards the business axis." right={a.bgroups.length > 1 && canEdit ? <button className="btn-outline px-3 py-1.5" onClick={() => h.eqB.mutate()}>Equalise</button> : undefined}>
            <div className="divide-y divide-line/70 rounded-lg border border-line">
              {a.bgroups.map((g) => (<div key={g.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex-1 font-medium">{g.name}</span>
                  {<span className="text-xs text-ink-soft">{h.biz.filter((x) => x.group_id === g.id).length} people</span>}
                  <span className="flex items-center gap-1"><input type="number" min={0} max={100} step={0.5} disabled={!canEdit} key={`${g.id}-${g.weight}`} defaultValue={g.weight} className="input w-[72px] px-2 py-1 text-center" onBlur={(e) => { const v = Number(e.target.value); if (v !== g.weight && v >= 0 && v <= 100)
            h.updG.mutate({ id: g.id, weight: v }); }}/><span className="text-sm text-ink-soft">%</span></span>
                  {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" onClick={() => confirm(`Delete "${g.name}", its reviewers and scores?`) && h.delG.mutate(g.id)}><Trash2 size={15}/></button>}
                </div>))}
              {!a.bgroups.length && <div className="p-4 text-sm text-ink-soft">No business groups yet. Without any, your team's business scores count as one single view.</div>}
            </div>
            {a.bgroups.length > 0 && <div className={`mt-2 flex items-center gap-2 text-sm ${Math.abs(a.bgroups.reduce((x, g) => x + g.weight, 0) - 100) < 0.05 ? "text-green-700" : "text-amber-700"}`}>{Math.abs(a.bgroups.reduce((x, g) => x + g.weight, 0) - 100) < 0.05 ? <Check size={15}/> : <AlertTriangle size={15}/>} Total {a.bgroups.reduce((x, g) => x + g.weight, 0).toFixed(1)}%</div>}
            {canEdit && (<div className="mt-3 flex flex-col gap-2">
                <div className="flex gap-2">
                  <input className="input" placeholder="New business group" value={h.bname} onChange={(e) => h.setBname(e.target.value)}/>
                  <button className="btn-primary" disabled={!h.bname || h.addBG.isPending} onClick={() => h.addBG.mutate(h.bname)}><Plus size={15}/> Add</button>
                </div>
                <div className="flex flex-wrap gap-1.5">{BUSINESS_PRESETS.filter((n) => !a.bgroups.some((g) => g.name === n)).map((n) => <button key={n} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft hover:bg-gray-50" onClick={() => h.addBG.mutate(n)}>+ {n}</button>)}</div>
              </div>)}
            <div className="mt-2"><ErrorNote error={h.addBG.error ?? h.eqB.error}/></div>
          </FormSection>
      {h.node}
    </>);
}
/** The "Business" step: only exists when business scores are collected by survey. Link, reviewers by group, and response progress. */
export default function Business(ctx) {
    const { a, canEdit, refresh, refreshing, updatedAt } = ctx;
    const h = useBusiness(ctx);
    const { biz, bmap, nb, setNb, addB, delP, invite, copy, setEdit } = h;
    const status = statusOf;
    const survey = true;
    const closed = !!a.survey_closed;
    const waiting = h.biz.filter((x) => !x.responded_at);
    return (<div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Hint><Users size={13} className="mr-1 inline"/>Leaders and department heads score how much each topic matters to the business through their own survey link. Their answers, weighted by business group, feed the business axis of the matrix.</Hint>
        <RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt}/>
      </div>
      {closed && <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800"><Lock size={14}/> The survey is closed - answers are frozen. Reopen it on the Stakeholders step to change that.</div>}
      <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col gap-5">
          <BusinessGroups {...ctx}/>
          <FormSection title="Response progress" subtitle={`${h.biz.length - waiting.length} of ${h.biz.length} reviewers have responded.`}>
            <div className="divide-y divide-line/70 rounded-lg border border-line">
              {a.bgroups.map((g) => {
            const ps = h.biz.filter((x) => x.group_id === g.id);
            const done = ps.filter((x) => x.responded_at).length;
            return <div key={g.id} className="flex items-center gap-3 px-3 py-2 text-sm"><span className="flex-1 font-medium">{g.name}</span><span className="tabular-nums text-ink-soft">{ps.length ? `${done} of ${ps.length}` : "no reviewers"}</span>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-200"><div className="h-full bg-brand" style={{ width: ps.length ? `${(done / ps.length) * 100}%` : "0%" }}/></div></div>;
        })}
              {!a.bgroups.length && <div className="p-4 text-sm text-ink-soft">Add business groups first.</div>}
            </div>
          </FormSection>
        </div>
        <FormSection title="Business reviewers" subtitle={true ? "People who score how much each topic matters to the business, through their own survey link (financial, regulatory, reputational and strategic lenses)." : "Business scores are entered manually by your team, per business group, in the Scoring step. Switch to a business survey under Setup to invite reviewers instead."} right={survey && canEdit && !closed ? <button className="btn-primary whitespace-nowrap px-4 py-1.5" disabled={!biz.some((x) => !x.responded_at) || invite.isPending} onClick={() => invite.mutate(biz.filter((x) => !x.responded_at).map((x) => x.id))}><Send size={14}/> Send invitations ({biz.filter((x) => !x.responded_at).length})</button> : undefined}>
            {!true ? <Hint>Manual entry is on. Choose <b>Business survey</b> in Setup → "How are business-importance scores entered?" to send reviewers a link instead.</Hint> : (<div className="flex flex-col gap-4">
                <div className="rounded-xl border border-line bg-gray-50/70 p-3">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">Business review link</div>
                  <div className="flex gap-2">
                    <input readOnly className="input font-mono text-xs" value={a.business_link ?? ""} onFocus={(e) => e.target.select()}/>
                    <button className="btn-outline" onClick={() => copy(a.business_link)}><Copy size={14}/> Copy</button>
                    <a className="btn-outline" href={a.business_link ?? "#"} target="_blank" rel="noreferrer"><ExternalLink size={14}/></a>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-soft">Reviewers enter the email they were added with. Each invitation email carries a personal link that skips that step. This link is separate from the stakeholder survey link.</p>
                </div>
                <div className="max-h-[300px] divide-y divide-line/70 overflow-y-auto rounded-lg border border-line">
                  {biz.map((x) => (<div key={x.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1"><div className="truncate font-medium">{x.name || x.email}</div><div className="truncate text-xs text-ink-soft">{x.name ? `${x.email} · ` : ""}{bmap[x.group_id ?? ""] ?? "No group"}</div></div>
                      <span title={status(x).title}><Badge tone={status(x).tone} tiny>{status(x).label}</Badge></span>
                      {canEdit && !x.responded_at && <button className="btn-outline px-2.5 py-1" title={x.email_count ? "Send reminder" : "Send invitation"} disabled={invite.isPending} onClick={() => invite.mutate([x.id])}><Send size={13}/></button>}
                      <button className="btn-outline px-2.5 py-1" title="Copy personal link" onClick={() => copy(x.link, "Personal link copied")}><Copy size={13}/></button>
                      {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-gray-100" title="Edit" onClick={() => setEdit(x)}><Pencil size={14}/></button>}
                      {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Remove" onClick={() => confirm(`Remove ${x.email} and their answers?`) && delP.mutate(x.id)}><Trash2 size={15}/></button>}
                    </div>))}
                  {!biz.length && <div className="p-4 text-sm text-ink-soft">No business reviewers yet - add the people who should score the business side.</div>}
                </div>
                {canEdit && (a.bgroups.length ? (<div className="grid gap-2 sm:grid-cols-[1fr_1.2fr_1fr_auto]">
                    <Field label="Name"><input className="input" value={nb.name} onChange={(e) => setNb({ ...nb, name: e.target.value })}/></Field>
                    <Field label="Email" required><input type="email" className="input" value={nb.email} onChange={(e) => setNb({ ...nb, email: e.target.value })}/></Field>
                    <Field label="Group"><select className="input" value={nb.group_id || a.bgroups[0].id} onChange={(e) => setNb({ ...nb, group_id: e.target.value })}>{a.bgroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
                    <div className="flex items-end"><button className="btn-primary" disabled={!nb.email || addB.isPending} onClick={() => addB.mutate()}><Plus size={15}/> Add</button></div>
                  </div>) : <Hint>Add at least one business group first, then add reviewers to it.</Hint>)}
                <ErrorNote error={addB.error}/>
              </div>)}
          </FormSection>
      </div>
      <div className="flex justify-end"><button className="btn-primary" onClick={() => ctx.go("scoring")}><Check size={15}/> Continue to scoring</button></div>
      {h.edit && <EditParticipant x={h.edit} a={a} onClose={() => h.setEdit(null)} onDone={() => { h.setEdit(null); ctx.reload(); }}/>}
      {h.node}
    </div>);
}
