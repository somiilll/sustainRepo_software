import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, GitCompare, History as HistoryIcon } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, Drawer, ErrorNote, Field, FormSection, Loading, Modal, Segmented } from "../../ui";
import { Hint } from "../shared";
const KIND_TONE = {
    created: "green", settings: "gray", topics: "blue", iros: "purple", scores: "blue", survey: "green", stakeholders: "gray", override: "amber", reopened: "red", restored: "amber", status: "green",
};
const FILTERS = [["all", "All"], ["topics", "Topics"], ["iros", "IROs"], ["scores", "Scores"], ["survey", "Survey"], ["stakeholders", "Stakeholders"], ["override", "Overrides"], ["settings", "Settings"], ["status", "Status"]];
/** Which kinds of change belong to which step of the assessment. */
export const STEP_KINDS = {
    setup: { label: "Setup", kinds: ["created", "settings"] },
    topics: { label: "Topics", kinds: ["topics"] },
    stakeholders: { label: "Stakeholders", kinds: ["stakeholders", "survey"] },
    business: { label: "Business", kinds: ["stakeholders", "survey"] },
    scoring: { label: "Scoring", kinds: ["scores", "iros", "survey"] },
    results: { label: "Results", kinds: ["override"] },
    approval: { label: "Approval", kinds: ["status", "reopened"] },
};
function useHistory(a) {
    return useQuery({ queryKey: ["history", a.id, a.updated_at], queryFn: () => api.get(`/assessments/${a.id}/history`) });
}
function Timeline({ items, empty, full }) {
    if (!items.length)
        return <p className="text-sm text-ink-soft">{empty}</p>;
    return (<ol className={full ? "" : "max-h-[560px] overflow-y-auto"}>
      {items.map((h, i) => (<li key={i} className="flex gap-3 border-l-2 border-line pb-3 pl-3">
          <div className="min-w-0 flex-1"><div className="text-sm">{h.summary}</div><div className="mt-0.5 flex items-center gap-2 text-xs text-ink-soft"><Badge tone={KIND_TONE[h.kind] ?? "gray"} tiny>{h.kind}</Badge>{h.by} · {fmt.dateTime(h.at)}</div></div>
        </li>))}
    </ol>);
}
/** "History" button shown on every step: opens only what changed in that step. */
export function StepHistory({ a, step }) {
    const [open, setOpen] = useState(false);
    const cfg = STEP_KINDS[step];
    const hist = useHistory(a);
    if (!cfg)
        return null;
    const items = (hist.data ?? []).filter((h) => cfg.kinds.includes(h.kind));
    return (<>
      <button className="btn-outline px-3 py-1.5" onClick={() => setOpen(true)} title={`What changed in ${cfg.label}`}><HistoryIcon size={14}/> History</button>
      {open && (<Drawer title={`${cfg.label} history`} onClose={() => setOpen(false)}>
          {hist.isLoading ? <Loading /> : <Timeline full items={items} empty={`Nothing has changed in ${cfg.label.toLowerCase()} yet.`}/>}
        </Drawer>)}
    </>);
}
/** Overall version history for the whole assessment: saved versions to compare against, plus the full activity log. View only. */
export function VersionHistory({ a, canEdit, onClose }) {
    const qc = useQueryClient();
    const [filter, setFilter] = useState("all");
    const [snap, setSnap] = useState(false);
    const [label, setLabel] = useState("");
    const [cmp, setCmp] = useState(null);
    const hist = useHistory(a);
    const vers = useQuery({ queryKey: ["versions", a.id, a.updated_at, a.status], queryFn: () => api.get(`/assessments/${a.id}/versions`) });
    const save = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/versions`, { label }), onSuccess: () => { setSnap(false); setLabel(""); qc.invalidateQueries({ queryKey: ["versions", a.id] }); } });
    const items = (hist.data ?? []).filter((h) => filter === "all" || h.kind === filter);
    const kindLabel = (k) => ({ approval: "Approved", submit: "Submitted", manual: "Saved version", auto: "Automatic" }[k ?? ""] ?? "Version");
    return (<Modal title="Version history" onClose={onClose}>
      <div className="grid gap-5 xl:grid-cols-[1fr_1.1fr]">
        <FormSection title="Saved versions" subtitle="Taken when you submit or approve, and whenever you save one yourself. Compare any of them with the assessment as it is now." right={canEdit && a.status !== "approved" ? <button className="btn-primary whitespace-nowrap px-4 py-1.5" onClick={() => setSnap(true)}><Camera size={14}/> Save version</button> : undefined}>
          {vers.isLoading ? <Loading /> : !vers.data?.length ? <Hint>No saved versions yet. Submitting or approving the assessment creates one, or save one now.</Hint> : (<div className="divide-y divide-line/70 rounded-lg border border-line">
              {vers.data.map((v) => (<div key={v.id} className="flex flex-col gap-2 px-3 py-3">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0 font-medium">{v.label}</div><Badge tone={v.kind === "approval" ? "green" : v.kind === "auto" ? "gray" : "blue"} tiny>{kindLabel(v.kind)}</Badge></div>
                  <div className="text-xs text-ink-soft">{v.by} · {fmt.dateTime(v.created_at)} · {v.material} material topics</div>
                  <button className="btn-outline px-2.5 py-1" onClick={() => setCmp(v)}><GitCompare size={13}/> Compare with now</button>
                </div>))}
            </div>)}
          <div className="mt-2"><ErrorNote error={vers.error}/></div>
        </FormSection>

        <FormSection title="Activity" subtitle="Everything that changed, by whom and when." right={<HistoryIcon size={18} className="text-ink-soft"/>}>
          <div className="mb-3 overflow-x-auto"><Segmented value={filter} onChange={setFilter} options={FILTERS.map(([v, l]) => ({ value: v, label: l }))}/></div>
          {hist.isLoading ? <Loading /> : <Timeline items={items} empty="Nothing here yet."/>}
        </FormSection>
      </div>

      {snap && (<Modal title="Save version" onClose={() => setSnap(false)} wide={false}>
          <FormSection title="Name this version" subtitle="A frozen copy of the topics, scores and settings as they are now, which you can compare against later."><Field label="Label"><input className="input" autoFocus placeholder="e.g. Before the board review" value={label} onChange={(e) => setLabel(e.target.value)}/></Field></FormSection>
          <ErrorNote error={save.error}/>
          <div className="flex justify-end gap-3"><button className="btn-outline" onClick={() => setSnap(false)}>Cancel</button><button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>Save</button></div>
        </Modal>)}
      {cmp && <CompareDrawer aid={a.id} v={cmp} onClose={() => setCmp(null)}/>}
    </Modal>);
}
function CompareDrawer({ aid, v, onClose }) {
    const q = useQuery({ queryKey: ["compare", aid, v.id], queryFn: () => api.get(`/assessments/${aid}/versions-compare?a=${v.id}`) });
    const c = q.data;
    const List = ({ title, items, tone }) => items.length ? (<div><h4 className="mb-1.5 text-sm font-semibold">{title}</h4><div className="flex flex-wrap gap-1.5">{items.map((x) => <Badge key={x} tone={tone}>{x}</Badge>)}</div></div>) : null;
    const nothing = c && !c.topics_added.length && !c.topics_removed.length && !c.became_material.length && !c.no_longer_material.length && !c.changed.length && !c.settings.length;
    return (<Drawer title={`"${v.label}" → now`} onClose={onClose}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error}/> : c && (<div className="flex flex-col gap-5">
          <div className="text-sm">Material topics: <b>{c.material_count[0]}</b> → <b>{c.material_count[1]}</b></div>
          {nothing && <Hint>No differences - the assessment is the same as this version.</Hint>}
          <List title="Became material" items={c.became_material} tone="green"/>
          <List title="No longer material" items={c.no_longer_material} tone="red"/>
          <List title="Topics added" items={c.topics_added} tone="blue"/>
          <List title="Topics removed" items={c.topics_removed} tone="blue"/>
          {c.changed.length > 0 && (<div><h4 className="mb-1.5 text-sm font-semibold">Score changes</h4>
              <div className="divide-y divide-line/70 rounded-lg border border-line text-sm">
                {c.changed.map((x) => (<div key={x.topic} className="px-3 py-2"><div className="font-medium">{x.topic}</div>
                    {Object.entries(x.scores).map(([k, [o, n]]) => <div key={k} className="text-xs text-ink-soft">{{ x: "Business / likelihood", y: "Stakeholders / magnitude", impact: "Impact", financial: "Financial" }[k] ?? k}: {fmt.n(o)} → {fmt.n(n)}</div>)}
                    {x.material[0] !== x.material[1] && <div className="text-xs text-amber-700">{x.material[0] ? "material → not material" : "not material → material"}</div>}</div>))}
              </div></div>)}
          {c.settings.length > 0 && <div><h4 className="mb-1.5 text-sm font-semibold">Settings</h4><ul className="list-disc pl-5 text-sm">{c.settings.map((s) => <li key={s}>{s}</li>)}</ul></div>}
        </div>)}
    </Drawer>);
}
