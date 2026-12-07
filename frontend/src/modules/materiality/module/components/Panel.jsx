import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, Copy, Download, Paperclip, Plus, Trash2, Users } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ErrorNote, useToast } from "../../ui";
const ROLE = { both: "Impacts + financial", impact: "Impacts only", financial: "Risks & opportunities only" };
const DIM = { scale: "scale", scope: "scope", irremediability: "irrem.", likelihood: "likelihood", magnitude: "magnitude" };
export function usePanel(a, enabled = true) {
    return useQuery({ queryKey: ["panel", a.id, a.updated_at], queryFn: () => api.get(`/assessments/${a.id}/panel`), enabled: enabled && a.type === "double" });
}
/** IRO step: invite several people to score the same IROs. Each gets a personal link; the median of their scores is written into the register. */
export function PanelCard({ a, canEdit, reload }) {
    const q = usePanel(a, canEdit);
    const { toast, node } = useToast();
    const [open, setOpen] = useState(false);
    const [f, setF] = useState({ name: "", email: "", role: "both" });
    const add = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/panel`, f), onSuccess: () => { setF({ name: "", email: "", role: f.role }); q.refetch(); } });
    const del = useMutation({ mutationFn: (id) => api.del(`/panel/${id}`), onSuccess: () => { q.refetch(); reload(); } });
    const members = q.data?.members ?? [];
    const done = members.filter((m) => m.submitted_at).length;
    if (!canEdit && !members.length)
        return null;
    return (<div className="card">
      <button className="flex w-full items-center gap-3 px-5 py-3 text-left" onClick={() => setOpen(!open)}>
        <Users size={17} className="text-brand"/>
        <div className="flex-1"><div className="text-[15px] font-semibold">Scoring panel</div>
          <div className="text-xs text-ink-soft">{members.length ? `${done} of ${members.length} people have submitted. The median of their scores is used for each IRO.` : "Optional: let several people (for example the EHS head and the Finance head) score the same IROs. The median is used and wide disagreement is flagged."}</div></div>
        {members.length > 0 && <Badge tone={done === members.length ? "green" : "amber"}>{done}/{members.length} submitted</Badge>}
        <ChevronDown size={16} className={`text-ink-soft transition ${open ? "rotate-180" : ""}`}/>
      </button>
      {open && (<div className="flex flex-col gap-3 border-t border-line px-5 py-4">
          <p className="text-[13px] text-ink-soft">Add the IROs first, then invite the panel: each person opens a personal link and scores the IROs for their part. Their median replaces the value in the register, unless your team sets its own value for an IRO. Send the link yourself (it is not emailed automatically).</p>
          {members.length > 0 && (<div className="divide-y divide-line/70 rounded-lg border border-line">
              {members.map((m) => (<div key={m.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><div className="font-medium">{m.name || m.email}</div><div className="text-xs text-ink-soft">{m.email} · {ROLE[m.role]}</div></div>
                  <span className="text-xs text-ink-soft">{m.scored} of {m.of} scored</span>
                  <Badge tone={m.submitted_at ? "green" : m.scored ? "amber" : "gray"} tiny>{m.submitted_at ? `Submitted ${fmt.dateTime(m.submitted_at)}` : m.scored ? "Draft saved" : "Not started"}</Badge>
                  <button className="btn-outline px-2.5 py-1" title="Copy this person's scoring link" onClick={async () => { await navigator.clipboard?.writeText(m.link); toast("Link copied"); }}><Copy size={13}/> Link</button>
                  {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Remove from the panel (their scores are removed too)" onClick={() => confirm(`Remove ${m.name || m.email} and their scores?`) && del.mutate(m.id)}><Trash2 size={14}/></button>}
                </div>))}
            </div>)}
          {canEdit && (<div className="flex flex-wrap gap-2">
              <input className="input w-44" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })}/>
              <input className="input w-56" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })}/>
              <select className="input w-56" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <button className="btn-primary" disabled={!f.email || add.isPending} onClick={() => add.mutate()}><Plus size={14}/> Add to panel</button>
            </div>)}
          <ErrorNote error={add.error ?? del.error}/>
        </div>)}
      {node}
    </div>);
}
/** Under an IRO's score: how many people scored it, how far apart they were, and whose value is in use. */
export function PanelNote({ iro, scores, canEdit, onChanged }) {
    const back = useMutation({ mutationFn: () => api.post(`/iros/${iro.id}/use-panel`), onSuccess: onChanged });
    const p = iro.panel;
    if (!p)
        return null;
    const tip = (scores ?? []).map((s) => `${s.by}: ${Object.entries(s.values).map(([k, v]) => `${DIM[k] ?? k} ${v}`).join(", ")}${s.note ? ` - "${s.note}"` : ""}`).join("\n");
    return (<div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-normal" title={tip || undefined}>
      <Badge tone={p.divergent ? "amber" : "gray"} tiny>panel of {p.n}{p.divergent ? ` · wide spread (${p.spread})` : ""}</Badge>
      {iro.manual_lock && <><Badge tone="purple" tiny>team value</Badge>{canEdit && <button className="text-brand underline" disabled={back.isPending} onClick={() => back.mutate()}>use panel median</button>}</>}
    </div>);
}
/** Evidence files on a saved IRO (PDF, image, Excel, Word, CSV or text; 5 MB each, up to 5). */
export function IroFiles({ iro, canEdit, onChanged }) {
    const input = useRef(null);
    const [files, setFiles] = useState(iro.attachments ?? []);
    const up = useMutation({
        mutationFn: async (file) => {
            if (file.size > 5_000_000)
                throw new Error("The file is larger than 5 MB");
            const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("The file could not be read")); r.readAsDataURL(file); });
            return api.post(`/iros/${iro.id}/files`, { name: file.name, data });
        },
        onSuccess: (i) => { setFiles(i.attachments ?? []); onChanged(i); },
    });
    const del = useMutation({ mutationFn: (id) => api.del(`/files/${id}`).then(() => id), onSuccess: (id) => { const n = files.filter((x) => x.id !== id); setFiles(n); onChanged({ ...iro, attachments: n }); } });
    return (<div className="md:col-span-2">
      <span className="label">Evidence files</span>
      <div className="flex flex-col gap-1.5">
        {files.map((x) => (<div key={x.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[13px]">
            <Paperclip size={13} className="text-ink-soft"/><span className="min-w-0 flex-1 truncate">{x.name}</span><span className="text-xs text-ink-soft">{(x.size / 1024).toFixed(0)} KB</span>
            <button className="rounded p-1 text-ink-soft hover:bg-gray-100" title="Download" onClick={() => api.download(`/files/${x.id}`, x.name)}><Download size={14}/></button>
            {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Remove" onClick={() => del.mutate(x.id)}><Trash2 size={14}/></button>}
          </div>))}
        {canEdit && files.length < 5 && (<><input ref={input} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx,.csv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f)
            up.mutate(f); e.target.value = ""; }}/>
            <button className="btn-outline px-3 py-1" disabled={up.isPending} onClick={() => input.current?.click()}><Paperclip size={13}/> {up.isPending ? "Uploading…" : "Attach a file"}</button>
            <span className="ml-2 text-xs text-ink-soft">PDF, image, Excel, Word, CSV or text. 5 MB each, up to 5.</span></>)}
      </div>
      <ErrorNote error={up.error ?? del.error}/>
    </div>);
}
