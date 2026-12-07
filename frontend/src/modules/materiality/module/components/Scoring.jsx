import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, Lightbulb, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../api";
import { IroIcon } from "./IroViews";
import { IroFiles, PanelCard, PanelNote, usePanel } from "./Panel";
import { Badge, Empty, ErrorNote, Field, FormSection, Modal, Segmented, useToast } from "../../ui";
import { GriTag, Hint, SdgTags, IRO_KIND, NumberCell, RefreshButton, ThemeDot, validScore } from "../shared";
export default function Scoring(ctx) {
    const { a } = ctx;
    if (!a.topics.length)
        return <FormSection title="Scoring"><Empty icon={<Pencil size={22}/>} title="Add topics first" body="Pick the topics to assess in the Topics step." action={<button className="btn-primary" onClick={() => ctx.go("topics")}>Go to topics</button>}/></FormSection>;
    return a.type === "traditional" ? <TraditionalGrid {...ctx}/> : a.type === "financial" ? <FinancialGrid {...ctx}/> : <IroRegister {...ctx}/>;
}
/* ------------------------------------------------------------------ traditional: topic x (group, criterion) grid */
const CRIT = ["financial", "regulatory", "reputational", "strategic"];
function HowScoringWorks({ dbl }) {
    const [open, setOpen] = useState(false);
    return (<div className="rounded-xl border border-line bg-white">
      <button className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold" onClick={() => setOpen(!open)}>How scoring works<ChevronDown size={16} className={`transition ${open ? "rotate-180" : ""}`}/></button>
      {open && (<div className="flex flex-col gap-2 border-t border-line px-4 py-3 text-[13.5px] leading-relaxed">
          {dbl ? (<>
              <p>Every input is a number from <b>1 to 5</b> (decimals allowed). Results are on the same 1–5 scale, never above 5.</p>
              <p><b>Impact:</b> severity = mean of scale, scope (+ irremediability for negative impacts). Actual impacts score their severity; potential impacts score severity × likelihood ÷ 5; potential human-rights impacts keep their severity.</p>
              <p><b>Risk / opportunity:</b> magnitude × likelihood ÷ 5. A topic takes the highest (or mean) of its IROs per side and is material when impact <i>or</i> financial reaches its cut-off (default 3.0).</p>
            </>) : (<>
              <p>Every input is a number from <b>1 to 5</b> (decimals allowed); anything outside is rejected.</p>
              <p><b>Y (stakeholders)</b> = average of each group's scores, then weighted by the group's % weight. <b>X (business)</b> = weighted average of the four criteria.</p>
              <p>A topic is <b>High</b> when both X and Y reach their cut-offs (default 3.0), <b>Medium</b> when one does, otherwise <b>Low</b>. Results are always between 1 and 5.</p>
            </>)}
        </div>)}
    </div>);
}
function TraditionalGrid({ a, reload, canEdit, go, refresh, refreshing, updatedAt }) {
    const mode = a.settings.modes[0];
    const stakeholderEditable = canEdit && mode === "manual";
    const [enteredBy, setEnteredBy] = useState("");
    const bizSurvey = a.settings.business_mode === "survey";
    const [bgSel, setBgSel] = useState("");
    const bg = !bizSurvey && a.bgroups.length ? (a.bgroups.some((g) => g.id === bgSel) ? bgSel : a.bgroups[0].id) : ""; // manual entry is per business group when groups exist
    const [draft, setDraft] = useState({});
    const { toast, node } = useToast();
    const key = (t, kind, k) => `${t}|${kind}|${k}`;
    const stored = useMemo(() => {
        const m = {};
        a.scores.filter((s) => s.source !== "survey").forEach((s) => { m[key(s.topic_id, s.kind, s.kind === "stakeholder" ? s.group_id ?? "" : `${s.criterion}@${s.group_id ?? ""}`)] = s.value; });
        return m;
    }, [a.scores]);
    const survey = (t, g) => {
        const v = a.scores.filter((s) => s.topic_id === t && s.group_id === g && s.source === "survey");
        return v.length ? { avg: v.reduce((x, y) => x + y.value, 0) / v.length, n: v.length } : null;
    };
    const val = (k) => (k in draft ? draft[k] : stored[k] ?? "");
    const dirty = Object.keys(draft).length;
    const invalid = Object.values(draft).some((v) => !validScore(v));
    const save = useMutation({
        mutationFn: async () => {
            const scores = Object.entries(draft).filter(([, v]) => v !== "").map(([k, v]) => {
                const [topic_id, kind, id] = k.split("|");
                if (kind === "stakeholder")
                    return { topic_id, kind, group_id: id, value: v };
                const [criterion, gid] = id.split("@");
                return { topic_id, kind, criterion, ...(gid ? { group_id: gid } : {}), value: v };
            });
            if (scores.length)
                await api.put(`/assessments/${a.id}/scores`, { scores, entered_by: enteredBy || undefined });
        },
        onSuccess: () => { setDraft({}); reload(); },
    });
    const saveThen = async (then) => { try {
        await save.mutateAsync();
        if (then)
            then();
        else
            toast("Scores saved");
    }
    catch { /* error shown below */ } };
    if (!a.groups.length)
        return <FormSection title="Scoring"><Empty icon={<Pencil size={22}/>} title="Add stakeholder groups first" body="Stakeholder importance is scored per group." action={<button className="btn-primary" onClick={() => go("stakeholders")}>Go to stakeholders</button>}/></FormSection>;
    return (<div className="flex flex-col gap-4">
      <HowScoringWorks dbl={false}/>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Hint>
          {mode === "external" ? "Stakeholder scores come from the survey (shown read-only - press Refresh to pull in new answers). You enter the business-importance scores." : "Manual entry: you enter the stakeholder scores for each group and record where they came from."} Scale 1–5, decimals allowed.
        </Hint>
        <div className="flex flex-wrap items-center gap-3">
          <RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt}/>
          {mode === "manual" && canEdit && <input className="input w-64" placeholder="Entered by / source (e.g. Employee workshop)" value={enteredBy} onChange={(e) => setEnteredBy(e.target.value)} title="Recorded with the scores you save; defaults to your email"/>}
          {invalid && <span className="text-sm text-red-600">Fix the red cells (1 to 5)</span>}
          <button className="btn-primary" disabled={!canEdit || !dirty || invalid || save.isPending} onClick={() => saveThen()}><Save size={15}/> Save {dirty ? `(${dirty})` : ""}</button>
        </div>
      </div>
      <ErrorNote error={save.error}/>
      {!bizSurvey && a.bgroups.length > 0 && (<div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm">
          <span className="font-medium">Business scores for:</span>
          {a.bgroups.map((g) => <button key={g.id} onClick={() => setBgSel(g.id)} className={`rounded-full border px-3 py-1 text-sm ${bg === g.id ? "border-brand bg-brand text-white" : "border-line bg-white hover:bg-gray-50"}`}>{g.name} <span className="text-[11px] opacity-80">{g.weight}%</span></button>)}
          <span className="text-xs text-ink-soft">Pick a group, then enter its scores in the four business columns. Each group's scores are weighted by its %.</span>
        </div>)}
      {!bizSurvey && !a.bgroups.length && <Hint>Tip: add business groups (Finance, Operations ...) under Stakeholders to score the business side per function. Without groups your scores count as one single view.</Hint>}
      {bizSurvey && <Hint>Business scores come from the business survey (shown as "reviewers" under each cell and weighted by business group). Scores you enter here count as one more view.</Hint>}
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr><th className="th" rowSpan={2}>Topic</th><th className="th border-l border-line text-center" colSpan={a.groups.length}>Importance to stakeholders (Y)</th><th className="th border-l border-line text-center" colSpan={4}>Importance to the business (X)</th></tr>
            <tr>{a.groups.map((g, i) => <th key={g.id} className={`th text-center font-medium ${i === 0 ? "border-l border-line" : ""}`}>{g.name}<div className="text-[11px] font-normal text-ink-soft">{g.weight}%</div></th>)}{CRIT.map((c, i) => <th key={c} className={`th text-center font-medium capitalize ${i === 0 ? "border-l border-line" : ""}`}>{c}<div className="text-[11px] font-normal text-ink-soft">{a.settings.criteria_weights?.[c] ?? 0}%</div></th>)}</tr>
          </thead>
          <tbody>
            {a.topics.map((t) => (<tr key={t.id}>
                <td className="td"><span className="flex flex-wrap items-center gap-2 font-medium"><ThemeDot theme={t.theme}/>{t.name}<GriTag family={t.family} esrsCode={t.esrs_code} families={t.families}/></span></td>
                {a.groups.map((g, i) => {
                const k = key(t.id, "stakeholder", g.id);
                const sv = survey(t.id, g.id);
                return (<td key={g.id} className={`td text-center ${i === 0 ? "border-l border-line" : ""}`}>
                      {mode === "external" ? <span className="tabular-nums text-blue-700" title={sv ? `${sv.n} survey response(s)` : "No responses yet"}>{sv ? sv.avg.toFixed(1) : "–"}</span>
                        : <NumberCell disabled={!stakeholderEditable} value={val(k)} onChange={(v) => setDraft({ ...draft, [k]: v })}/>}
                    </td>);
            })}
                {CRIT.map((c, i) => {
                const k = key(t.id, "business", `${c}@${bg}`);
                const rv = bizSurvey ? a.scores.filter((x) => x.topic_id === t.id && x.kind === "business" && x.criterion === c && x.source === "survey") : [];
                return <td key={c} className={`td text-center ${i === 0 ? "border-l border-line" : ""}`}><NumberCell disabled={!canEdit} value={val(k)} onChange={(v) => setDraft({ ...draft, [k]: v })}/>
                    {bizSurvey && <div className="mt-0.5 text-[11px] text-blue-700" title={rv.length ? `${rv.length} business reviewer score(s) - combined with the team's score` : "No reviewer scores yet"}>{rv.length ? `reviewers ${(rv.reduce((x, y) => x + y.value, 0) / rv.length).toFixed(1)}` : "–"}</div>}</td>;
            })}
              </tr>))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={invalid || save.isPending} onClick={() => saveThen(() => go("results"))}>{dirty ? "Save & see results" : "See results"}</button></div>
      {node}
    </div>);
}
function FinancialGrid({ a, reload, canEdit, go, refresh, refreshing, updatedAt }) {
    const [draft, setDraft] = useState({});
    const { toast, node } = useToast();
    const rows = Object.fromEntries(a.results.rows.map((r) => [r.topic_id, r]));
    const cur = (t) => {
        const d = draft[t.id] ?? {};
        return { m: "m" in d ? d.m : t.fin_magnitude ?? "", l: "l" in d ? d.l : t.fin_likelihood ?? "", d: "d" in d ? d.d : t.fin_direction ?? "" };
    };
    const dirty = Object.keys(draft).length;
    const invalid = Object.values(draft).some((x) => !validScore(x.m) || !validScore(x.l));
    const set = (id, p) => setDraft({ ...draft, [id]: { ...draft[id], ...p } });
    const save = useMutation({
        mutationFn: async () => {
            for (const [id, x] of Object.entries(draft)) {
                const body = {};
                if ("m" in x)
                    body.fin_magnitude = x.m === "" ? null : x.m;
                if ("l" in x)
                    body.fin_likelihood = x.l === "" ? null : x.l;
                if ("d" in x)
                    body.fin_direction = x.d === "" ? null : x.d;
                await api.put(`/topics/${id}`, body);
            }
        },
        onSuccess: () => { setDraft({}); reload(); },
    });
    const saveThen = async (then) => { try {
        await save.mutateAsync();
        if (then)
            then();
        else
            toast("Scores saved");
    }
    catch { /* error shown below */ } };
    return (<div className="flex flex-col gap-4">
      <div className="rounded-xl border border-line bg-white px-4 py-3 text-[13.5px] leading-relaxed">
        <b>How scoring works.</b> For each topic enter the <b>magnitude</b> of the financial effect on the organisation (cash flows, performance, cost of capital) and its <b>likelihood</b>, each from 1 to 5 (decimals allowed). Score = magnitude × likelihood ÷ 5; a topic is material when it reaches {a.settings.financial_threshold?.toFixed(1)}.
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Hint>Scored by your team. Risk or opportunity is only a label for the report.</Hint>
        <div className="flex flex-wrap items-center gap-3">
          <RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt}/>
          {invalid && <span className="text-sm text-red-600">Fix the red cells (1 to 5)</span>}
          <button className="btn-primary" disabled={!canEdit || !dirty || invalid || save.isPending} onClick={() => saveThen()}><Save size={15}/> Save {dirty ? `(${dirty})` : ""}</button>
        </div>
      </div>
      <ErrorNote error={save.error}/>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr>{["Topic", "Mainly a", "Magnitude", "Likelihood", "Score"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>
            {a.topics.map((t) => {
            const c = cur(t);
            const sc = typeof c.m === "number" && typeof c.l === "number" ? (c.m * c.l) / 5 : rows[t.id]?.financial ?? null;
            return (<tr key={t.id}>
                  <td className="td"><span className="flex flex-wrap items-center gap-2 font-medium"><ThemeDot theme={t.theme}/>{t.name}<GriTag family={t.family} esrsCode={t.esrs_code} families={t.families}/></span></td>
                  <td className="td"><select className="input w-36 py-1.5" disabled={!canEdit} value={c.d} onChange={(e) => set(t.id, { d: e.target.value })}><option value="">–</option><option value="risk">Risk</option><option value="opportunity">Opportunity</option></select></td>
                  <td className="td"><NumberCell disabled={!canEdit} value={c.m} onChange={(v) => set(t.id, { m: v })}/></td>
                  <td className="td"><NumberCell disabled={!canEdit} value={c.l} onChange={(v) => set(t.id, { l: v })}/></td>
                  <td className="td font-semibold tabular-nums">{sc != null ? sc.toFixed(2) : "–"}</td>
                </tr>);
        })}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={invalid || save.isPending} onClick={() => saveThen(() => go("results"))}>{dirty ? "Save & see results" : "See results"}</button></div>
      {node}
    </div>);
}
/* ------------------------------------------------------------------ double: IRO register per topic */
const num = (v) => (v === "" || v === undefined || v === null ? undefined : Number(v));
/** Client-side preview of the server rule, so the user sees the effect while typing (server stays authoritative). */
export function previewScore(f, method = "mean") {
    const ok = (v) => typeof v === "number" && v >= 1 && v <= 5;
    if (f.kind === "risk" || f.kind === "opportunity")
        return ok(f.magnitude) && ok(f.likelihood) ? { score: (f.magnitude * f.likelihood) / 5, rule: "magnitude × likelihood / 5" } : null;
    const parts = [f.scale, f.scope, ...(f.kind === "impact_neg" ? [f.irremediability] : [])];
    if (!parts.every(ok))
        return null;
    const sev = method === "max" ? Math.max(...parts) : parts.reduce((x, y) => x + y, 0) / parts.length;
    if (f.nature === "actual")
        return { score: sev, rule: "actual impact: severity only" };
    if (!ok(f.likelihood))
        return null;
    if (f.kind === "impact_neg" && f.human_rights)
        return { score: sev, rule: "potential human-rights impact: severity takes precedence" };
    return { score: (sev * f.likelihood) / 5, rule: "potential: severity × likelihood / 5" };
}
function IroRegister({ a, reload, canEdit, go, refresh, refreshing, updatedAt }) {
    const [edit, setEdit] = useState(null);
    const del = useMutation({ mutationFn: (id) => api.del(`/iros/${id}`), onSuccess: reload });
    const td = a.settings.approach === "top-down";
    const rows = Object.fromEntries(a.results.rows.map((r) => [r.topic_id, r]));
    const panel = usePanel(a, canEdit);
    return (<div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3"><div className="flex-1"><HowScoringWorks dbl/></div><RefreshButton onClick={refresh} busy={refreshing} updatedAt={updatedAt}/></div>
      {!td && <PanelCard a={a} canEdit={canEdit} reload={reload}/>}
      <Hint>{td ? "Top-down: score each topic's impact and financial materiality (1–5). Add IROs where you want to document the reasoning." : "Bottom-up: add the impacts, risks and opportunities (IROs) of each topic. A topic's score is the " + (a.settings.aggregation === "max" ? "highest" : "mean") + " of its IROs."}</Hint>
      <ErrorNote error={del.error}/>
      {a.topics.map((t) => {
            const iros = a.iros.filter((i) => i.topic_id === t.id);
            const r = rows[t.id];
            const det = Object.fromEntries((r?.detail.iros ?? []).map((d) => [d.id, d]));
            return (<div key={t.id} className="card">
            <div className="flex flex-wrap items-center gap-3 rounded-t-xl border-b border-line bg-gray-50/60 px-5 py-3">
              <ThemeDot theme={t.theme}/><h3 className="text-[16px] font-semibold">{t.name}</h3>
              <GriTag family={t.family} esrsCode={t.esrs_code} families={t.families}/><SdgTags sdgs={r?.sdgs}/>
              <div className="ml-auto flex items-center gap-2">
                {r?.stakeholder_impact != null && <Badge tone="blue">Stakeholders · impact {r.stakeholder_impact.toFixed(1)}</Badge>}
                {r?.stakeholder_financial != null && <Badge tone="blue">financial {r.stakeholder_financial.toFixed(1)}</Badge>}
                <span title={r?.unassessed?.includes("impact") ? "No impact recorded yet - add one, or confirm at approval that none is significant" : r?.confirmed_none?.includes("impact") ? "Considered: no significant impact" : undefined}>
                  <Badge tone={r?.impact != null ? "red" : "gray"}>Impact {r?.impact?.toFixed(2) ?? (r?.confirmed_none?.includes("impact") ? "none found" : "not assessed")}</Badge></span>
                <span title={r?.unassessed?.includes("financial") ? "No risk or opportunity recorded yet - add one, or confirm at approval that none is significant" : r?.confirmed_none?.includes("financial") ? "Considered: no significant risk or opportunity" : undefined}>
                  <Badge tone={r?.financial != null ? "amber" : "gray"}>Financial {r?.financial?.toFixed(2) ?? (r?.confirmed_none?.includes("financial") ? "none found" : "not assessed")}</Badge></span>
                {canEdit && <StarterMenu aid={a.id} topic={t} stamp={a.updated_at} onUse={(x) => setEdit({ topic: t, prefill: { kind: x.kind, nature: x.nature, title: x.title, locations: x.locations, horizon: x.horizon, human_rights: x.human_rights } })}/>}
                {canEdit && <button className="btn-outline px-3 py-1" onClick={() => setEdit({ topic: t })}><Plus size={14}/> Add IRO</button>}
              </div>
            </div>
            {td && <TopDown topic={t} canEdit={canEdit} onSaved={reload}/>}
            {iros.length > 0 ? (<div className="overflow-x-auto"><table className="w-full">
                <thead><tr>{["Type", "IRO", "Where / when", "Inputs", "Score", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>
                  {iros.map((i) => {
                        const k = IRO_KIND[i.kind];
                        const d = det[i.id];
                        return (<tr key={i.id}>
                        <td className="td"><Badge tone={k.tone}>{k.label}</Badge> {i.nature === "potential" && i.kind.startsWith("impact") && <Badge tone="gray" tiny>potential</Badge>} {i.human_rights && <Badge tone="purple" tiny>human rights</Badge>}</td>
                        <td className="td max-w-[280px]"><div className="truncate" title={i.title}>{i.title || "–"}</div>{i.scored_by && <div className="truncate text-[11px] text-ink-soft" title={i.evidence ? `Evidence: ${i.evidence}` : undefined}>by {i.scored_by}{i.evidence ? " · evidence noted" : ""}</div>}</td>
                        <td className="td text-xs capitalize text-ink-soft">{(i.locations?.length ? i.locations : [i.location]).join(", ")}{i.horizon ? ` · ${i.horizon}-term` : ""}</td>
                        <td className="td text-xs tabular-nums text-ink-soft">
                          {i.kind === "risk" || i.kind === "opportunity" ? `mag ${i.magnitude} · lik ${i.likelihood}` : `scale ${i.scale} · scope ${i.scope}${i.irremediability ? ` · irrem ${i.irremediability}` : ""}${i.likelihood ? ` · lik ${i.likelihood}` : ""}`}
                        </td>
                        <td className="td font-semibold tabular-nums"><span title={d?.rule}>{d?.score?.toFixed(2) ?? "–"}</span><PanelNote iro={i} scores={panel.data?.scores[i.id]} canEdit={canEdit} onChanged={reload}/></td>
                        <td className="td text-right">{canEdit && <>
                          <button className="rounded p-1 text-ink-soft hover:bg-gray-100" onClick={() => setEdit({ topic: t, iro: i })}><Pencil size={14}/></button>
                          <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" onClick={() => confirm("Delete this IRO?") && del.mutate(i.id)}><Trash2 size={14}/></button></>}</td>
                      </tr>);
                    })}
                </tbody>
              </table></div>) : !td && <div className="px-5 py-4 text-sm text-ink-soft">No IROs yet - add at least one impact, risk or opportunity.</div>}
          </div>);
        })}
      <div className="flex justify-end"><button className="btn-primary" onClick={() => go("results")}>See results</button></div>
      {edit && <IroModal aid={a.id} settings={a.settings} scales={a.scales} {...edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }}/>}
    </div>);
}
function TopDown({ topic, canEdit, onSaved }) {
    const [v, setV] = useState({ i: topic.td_impact ?? "", f: topic.td_financial ?? "" });
    const m = useMutation({ mutationFn: (x) => api.put(`/topics/${topic.id}`, { td_impact: x.i === "" ? null : x.i, td_financial: x.f === "" ? null : x.f }), onSuccess: onSaved });
    const commit = (x) => { setV(x); if (validScore(x.i) && validScore(x.f))
        m.mutate(x); };
    return (<div className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3 text-sm">
      <span className="font-medium">Topic-level scores</span>
      <label className="flex items-center gap-2">Impact <NumberCell disabled={!canEdit} value={v.i} onChange={(x) => commit({ ...v, i: x })}/></label>
      <label className="flex items-center gap-2">Financial <NumberCell disabled={!canEdit} value={v.f} onChange={(x) => commit({ ...v, f: x })}/></label>
      <span className="text-xs text-ink-soft">{m.isPending ? "Saving…" : "Saved automatically"}</span>
      {m.error && <span className="text-xs text-red-600">{String(m.error.message)}</span>}
    </div>);
}
/** Lightbulb beside "Add IRO": typical ideas for this topic and sector. Nothing is scored for you: picking one opens the form pre-filled. */
function StarterMenu({ aid, topic, stamp, onUse }) {
    const [open, setOpen] = useState(false);
    const q = useQuery({ queryKey: ["iro-ideas", aid, topic.id, stamp], queryFn: () => api.get(`/assessments/${aid}/topics/${topic.id}/iro-suggestions`), enabled: open });
    const items = (q.data ?? []).filter((x) => !x.added);
    return (<div className="relative">
      <button className="btn-outline px-2.5 py-1" title="Starter ideas: typical impacts, risks and opportunities for this topic" onClick={() => setOpen(!open)}><Lightbulb size={14}/></button>
      {open && (<>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)}/>
          <div className="absolute right-0 z-30 mt-1 w-[360px] rounded-xl border border-line bg-white p-2 shadow-xl">
            <div className="px-2 pb-1.5 pt-1 text-xs text-ink-soft">Typical for this topic and sector. Pick one, then score it.</div>
            <div className="max-h-72 overflow-y-auto">
              {q.isLoading && <div className="px-2 py-2 text-xs text-ink-soft">Loading…</div>}
              {items.map((x) => (<button key={x.title} onClick={() => { setOpen(false); onUse(x); }} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-gray-50">
                  <span className="mt-0.5 shrink-0"><IroIcon kind={x.kind} size={14}/></span><span>{x.title}</span>
                </button>))}
              {!q.isLoading && !items.length && <div className="px-2 py-2 text-xs text-ink-soft">All starter ideas for this topic are already in the register.</div>}
            </div>
          </div>
        </>)}
    </div>);
}
function IroModal({ aid, settings, scales, topic, iro, prefill, onClose, onDone }) {
    const [f, setF] = useState(iro ? { ...iro, locations: iro.locations?.length ? iro.locations : [iro.location ?? "own operations"] } : { kind: "impact_neg", nature: "actual", locations: ["own operations"], horizon: "short", human_rights: false, ...prefill });
    const set = (p) => setF({ ...f, ...p });
    const [filesChanged, setFilesChanged] = useState(false);
    const save = useMutation({ mutationFn: () => (iro ? api.put(`/iros/${iro.id}`, f) : api.post(`/assessments/${aid}/topics/${topic.id}/iros`, f)), onSuccess: onDone });
    const fin = f.kind === "risk" || f.kind === "opportunity";
    const neg = f.kind === "impact_neg";
    const pot = fin || f.nature === "potential";
    const pv = previewScore(f, settings.severity_method);
    const Sc = ({ k, label, hint }) => {
        const cur = f[k];
        return (<Field label={label} required hint={hint}>
        <select className="input" value={cur ?? ""} onChange={(e) => set({ [k]: num(e.target.value) })}>
          <option value="">Select…</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          {cur != null && !Number.isInteger(cur) && <option value={cur}>{cur} (panel median)</option>}
        </select>
        <span className="mt-1 block min-h-[2.4em] text-[11.5px] leading-snug text-ink-soft">{cur ? scales?.[k]?.[Math.round(cur) - 1] : ""}</span>
      </Field>);
    };
    return (<Modal title={`${iro ? "Edit" : "Add"} IRO · ${topic.name}`} onClose={onClose}>
      <FormSection title="What is it?">
        <div className="flex flex-col gap-4">
          <Segmented pill value={f.kind} onChange={(kind) => set({ kind, nature: kind === "risk" || kind === "opportunity" ? "potential" : f.nature })} options={[{ value: "impact_neg", label: "Negative impact" }, { value: "impact_pos", label: "Positive impact" }, { value: "risk", label: "Risk" }, { value: "opportunity", label: "Opportunity" }]}/>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Short title" required><input className="input" value={f.title ?? ""} onChange={(e) => set({ title: e.target.value })}/></Field>
            {!fin && <Field label="Actual or potential"><Segmented pill value={f.nature} onChange={(nature) => set({ nature })} options={[{ value: "actual", label: "Actual" }, { value: "potential", label: "Potential" }]}/></Field>}
            <Field label="Where in the value chain" hint="Tick every stage where it arises">
              <div className="flex flex-wrap gap-2 pt-1">{["upstream", "own operations", "downstream"].map((x) => {
            const on = (f.locations ?? []).includes(x);
            return (<button type="button" key={x} onClick={() => set({ locations: on ? (f.locations ?? []).filter((y) => y !== x) : [...(f.locations ?? []), x] })} className={`rounded-full border px-3 py-1 text-sm capitalize ${on ? "border-brand bg-brand text-white" : "border-line bg-white hover:bg-gray-50"}`}>{x}</button>);
        })}</div>
            </Field>
            <Field label="Time horizon"><select className="input" value={f.horizon} onChange={(e) => set({ horizon: e.target.value })}><option value="short">Short term</option><option value="medium">Medium term</option><option value="long">Long term</option></select></Field>
          </div>
        </div>
      </FormSection>
      <FormSection title={fin ? "Financial effect" : "Severity"} subtitle={fin ? "Magnitude of the effect on cash flows, performance or cost of capital, and how likely it is." : "How serious is the impact on people or the environment? Scale 1–5."}>
        <div className="grid gap-4 md:grid-cols-4">
          {fin ? <><Sc k="magnitude" label="Magnitude"/><Sc k="likelihood" label="Likelihood"/></> : <>
            <Sc k="scale" label="Scale" hint="How grave"/><Sc k="scope" label="Scope" hint="How widespread"/>
            {neg && <Sc k="irremediability" label="Irremediability" hint="Hard to reverse"/>}
            {pot && <Sc k="likelihood" label="Likelihood" hint="Potential items only"/>}
          </>}
        </div>
        <details className="mt-3 rounded-lg border border-line text-[12.5px]">
          <summary className="cursor-pointer px-3 py-1.5 text-ink-soft">What do the levels 1 to 5 mean?</summary>
          <div className="flex flex-col gap-2 border-t border-line px-3 py-2">
            {(fin ? ["magnitude", "likelihood"] : ["scale", "scope", ...(neg ? ["irremediability"] : []), ...(pot ? ["likelihood"] : [])]).map((k) => (<div key={k}><div className="font-medium capitalize">{k}</div><ol className="ml-4 list-decimal text-ink-soft">{(scales?.[k] ?? []).map((x, i) => <li key={i}>{x}</li>)}</ol></div>))}
          </div>
        </details>
        {neg && pot && (<label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-green-800" checked={!!f.human_rights} onChange={(e) => set({ human_rights: e.target.checked })}/>
            Potential <b>human-rights</b> impact - severity takes precedence over likelihood</label>)}
        <div className={`mt-4 rounded-lg px-3 py-2 text-sm ${pv ? "bg-mint text-green-800" : "bg-gray-100 text-ink-soft"}`}>
          {pv ? <>Score <b>{pv.score.toFixed(2)}</b> / 5 · {pv.rule}</> : "Fill in all scores to see the result."}
        </div>
      </FormSection>
      <FormSection title="Evidence and ownership" subtitle="Optional, but it is what an auditor asks for.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Evidence or source" hint="A document, link, data point or meeting"><textarea className="input" rows={2} value={f.evidence ?? ""} onChange={(e) => set({ evidence: e.target.value })}/></Field>
          <Field label="Scored by" hint="Leave empty to record yourself"><input className="input" placeholder="e.g. EHS team, Finance" value={f.scored_by ?? ""} onChange={(e) => set({ scored_by: e.target.value })}/></Field>
          {fin && <Field label="Financial effect in words" hint="e.g. about 3% of export revenue"><textarea className="input" rows={2} value={f.financial_effect ?? ""} onChange={(e) => set({ financial_effect: e.target.value })}/></Field>}
          {f.kind === "risk" && <Field label="How it is managed or reduced" hint="Used in the BRSR table"><textarea className="input" rows={2} value={f.mitigation ?? ""} onChange={(e) => set({ mitigation: e.target.value })}/></Field>}
          {iro ? <IroFiles iro={iro} canEdit onChanged={() => setFilesChanged(true)}/> : <p className="text-xs text-ink-soft md:col-span-2">Save the IRO first, then open it again to attach evidence files.</p>}
        </div>
        {iro?.panel && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-ink-soft">A panel of {iro.panel.n} scored this IRO{iro.manual_lock ? "; your team's own value is in use" : " and the median is in use"}. Changing a score here replaces the panel median with your team's value.</p>}
      </FormSection>
      <ErrorNote error={save.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={filesChanged ? onDone : onClose}>{filesChanged ? "Close" : "Cancel"}</button><button className="btn-primary" disabled={!f.title || !pv || !(f.locations ?? []).length || save.isPending} onClick={() => save.mutate()}>{iro ? "Save changes" : "Add IRO"}</button></div>
    </Modal>);
}
