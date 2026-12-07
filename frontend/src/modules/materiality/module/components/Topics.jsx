import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Library, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { Badge, ErrorNote, Field, FormSection, Loading, Modal, Segmented } from "../../ui";
import { EsrsTags, Hint, ThemeDot } from "../shared";
export default function Topics({ a, reload, canEdit, go }) {
    const [tab, setTab] = useState("suggested");
    const [picked, setPicked] = useState(new Set());
    const [custom, setCustom] = useState(false);
    const esrs = a.settings.topic_list === "esrs";
    const sug = useQuery({ queryKey: ["suggestions", a.sector, a.subsector, esrs, a.fy], queryFn: () => api.get(`/suggestions?sector=${a.sector ?? ""}&subsector=${a.subsector ?? ""}&topic_list=${esrs ? "esrs" : "gri"}&fy=${encodeURIComponent(a.fy)}`) });
    const lib = useQuery({ queryKey: ["library", a.fy], queryFn: () => api.get(`/library?fy=${encodeURIComponent(a.fy)}`) });
    const have = new Set(a.topics.map((t) => (esrs ? t.esrs_code : t.family)));
    const addMany = useMutation({ mutationFn: (families) => api.post(`/assessments/${a.id}/topics/from-suggestions`, { families }), onSuccess: () => { setPicked(new Set()); reload(); } });
    const addOne = useMutation({ mutationFn: (family) => api.post(`/assessments/${a.id}/topics`, esrs ? { esrs_code: family } : { family }), onSuccess: reload });
    const del = useMutation({ mutationFn: (id) => api.del(`/topics/${id}`), onSuccess: reload });
    const toggle = (f) => setPicked((s) => { const n = new Set(s); n.has(f) ? n.delete(f) : n.add(f); return n; });
    const [theme, setTheme] = useState("All");
    const families = useMemo(() => (lib.data?.families ?? []).filter((f) => theme === "All" || (theme === "Sector-specific" ? f.kind === "sector" : f.kind === "gri" && f.theme === theme)), [lib.data, theme]);
    const open = (sug.data?.suggestions ?? []).filter((s) => !have.has(s.family));
    const allPicked = open.length > 0 && open.every((s) => picked.has(s.family));
    return (<div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
      <FormSection title="Add topics" subtitle={esrs ? "Start from what is typical for your sector, browse the ESRS topics, or add your own. Each ESRS topic is linked to the GRI topics that cover the same ground." : "Start from what is typical for your sector, browse the GRI topic standards, or add your own."} right={<Segmented pill value={tab} onChange={setTab} options={[{ value: "suggested", label: "Suggested" }, { value: "library", label: esrs ? "ESRS topics" : "GRI library" }, { value: "custom", label: "Custom" }]}/>}>
        {tab === "suggested" && (sug.isLoading ? <Loading /> : (<div className="flex flex-col gap-3">
              {canEdit && open.length > 0 && (<div className="flex flex-wrap items-center gap-2">
                  <button className="btn-outline" onClick={() => setPicked(allPicked ? new Set() : new Set(open.map((s) => s.family)))}>{allPicked ? "Clear selection" : `Select all (${open.length})`}</button>
                  <button className="btn-primary" disabled={!picked.size || addMany.isPending} onClick={() => addMany.mutate([...picked])}><Plus size={15}/> Add {picked.size || ""} selected</button>
                </div>)}
              <div className="divide-y divide-line/70 rounded-lg border border-line">
                {open.map((s) => (<label key={s.family} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-gray-50">
                    <input type="checkbox" className="mt-1 accent-green-800" disabled={!canEdit} checked={picked.has(s.family)} onChange={() => toggle(s.family)}/>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><ThemeDot theme={s.theme}/><span className="font-medium">{s.title}</span><span className="text-xs text-ink-soft">{s.standard}{s.gri?.length ? ` · GRI ${s.gri.join(", ")}` : ""}</span></div>
                      <p className="mt-0.5 text-[13px] leading-snug text-ink-soft">{s.description}</p>
                      {s.typicality && s.why && <p className="mt-1 text-[13px] leading-snug"><b>{s.typicality === "core" ? "Core for your sector" : s.typicality === "subsector" ? "Typical for your sub-sector" : "Common in your sector"}:</b> {s.why}</p>}
                      {s.typicality && <p className="mt-0.5 text-[11px] text-ink-soft" title={(s.evidence_sources ?? []).join("\n")}>{s.published ? `Source: ${(s.evidence_sources ?? []).filter((x) => /^(GRI|SASB)/.test(x)).join("; ")}` : "Basis: SustainRepo sector profile (own judgement, not published guidance)"}</p>}
                      {s.reasons.filter((x) => !/^(Core topic|Common topic|Typical for|GRI |Applies to most)/.test(x)).length > 0 && <p className="mt-0.5 text-[11px] text-ink-soft">Your data: {s.reasons.filter((x) => !/^(Core topic|Common topic|Typical for|GRI |Applies to most)/.test(x)).join("; ")}</p>}
                    </div>
                  </label>))}
                {!open.length && <div className="p-4 text-sm text-ink-soft">All suggested topics are already added.</div>}
              </div>
            </div>))}
        {tab === "library" && esrs && (<div className="divide-y divide-line/70 rounded-lg border border-line">
            {(lib.data?.esrs_topics ?? []).map((t) => (<div key={t.code} className="flex items-center gap-3 px-3 py-2.5">
                <ThemeDot theme={t.theme}/>
                <div className="min-w-0 flex-1"><div className="font-medium">{t.code} · {t.title}</div><div className="text-xs text-ink-soft">{t.description}</div><div className="text-[11px] text-ink-soft">Covers GRI {t.gri.join(", ")}</div></div>
                {have.has(t.code) ? <Badge tone="green" tiny>Added</Badge> : <button className="btn-outline px-3 py-1" disabled={!canEdit} onClick={() => addOne.mutate(t.code)}><Plus size={13}/> Add</button>}
              </div>))}
          </div>)}
        {tab === "library" && !esrs && (<div className="flex flex-col gap-3">
            <Segmented value={theme} onChange={setTheme} options={["All", "Environment", "Social", "Governance", "Economic", "Sector-specific"].map((v) => ({ value: v, label: v }))}/>
            <div className="max-h-[460px] divide-y divide-line/70 overflow-y-auto rounded-lg border border-line">
              {families.map((f) => (<div key={f.family} className="flex items-center gap-3 px-3 py-2">
                  <ThemeDot theme={f.theme}/>
                  <div className="min-w-0 flex-1"><div className="font-medium">{f.title}</div><div className="text-xs text-ink-soft">{f.standard}:{f.year} · {f.disclosure_count} disclosures</div></div>
                  <EsrsTags tags={f.esrs}/>
                  {have.has(f.family) ? <Badge tone="green" tiny>Added</Badge> : <button className="btn-outline px-3 py-1" disabled={!canEdit} onClick={() => addOne.mutate(f.family)}><Plus size={13}/> Add</button>}
                </div>))}
            </div>
          </div>)}
        {tab === "custom" && (<div className="flex flex-col gap-3">
            <Hint>A custom topic must map to at least one GRI disclosure (so its KPIs can be switched on after approval), or be marked narrative-only.</Hint>
            <button className="btn-primary" disabled={!canEdit} onClick={() => setCustom(true)}><Plus size={15}/> New custom topic</button>
          </div>)}
        <div className="mt-3"><ErrorNote error={addMany.error ?? addOne.error}/></div>
      </FormSection>

      <FormSection title={`Selected topics (${a.topics.length})`} subtitle="These are what stakeholders and your team will score." right={<button className="btn-primary whitespace-nowrap px-4 py-1.5 text-[13px]" disabled={!a.topics.length} onClick={() => go(a.type === "financial" ? "scoring" : "stakeholders")}>{a.type === "financial" ? "Continue to scoring" : "Continue to stakeholders"}</button>}>
        {!a.topics.length ? <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-ink-soft"><Library size={26}/>No topics yet - add some from the left.</div> : (<div className="divide-y divide-line/70 rounded-lg border border-line">
            {a.topics.map((t) => (<div key={t.id} className="flex items-center gap-3 px-3 py-2">
                <ThemeDot theme={t.theme}/>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{t.name}</div>
                  <div className="text-xs text-ink-soft">{t.esrs_code ? `ESRS ${t.esrs_code} · GRI ${(t.families ?? []).join(", ")}` : t.family ? `GRI ${t.gri_no ?? t.family}` : t.narrative_only ? "Narrative only" : t.disclosures.join(", ")} {t.source === "suggested" && "· suggested"}</div>
                </div>
                <EsrsTags tags={t.esrs}/>
                {canEdit && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Remove" onClick={() => confirm(`Remove "${t.name}" and its scores?`) && del.mutate(t.id)}><Trash2 size={15}/></button>}
              </div>))}
          </div>)}
        <ErrorNote error={del.error}/>
      </FormSection>
      {custom && <CustomTopic aid={a.id} onClose={() => setCustom(false)} onDone={() => { setCustom(false); reload(); }}/>}
    </div>);
}
function CustomTopic({ aid, onClose, onDone }) {
    const [name, setName] = useState("");
    const [ids, setIds] = useState("");
    const [narr, setNarr] = useState(false);
    const m = useMutation({
        mutationFn: () => api.post(`/assessments/${aid}/topics`, { name, narrative_only: narr, disclosures: ids.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) }),
        onSuccess: onDone,
    });
    return (<Modal title="New custom topic" onClose={onClose} wide={false}>
      <FormSection title="Topic">
        <div className="flex flex-col gap-4">
          <Field label="Name" required><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Product stewardship"/></Field>
          <Field label="GRI disclosures to switch on if material" hint='Use the KPI ids, comma separated - e.g. "416-1: 2016, 417-1: 2016"'>
            <textarea className="input" rows={2} disabled={narr} value={ids} onChange={(e) => setIds(e.target.value)}/>
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-green-800" checked={narr} onChange={(e) => setNarr(e.target.checked)}/> Narrative only (no KPIs attached)</label>
        </div>
      </FormSection>
      <ErrorNote error={m.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!name || m.isPending} onClick={() => m.mutate()}>Add topic</button></div>
    </Modal>);
}
