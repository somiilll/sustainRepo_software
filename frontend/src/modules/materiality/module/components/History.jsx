import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, GitCompare, History as HistoryIcon } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, Drawer, ErrorNote, Field, FormSection, Loading, Modal, Segmented } from "../../ui";
import { Hint } from "../shared";
const KIND_TONE = {
    created: "green", settings: "gray", topics: "blue", iros: "purple", scores: "blue", survey: "green", stakeholders: "gray", override: "amber", reopened: "red", restored: "amber", status: "green", published: "green",
};
const FILTERS = [["all", "All"], ["topics", "Topics"], ["iros", "IROs"], ["scores", "Scores"], ["survey", "Survey"], ["stakeholders", "Stakeholders"], ["override", "Overrides"], ["settings", "Settings"], ["published", "Publishing"], ["status", "Status"]];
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
/** Overall version history for the whole assessment: saved versions to compare against, plus the full activity log. View only. */
export function VersionHistory({ a, canEdit, onClose }) {
    const qc = useQueryClient();
    const [filter, setFilter] = useState("all");
    const [snap, setSnap] = useState(false);
    const [label, setLabel] = useState("");
    const [note, setNote] = useState("");
    const [cmp, setCmp] = useState(null);
    const hist = useHistory(a);
    const vers = useQuery({ queryKey: ["versions", a.id, a.updated_at, a.status], queryFn: () => api.get(`/assessments/${a.id}/versions`) });
    const save = useMutation({ mutationFn: () => api.post(`/assessments/${a.id}/versions`, { label, note }), onSuccess: () => { setSnap(false); setLabel(""); setNote(""); qc.invalidateQueries({ queryKey: ["versions", a.id] }); } });
    const all = hist.data ?? [];
    const pubAt = all.findIndex((h) => h.kind === "published");
    const lastPub = pubAt >= 0 ? all[pubAt] : null;
    const since = pubAt > 0 ? all.slice(0, pubAt) : [];
    const items = all.filter((h) => filter === "all" || h.kind === filter);
    const kindLabel = (k) => ({ approval: "Approved", submit: "Submitted", manual: "Saved version", auto: "Automatic" }[k ?? ""] ?? "Version");
    return (<Modal title="Version history" onClose={onClose}>
      <div className="grid gap-5 xl:grid-cols-[1fr_1.1fr]">
        <FormSection title="Saved versions" right={canEdit && a.status !== "approved" ? <button className="btn-primary whitespace-nowrap px-4 py-1.5" onClick={() => setSnap(true)}><Camera size={14}/> Save version</button> : undefined}>
          {vers.isLoading ? <Loading /> : !vers.data?.length ? <Hint>No saved versions yet. Submitting or approving the assessment creates one, or save one now.</Hint> : (<div className="divide-y divide-line/70 rounded-lg border border-line">
              {vers.data.map((v) => (<div key={v.id} className="flex flex-col gap-2 px-3 py-3">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0 font-medium">{v.label}</div><Badge tone={v.kind === "approval" ? "green" : v.kind === "auto" ? "gray" : "blue"} tiny>{kindLabel(v.kind)}</Badge></div>
                  <div className="text-xs text-ink-soft">{v.by} · {fmt.dateTime(v.created_at)} · {v.material} material topics</div>
                  {v.note && <div className="rounded-lg bg-gray-50 px-2.5 py-1.5 text-xs text-ink"><b>Reason:</b> {v.note}</div>}
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="btn-outline rounded-full px-2.5 py-1" onClick={() => setCmp({ v, b: "current" })}><GitCompare size={13}/> Compare with now</button>
                    {vers.data.length > 1 && <select className="input w-auto py-1 text-xs" value="" onChange={(e) => e.target.value && setCmp({ v, b: e.target.value })} data-testid={`compare-with-${v.id}`}>
                        <option value="">Compare with another version…</option>
                        {vers.data.filter((x) => x.id !== v.id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>}
                  </div>
                </div>))}
            </div>)}
          <div className="mt-2"><ErrorNote error={vers.error}/></div>
        </FormSection>

        <FormSection title="Activity" subtitle="Everything that changed, by whom and when." right={<HistoryIcon size={18} className="text-ink-soft"/>}>
          {lastPub ? (<div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3" data-testid="since-publish">
              <div className="text-sm font-semibold text-emerald-900">Published {fmt.dateTime(lastPub.at)} by {lastPub.by}</div>
              <div className="mt-0.5 text-xs text-emerald-800">{a.status !== "approved" ? "Reopened since then. " : ""}{since.length ? `${since.length} change${since.length > 1 ? "s" : ""} since publishing:` : "No changes since publishing."}</div>
              {since.length > 0 && <div className="mt-2"><Timeline items={since} empty=""/></div>}
            </div>) : <p className="mb-4 rounded-xl bg-gray-50 px-3 py-2 text-xs text-ink-soft">Not published yet.</p>}
          <div className="mb-3 overflow-x-auto"><Segmented value={filter} onChange={setFilter} options={FILTERS.map(([v, l]) => ({ value: v, label: l }))}/></div>
          {hist.isLoading ? <Loading /> : <Timeline items={items} empty="Nothing here yet."/>}
        </FormSection>
      </div>

      {snap && (<Modal title="Save version" onClose={() => setSnap(false)} wide={false}>
          <FormSection title="Name this version" subtitle="A frozen copy of the topics, scores and settings as they are now, which you can compare against later."><Field label="Label"><input className="input" autoFocus placeholder="e.g. Before the board review" value={label} onChange={(e) => setLabel(e.target.value)}/></Field>
            <div className="mt-3"><Field label="Reason for change (optional)"><textarea className="input" rows={2} placeholder="e.g. Board asked us to re-rate climate topics" value={note} onChange={(e) => setNote(e.target.value)} data-testid="version-note"/></Field></div></FormSection>
          <ErrorNote error={save.error}/>
          <div className="flex justify-end gap-3"><button className="btn-outline rounded-full" onClick={() => setSnap(false)}>Cancel</button><button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>Save</button></div>
        </Modal>)}
      {cmp && <CompareDrawer aid={a.id} v={cmp.v} b={cmp.b} onClose={() => setCmp(null)}/>}
    </Modal>);
}
function CompareDrawer({ aid, v, b, onClose }) {
    const q = useQuery({ queryKey: ["compare", aid, v.id, b], queryFn: () => api.get(`/assessments/${aid}/versions-compare?a=${v.id}&b=${b}`) });
    const c = q.data;
    const List = ({ title, items, tone }) => items.length ? (<div><h4 className="mb-1.5 text-sm font-semibold">{title}</h4><div className="flex flex-wrap gap-1.5">{items.map((x) => <Badge key={x} tone={tone}>{x}</Badge>)}</div></div>) : null;
    const nothing = c && !c.topics_added.length && !c.topics_removed.length && !c.became_material.length && !c.no_longer_material.length && !c.changed.length && !c.settings.length && !c.iros.length && !c.overrides.length && !c.questions.length && !c.groups.length;
    return (<Drawer title={`"${c?.from ?? v.label}" → ${c?.to === "Current" || !c ? "now" : `"${c.to}"`}`} onClose={onClose}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error}/> : c && (<div className="flex flex-col gap-5">
          <div className="text-sm">Material topics: <b>{c.material_count[0]}</b> → <b>{c.material_count[1]}</b></div>
          {c.from_note && <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm"><b>Reason recorded:</b> {c.from_note}</div>}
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
          {[["Impacts, risks and opportunities", c.iros], ["Overrides", c.overrides], ["Custom topic questions", c.questions], ["Stakeholder groups", c.groups]].map(([t, l]) => l.length > 0 && <div key={t}><h4 className="mb-1.5 text-sm font-semibold">{t}</h4><ul className="list-disc pl-5 text-sm">{l.map((x) => <li key={x}>{x}</li>)}</ul></div>)}
        </div>)}
    </Drawer>);
}
