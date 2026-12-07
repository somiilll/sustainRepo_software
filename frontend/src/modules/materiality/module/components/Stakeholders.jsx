import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, Download, ExternalLink, Lock, LockOpen, Mail, Pencil, Plus, Send, Trash2, Upload, X } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ErrorNote, Field, FormSection, Modal, Segmented, useToast } from "../../ui";
import { Hint, RefreshButton } from "../shared";
import { BusinessGroups } from "./Business";
const PRESETS = ["Investors & lenders", "Employees", "Key Management Personnel (KMPs)", "Customers", "Suppliers", "Local communities", "Regulators", "NGOs & civil society"];
/** Internal expert groups for a double-materiality survey: each is asked only the part that fits its job. */
const EXPERT_PRESETS = [
    { name: "EHS head", ask: "impact", hint: "Scores impacts only" }, { name: "Sustainability head", ask: "impact", hint: "Scores impacts only" },
    { name: "Finance head", ask: "financial", hint: "Scores financial effects only" }, { name: "Leadership team", ask: "both", hint: "Scores both" }
];
const ASK_LABEL = { both: "Impact + financial", impact: "Impact only", financial: "Financial only" };
/** Minimal CSV parser (quotes, commas, CRLF). Returns rows of trimmed cells. */
function parseCsv(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"' && text[i + 1] === '"') {
                cell += '"';
                i++;
            }
            else if (c === '"')
                q = false;
            else
                cell += c;
        }
        else if (c === '"')
            q = true;
        else if (c === "," || c === ";" || c === "\t") {
            row.push(cell.trim());
            cell = "";
        }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && text[i + 1] === "\n")
                i++;
            row.push(cell.trim());
            if (row.some(Boolean))
                rows.push(row);
            row = [];
            cell = "";
        }
        else
            cell += c;
    }
    row.push(cell.trim());
    if (row.some(Boolean))
        rows.push(row);
    return rows;
}
function download(name, content) {
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    URL.revokeObjectURL(url);
}
function TopicIdeas({ a, canEdit, reload }) {
    const q = useQuery({ queryKey: ["topic-ideas", a.id, a.updated_at], queryFn: () => api.get(`/assessments/${a.id}/topic-suggestions`) });
    const accept = useMutation({ mutationFn: (id) => api.post(`/topic-suggestions/${id}/accept`), onSuccess: () => { q.refetch(); reload(); } });
    const dismiss = useMutation({ mutationFn: (id) => api.del(`/topic-suggestions/${id}`), onSuccess: () => q.refetch() });
    const items = (q.data ?? []).filter((x) => x.status === "new");
    if (!items.length)
        return null;
    return (<FormSection title="Topics respondents say we missed" subtitle="Suggestions from the survey. Add one as a topic to assess it (narrative only: map it to GRI disclosures afterwards if it needs KPIs), or dismiss it.">
      <div className="divide-y divide-line/70 rounded-lg border border-line">
        {items.map((x) => (<div key={x.id} className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1"><div className="font-medium">{x.text}</div><div className="text-xs text-ink-soft">{x.group}{x.by ? ` · ${x.by}` : ""}</div></div>
            {canEdit && <><button className="btn-outline px-3 py-1" disabled={accept.isPending} onClick={() => accept.mutate(x.id)}><Plus size={13}/> Add as topic</button>
              <button className="rounded p-1 text-ink-soft hover:bg-gray-100" title="Dismiss" disabled={dismiss.isPending} onClick={() => dismiss.mutate(x.id)}><X size={15}/></button></>}
          </div>))}
      </div>
      <ErrorNote error={accept.error ?? dismiss.error}/>
    </FormSection>);
}
export default function Stakeholders(ctx) {
    const { a, reload, canEdit, go, refresh, refreshing, updatedAt } = ctx;
    const { toast, node } = useToast();
    const [gname, setGname] = useState("");
    const [p, setP] = useState({ name: "", email: "", group_id: "" });
    const [edit, setEdit] = useState(null);
    const [bulk, setBulk] = useState(false);
    const [outbox, setOutbox] = useState(false);
    const stake = a.participants.filter((x) => (x.audience ?? "stakeholder") === "stakeholder");
    const biz = a.participants.filter((x) => x.audience === "business");
    const external = a.settings.modes[0] === "external";
    const wTotal = a.groups.reduce((x, g) => x + g.weight, 0);
    const wOk = Math.abs(wTotal - 100) < 0.05;
    const addG = useMutation({ mutationFn: (b) => api.post(`/assessments/${a.id}/groups`, b), onSuccess: () => { setGname(""); reload(); } });
    const updG = useMutation({ mutationFn: (b) => api.put(`/groups/${b.id}`, { weight: b.weight }), onSuccess: reload });
    const eqG = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/groups/equalise`), onSuccess: reload });
    const finG = useMutation({ mutationFn: (b) => api.put(`/groups/${b.id}`, { ask: b.ask }), onSuccess: reload });
    const closeM = useMutation({ mutationFn: (close) => api.post(`/assessments/${a.id}/survey/${close ? "close" : "open"}`), onSuccess: (_d, close) => { reload(); toast(close ? "Survey closed - answers are frozen" : "Survey reopened"); } });
    const delG = useMutation({ mutationFn: (id) => api.del(`/groups/${id}`), onSuccess: reload });
    const addP = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/participants`, { ...p, group_id: p.group_id || a.groups[0]?.id }), onSuccess: () => { setP({ ...p, name: "", email: "" }); reload(); } });
    const delP = useMutation({ mutationFn: (id) => api.del(`/participants/${id}`), onSuccess: reload });
    const invite = useMutation({
        mutationFn: (ids) => api.post(`/assessments/${a.id}/invitations`, { participant_ids: ids }),
        onSuccess: (r) => { reload(); toast(r.configured ? `${r.sent} invitation(s) sent${r.failed ? `, ${r.failed} failed` : ""}` : `${r.logged} invitation(s) prepared - see the Outbox`); },
    });
    const gmap = Object.fromEntries(a.groups.map((g) => [g.id, g.name]));
    const survey = a.settings.business_mode === "survey";
    const copy = async (text, msg = "Link copied") => { if (text) {
        await navigator.clipboard?.writeText(text);
        toast(msg);
    } };
    const unused = PRESETS.filter((n) => !a.groups.some((g) => g.name === n));
    const waiting = stake.filter((x) => !x.responded_at).length;
    const closed = !!a.survey_closed;
    const askFin = a.type === "double" && external && !!a.settings.ask_financial;
    /** One plain-language status per person: responded > invited > failed > not emailed. */
    const status = (x) => {
        if (x.responded_at)
            return { key: "responded", label: "Responded", tone: "green", title: `Submitted on ${fmt.dateTime(x.responded_at)}` };
        if (x.last_email_status === "sent")
            return { key: "invited", label: "Invited, no response yet", tone: "amber", title: `Invitation emailed on ${fmt.dateTime(x.last_email_at)}` };
        if (x.last_email_status === "failed")
            return { key: "failed", label: "Email failed", tone: "red", title: "The email could not be sent - see the Outbox for the reason" };
        return { key: "none", label: "Not emailed yet", tone: "gray", title: "No invitation email has gone out to this person. Send one, or share the survey link yourself." };
    };
    const [filter, setFilter] = useState("all");
    const shown = stake.filter((x) => filter === "all" || (filter === "pending" ? !x.responded_at : status(x).key === "none" || status(x).key === "failed"));
    return (<div className="flex flex-col gap-5">
      <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <FormSection title="Stakeholder groups" subtitle={a.type === "traditional" ? "Weights are percentage points: how much each group counts towards the stakeholder axis." : "Groups whose views inform the assessment. Weights are percentage points: each group's answers are averaged first, then the groups are combined by these weights. Respondents never see the weights."} right={a.groups.length > 1 && canEdit ? <button className="btn-outline px-3 py-1.5" onClick={() => eqG.mutate()}>Equalise</button> : undefined}>
          <div className="divide-y divide-line/70 rounded-lg border border-line">
            {a.groups.map((g) => (<div key={g.id} className="flex items-center gap-3 px-3 py-2">
                <span className="flex-1 font-medium">{g.name}</span>
                <span className="text-xs text-ink-soft">{stake.filter((x) => x.group_id === g.id).length} people</span>
                {askFin && <select className="input w-[140px] px-2 py-1 text-xs" disabled={!canEdit} title="Which parts of the survey this group answers" value={g.ask ?? (g.ask_financial === false ? "impact" : "both")} onChange={(e) => finG.mutate({ id: g.id, ask: e.target.value })}>
                  {Object.keys(ASK_LABEL).map((k) => <option key={k} value={k}>{ASK_LABEL[k]}</option>)}</select>}
                <span className="flex items-center gap-1"><input type="number" min={0} max={100} step={0.5} disabled={!canEdit} key={`${g.id}-${g.weight}`} defaultValue={g.weight} className="input w-[72px] px-2 py-1 text-center" onBlur={(e) => { const v = Number(e.target.value); if (v !== g.weight && v >= 0 && v <= 100)
            updG.mutate({ id: g.id, weight: v }); }}/><span className="text-sm text-ink-soft">%</span></span>
                {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" onClick={() => confirm(`Delete "${g.name}", its participants and scores?`) && delG.mutate(g.id)}><Trash2 size={15}/></button>}
              </div>))}
            {!a.groups.length && <div className="p-4 text-sm text-ink-soft">No groups yet.</div>}
          </div>
          {a.groups.length > 0 && (<div className={`mt-2 flex items-center gap-2 text-sm ${wOk ? "text-green-700" : "text-amber-700"}`}>
              {wOk ? <Check size={15}/> : <AlertTriangle size={15}/>} Total {wTotal.toFixed(1)}%{wOk ? "" : " - should add up to 100% (results are normalised either way). Press Equalise to split evenly."}
            </div>)}
          {canEdit && (<div className="mt-3 flex flex-col gap-2">
              <div className="flex gap-2">
                <input className="input" placeholder="New group name" value={gname} onChange={(e) => setGname(e.target.value)}/>
                <button className="btn-primary" disabled={!gname || addG.isPending} onClick={() => addG.mutate({ name: gname })}><Plus size={15}/> Add</button>
              </div>
              {askFin && <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-ink-soft">Internal experts:</span>
                {EXPERT_PRESETS.filter((x) => !a.groups.some((g) => g.name === x.name)).map((x) => <button key={x.name} title={x.hint} className="rounded-full border border-brand/40 bg-brand-50 px-2.5 py-0.5 text-xs text-brand hover:bg-white" onClick={() => addG.mutate({ name: x.name, ask: x.ask })}>+ {x.name}</button>)}</div>}
              {unused.length > 0 && <div className="flex flex-wrap gap-1.5">{unused.map((n) => <button key={n} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft hover:bg-gray-50" onClick={() => addG.mutate({ name: n })}>+ {n}</button>)}</div>}
            </div>)}
          <div className="mt-2"><ErrorNote error={addG.error ?? updG.error ?? delG.error ?? eqG.error ?? finG.error}/></div>
        </FormSection>

        <FormSection title="Survey participants" subtitle={external ? "One survey link for the whole assessment. Participants are the people on this list - add them one by one or upload a file." : "Stakeholder views are entered manually in this assessment."} right={external ? <div className="flex shrink-0 flex-nowrap items-center gap-2"><RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt}/>
            {canEdit && (closed ? <button className="btn-outline whitespace-nowrap px-3 py-1.5" onClick={() => closeM.mutate(false)} disabled={closeM.isPending}><LockOpen size={14}/> Reopen survey</button>
                : <button className="btn-outline whitespace-nowrap px-3 py-1.5" title="Freeze answers so the scores stay stable while you analyse them" onClick={() => confirm("Close the survey? Respondents can no longer change or add answers (you can reopen it later).") && closeM.mutate(true)} disabled={closeM.isPending}><Lock size={14}/> Close survey</button>)}</div> : undefined}>
          {!external ? <Hint>Stakeholder views are entered manually by your team in the Scoring step. To collect them by survey and invite stakeholders by email, change <b>How is stakeholder data entered?</b> under Setup.</Hint> : (<div className="flex flex-col gap-4">
              {closed && <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800"><Lock size={14}/> The survey is closed. Respondents see "survey closed" and answers are frozen{a.status === "approved" ? " (assessment approved)" : ""}.</div>}
              <div className="rounded-xl border border-line bg-gray-50/70 p-3">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">Survey link for this assessment</div>
                <div className="flex gap-2">
                  <input readOnly className="input font-mono text-xs" value={a.survey_link ?? ""} onFocus={(e) => e.target.select()}/>
                  <button className="btn-outline" onClick={() => copy(a.survey_link)}><Copy size={14}/> Copy</button>
                  <a className="btn-outline" href={a.survey_link ?? "#"} target="_blank" rel="noreferrer"><ExternalLink size={14}/></a>
                </div>
                <p className="mt-1.5 text-xs text-ink-soft">Visitors enter the email they were invited with and land on their own answers. Each invitation email carries a personal link that skips that step.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && <button className="btn-primary" disabled={!waiting || invite.isPending || closed} onClick={() => invite.mutate(stake.filter((x) => !x.responded_at).map((x) => x.id))}><Send size={14}/> Send invitations ({waiting})</button>}
                {canEdit && <button className="btn-outline" disabled={!a.groups.length} onClick={() => setBulk(true)}><Upload size={14}/> Bulk upload</button>}
                <button className="btn-outline" onClick={() => setOutbox(true)}><Mail size={14}/> Outbox</button>
                <span className="ml-auto text-xs text-ink-soft">{stake.filter((x) => x.responded_at).length} of {stake.length} responded</span>
              </div>
              {!a.mail.configured && stake.some((x) => !x.responded_at) && <p className="text-xs text-ink-soft">Invitation emails are not being delivered from here yet, so people will show as "Not emailed yet". Share the survey link above with them directly.</p>}
              {stake.length > 0 && <Segmented value={filter} onChange={setFilter} options={[{ value: "all", label: `All (${stake.length})` }, { value: "pending", label: `Not responded (${stake.filter((x) => !x.responded_at).length})` }, { value: "none", label: `Not emailed (${stake.filter((x) => !x.responded_at && !["sent"].includes(x.last_email_status ?? "")).length})` }]}/>}
              <div className="max-h-[380px] divide-y divide-line/70 overflow-y-auto rounded-lg border border-line">
                {shown.map((x) => (<div key={x.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1"><div className="truncate font-medium">{x.name || x.email}</div><div className="truncate text-xs text-ink-soft">{x.name ? `${x.email} · ` : ""}{gmap[x.group_id ?? ""]}</div></div>
                    <span title={status(x).title}><Badge tone={status(x).tone} tiny>{status(x).label}</Badge></span>
                    {canEdit && !x.responded_at && <button className="btn-outline px-2.5 py-1" title={x.email_count ? "Send reminder" : "Send invitation"} disabled={invite.isPending} onClick={() => invite.mutate([x.id])}><Send size={13}/></button>}
                    <button className="btn-outline px-2.5 py-1" title="Copy personal link" onClick={() => copy(x.link, "Personal link copied")}><Copy size={13}/></button>
                    {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-gray-100" title="Edit" onClick={() => setEdit(x)}><Pencil size={14}/></button>}
                    {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Remove" onClick={() => confirm(`Remove ${x.email} and their answers?`) && delP.mutate(x.id)}><Trash2 size={15}/></button>}
                  </div>))}
                {!!stake.length && !shown.length && <div className="p-4 text-sm text-ink-soft">Nobody matches this filter.</div>}
                {!stake.length && <div className="p-4 text-sm text-ink-soft">Nobody on the list yet - add a person below or bulk upload emails.</div>}
              </div>
              {canEdit && a.groups.length > 0 && (<div className="grid gap-2 sm:grid-cols-[1fr_1.2fr_1fr_auto]">
                  <Field label="Name"><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })}/></Field>
                  <Field label="Email" required><input type="email" className="input" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })}/></Field>
                  <Field label="Group"><select className="input" value={p.group_id || a.groups[0].id} onChange={(e) => setP({ ...p, group_id: e.target.value })}>{a.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
                  <div className="flex items-end"><button className="btn-primary" disabled={!p.email || addP.isPending} onClick={() => addP.mutate()}><Plus size={15}/> Add</button></div>
                </div>)}
              <ErrorNote error={addP.error ?? delP.error ?? invite.error}/>
            </div>)}
        </FormSection>
      </div>

      {a.type === "traditional" && !survey && <BusinessGroups {...ctx}/>}
      {(external || survey) && <TopicIdeas a={a} canEdit={canEdit} reload={reload}/>}
      <div className="flex justify-end"><button className="btn-primary" onClick={() => go(a.type === "traditional" && survey ? "business" : "scoring")}><Check size={15}/> {a.type === "traditional" && survey ? "Continue to business" : "Continue to scoring"}</button></div>
      {edit && <EditParticipant x={edit} a={a} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }}/>}
      {bulk && <BulkUpload a={a} onClose={() => setBulk(false)} onDone={() => reload()}/>}
      {outbox && <Outbox aid={a.id} onClose={() => setOutbox(false)}/>}
      {node}
    </div>);
}
export function EditParticipant({ x, a, onClose, onDone }) {
    const [f, setF] = useState({ name: x.name, email: x.email, group_id: x.group_id ?? "" });
    const m = useMutation({ mutationFn: () => api.put(`/participants/${x.id}`, f), onSuccess: onDone });
    return (<Modal title="Edit participant" onClose={onClose} wide={false}>
      <FormSection title="Details" subtitle={x.responded_at ? "This person has already responded. Moving them to another group moves their answers with them." : undefined}>
        <div className="flex flex-col gap-4">
          <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })}/></Field>
          <Field label="Email" required hint="Their personal link stays the same; the shared link recognises the new address."><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })}/></Field>
          <Field label={x.audience === "business" ? "Business group" : "Stakeholder group"}><select className="input" value={f.group_id} onChange={(e) => setF({ ...f, group_id: e.target.value })}>{(x.audience === "business" ? a.bgroups : a.groups).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        </div>
      </FormSection>
      <ErrorNote error={m.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.email || m.isPending} onClick={() => m.mutate()}>Save</button></div>
    </Modal>);
}
function BulkUpload({ a, onClose, onDone }) {
    const [target, setTarget] = useState(""); // "" = group column in the file
    const [rows, setRows] = useState([]);
    const [fileName, setFileName] = useState("");
    const [err, setErr] = useState(null);
    const [result, setResult] = useState(null);
    const input = useRef(null);
    const m = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/participants/bulk`, { group_id: target || undefined, rows }), onSuccess: (r) => { setResult(r); onDone(); } });
    const template = () => download(target ? "survey-emails.csv" : "survey-participants.csv", target ? "email,name\nanita@example.com,Anita Rao\nvikram@example.com,Vikram Shah\n" : `group,email,name\n${(a.groups[0]?.name ?? "Investors")},anita@example.com,Anita Rao\n${(a.groups[1]?.name ?? "Employees")},vikram@example.com,Vikram Shah\n`);
    const load = async (f) => {
        setErr(null);
        setResult(null);
        setFileName(f.name);
        const table = parseCsv(await f.text());
        if (!table.length) {
            setErr("The file is empty.");
            setRows([]);
            return;
        }
        const first = table[0].map((h) => h.toLowerCase());
        const hasHeader = first.includes("email");
        const col = (n, fallback) => (hasHeader ? first.indexOf(n) : fallback);
        const ei = col("email", target ? 0 : 1), ni = col("name", target ? 1 : 2), gi = col("group", 0);
        if (hasHeader && ei < 0) {
            setErr("Missing an 'email' column.");
            return;
        }
        if (!target && hasHeader && gi < 0) {
            setErr("Missing a 'group' column - or pick a group above to add everyone to it.");
            return;
        }
        setRows(table.slice(hasHeader ? 1 : 0).map((r) => ({ email: r[ei] ?? "", name: ni >= 0 ? r[ni] : "", group: gi >= 0 && !target ? r[gi] : undefined })));
    };
    return (<Modal title="Bulk upload participants" onClose={onClose} wide={false}>
      <FormSection title="1 · Choose how groups are set" subtitle="Add everyone to one group, or let the file say which group each person belongs to (missing groups are created).">
        <select className="input" value={target} onChange={(e) => { setTarget(e.target.value); setRows([]); setFileName(""); setResult(null); }}>
          <option value="">Use the "group" column in my file</option>
          {a.groups.map((g) => <option key={g.id} value={g.id}>Everyone joins: {g.name}</option>)}
        </select>
      </FormSection>
      <FormSection title="2 · Upload a CSV" subtitle={target ? "Columns: email (required), name (optional)." : "Columns: group, email (required), name (optional)."} right={<button className="btn-outline px-3 py-1.5" onClick={template}><Download size={14}/> Template</button>}>
        <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])}/>
        <button className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-sm text-ink-soft hover:bg-gray-50" onClick={() => input.current?.click()}>
          <Upload size={22}/>{fileName ? <span className="font-medium text-ink">{fileName} · {rows.length} rows read</span> : "Click to choose a .csv file"}
        </button>
        {err && <div className="mt-2"><ErrorNote error={err}/></div>}
        {rows.length > 0 && !result && (<div className="mt-3 max-h-40 overflow-y-auto rounded-lg border border-line text-xs">
            {rows.slice(0, 8).map((r, i) => <div key={i} className="flex gap-3 border-b border-line/60 px-3 py-1.5 last:border-0"><span className="w-28 truncate text-ink-soft">{r.group ?? gmapName(a, target)}</span><span className="flex-1 truncate">{r.email}</span><span className="truncate text-ink-soft">{r.name}</span></div>)}
            {rows.length > 8 && <div className="px-3 py-1.5 text-ink-soft">… and {rows.length - 8} more</div>}
          </div>)}
      </FormSection>
      {result && (<FormSection title="Result">
          <p className="text-sm"><b>{result.added}</b> added{result.groups_created.length ? ` · new groups: ${result.groups_created.join(", ")}` : ""}{result.skipped.length ? ` · ${result.skipped.length} skipped` : ""}.</p>
          {result.skipped.length > 0 && <ul className="mt-2 max-h-36 overflow-y-auto text-xs text-amber-800">{result.skipped.map((s) => <li key={s.row}>Row {s.row}: {s.email || "(empty)"} - {s.reason}</li>)}</ul>}
        </FormSection>)}
      <ErrorNote error={m.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>{result ? "Close" : "Cancel"}</button>
        {!result && <button className="btn-primary" disabled={!rows.length || m.isPending} onClick={() => m.mutate()}>Add {rows.length || ""} participants</button>}</div>
    </Modal>);
}
const gmapName = (a, id) => a.groups.find((g) => g.id === id)?.name ?? "";
function Outbox({ aid, onClose }) {
    const q = useQuery({ queryKey: ["outbox", aid], queryFn: () => api.get(`/assessments/${aid}/outbox`) });
    const [open, setOpen] = useState(null);
    return (<Modal title="Invitation outbox" onClose={onClose}>
      <FormSection title="Emails prepared or sent for this assessment" subtitle="Every invitation prepared or sent for this assessment.">
        {!q.data?.length ? <p className="text-sm text-ink-soft">Nothing yet.</p> : (<div className="divide-y divide-line/70 rounded-lg border border-line">
            {q.data.map((m) => (<div key={m.id} className="px-3 py-2 text-sm">
                <button className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(open === m.id ? null : m.id)}>
                  <Badge tone={m.status === "sent" ? "green" : m.status === "failed" ? "red" : "amber"} tiny>{m.status}</Badge>
                  <span className="flex-1 truncate font-medium">{m.to}</span><span className="text-xs text-ink-soft">{fmt.dateTime(m.at)}</span>
                </button>
                {open === m.id && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-xs">{m.subject}{"\n\n"}{m.body}{m.error ? `\n\n! ${m.error}` : ""}</pre>}
              </div>))}
          </div>)}
      </FormSection>
    </Modal>);
}
