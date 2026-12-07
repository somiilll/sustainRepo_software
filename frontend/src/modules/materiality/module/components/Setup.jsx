import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { api } from "../api";
import { ErrorNote, Field, FormSection, Segmented } from "../../ui";
import { CutoffSection } from "./Cutoffs";
import { Hint, usePeriods } from "../shared";
const MODES = [
    { key: "external", label: "Survey", tag: "Default", body: "Stakeholders score topics themselves through one survey link. Invitations go out by email and answers arrive automatically." },
    { key: "manual", label: "Manual entry", body: "Your team enters the stakeholder scores in-app - for example after workshops or interviews - and records who or what each view came from." },
];
const CHAIN = ["own operations", "upstream", "downstream"];
const CRIT_LABEL = { financial: "Financial", regulatory: "Regulatory", reputational: "Reputational", strategic: "Strategic" };
function Explain({ title, children, open: o = false }) {
    const [open, setOpen] = useState(o);
    return (<div className="rounded-xl border border-line bg-gray-50/60">
      <button className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold" onClick={() => setOpen(!open)}>{title}<ChevronDown size={16} className={`transition ${open ? "rotate-180" : ""}`}/></button>
      {open && <div className="flex flex-col gap-2 border-t border-line px-4 py-3 text-[13.5px] leading-relaxed text-ink">{children}</div>}
    </div>);
}
const SCALE_DIMS = [["scale", "Scale - how grave is the impact?"], ["scope", "Scope - how widespread is it?"], ["irremediability", "Irremediability - how hard is it to undo?"],
    ["likelihood", "Likelihood - how likely is it?"], ["magnitude", "Magnitude - how big is the financial effect?"]];
export default function Setup({ a, reload, canEdit, go }) {
    const [name, setName] = useState(a.name);
    const [st, setSt] = useState(a.settings);
    const [sector, setSector] = useState(a.sector ?? "");
    const [sub, setSub] = useState(a.subsector ?? "");
    const lib = useQuery({ queryKey: ["library"], queryFn: () => api.get("/library") });
    useEffect(() => { setName(a.name); setSt(a.settings); setSector(a.sector ?? ""); setSub(a.subsector ?? ""); }, [a.id, a.updated_at]);
    const sectors = lib.data?.sectors ?? [];
    const subs = sectors.find((s) => s.key === sector)?.subsectors ?? [];
    const save = useMutation({ mutationFn: () => api.put(`/assessments/${a.id}`, { name, settings: (({ x_threshold, y_threshold, impact_threshold, financial_threshold, cutoff_rationale, ...rest }) => rest)((dbl ? { ...st, scale_defs: scl } : st)), sector, subsector: sub || undefined }), onSuccess: () => { reload(); go("topics"); } });
    const set = (p) => setSt({ ...st, ...p });
    const toggle = (list, v) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v]);
    const dbl = a.type === "double";
    const [scl, setScl] = useState(a.scales ?? {});
    const fin = a.type === "financial";
    const mode = st.modes[0];
    const cw = st.criteria_weights ?? {};
    const periodLabel = usePeriods().label;
    const cwTotal = Object.values(cw).reduce((x, y) => x + y, 0);
    return (<div className="flex flex-col gap-4">
      <FormSection title="Assessment" subtitle="The type and reporting year are fixed once created. Sector and sub-sector drive the topic suggestions.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" required><input className="input" disabled={!canEdit} value={name} onChange={(e) => setName(e.target.value)}/></Field>
          <Field label="Type"><input className="input-muted" disabled value={dbl ? "Double materiality" : fin ? "Financial materiality" : "Traditional matrix"}/></Field>
          <Field label={periodLabel}><input className="input-muted" disabled value={a.fy}/></Field>
          <Field label="Sector" required><select className="input" disabled={!canEdit} value={sector} onChange={(e) => { setSector(e.target.value); setSub(""); }}><option value="">Select…</option>{sectors.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
          <Field label="Sub-sector" required={subs.length > 0}><select className="input" disabled={!canEdit || !subs.length} value={sub} onChange={(e) => setSub(e.target.value)}><option value="">{subs.length ? "Select…" : "–"}</option>{subs.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
        </div>
      </FormSection>

      {!fin && <FormSection title="How is stakeholder data entered?" subtitle="Choose one. Importance to the business and the impact, risk and opportunity register are always entered by your team in-app.">
        <div role="radiogroup" className="grid gap-3 md:grid-cols-2">
          {MODES.map((m) => {
                const on = mode === m.key;
                return (<label key={m.key} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-4 ${on ? "border-brand bg-brand-50" : "border-line hover:bg-gray-50"} ${canEdit ? "" : "opacity-70"}`}>
                <input type="radio" name="mode" className="mt-1 accent-green-800" disabled={!canEdit} checked={on} onChange={() => set({ modes: [m.key] })}/>
                <span><span className="flex items-center gap-2 font-medium">{m.label}{m.tag && <span className="rounded bg-brand/10 px-1.5 text-[10px] font-semibold text-brand">{m.tag}</span>}</span><span className="mt-1 block text-sm text-ink-soft">{m.body}</span></span>
              </label>);
            })}
        </div>
        {a.type === "traditional" && (<div className="mt-5">
            <div className="mb-2 text-sm font-semibold">How are business-importance scores entered?</div>
            <div role="radiogroup" className="grid gap-3 md:grid-cols-2">
              {[["manual", "Manual entry", "Your team scores each topic on the four business lenses (financial, regulatory, reputational, strategic), per business group such as Finance or Operations."],
                    ["survey", "Business survey", "Leaders and department heads get their own survey link, grouped by function, and score each topic on the four lenses. You manage them under Stakeholders."]].map(([k, label, body]) => (<label key={k} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-4 ${(st.business_mode ?? "manual") === k ? "border-brand bg-brand-50" : "border-line hover:bg-gray-50"} ${canEdit ? "" : "opacity-70"}`}>
                  <input type="radio" name="bmode" className="mt-1 accent-green-800" disabled={!canEdit} checked={(st.business_mode ?? "manual") === k} onChange={() => set({ business_mode: k })}/>
                  <span><span className="font-medium">{label}</span><span className="mt-1 block text-sm text-ink-soft">{body}</span></span>
                </label>))}
            </div>
          </div>)}
        {dbl && (<label className={`mt-4 flex items-start gap-3 rounded-xl border border-line p-3 text-sm ${canEdit && mode === "external" ? "cursor-pointer" : "opacity-60"}`}>
            <input type="checkbox" className="mt-1 accent-green-800" disabled={!canEdit || mode !== "external"} checked={!!st.ask_financial} onChange={(e) => set({ ask_financial: e.target.checked })}/>
            <span><span className="font-medium">Also ask stakeholders for their view on financial effects</span>
              <span className="mt-0.5 block text-ink-soft">Off by default: your team scores financial materiality in the risks and opportunities register. If ticked, you choose which stakeholder groups get the extra financial part (under Stakeholders), and their answers are shown as evidence only.</span></span>
          </label>)}
      </FormSection>}

      {!fin && (mode === "external" || st.business_mode === "survey") && (<FormSection title="Survey introduction" subtitle="What people see before they start: external respondents often know little about the organisation, so say who you are and how to answer. Leave a field empty to use the default text.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="About the organisation" hint="A few sentences: what you do, where, and how big."><textarea className="input" rows={4} disabled={!canEdit} placeholder="Default: a one-line description from your sector" value={st.survey_about ?? ""} onChange={(e) => set({ survey_about: e.target.value })}/></Field>
            <Field label="Instructions" hint="Explain materiality and how to score."><textarea className="input" rows={4} disabled={!canEdit} placeholder="Default: a short explanation of materiality and the 1-5 scale" value={st.survey_instructions ?? ""} onChange={(e) => set({ survey_instructions: e.target.value })}/></Field>
            <Field label="Answer by (optional)"><input className="input" disabled={!canEdit} placeholder="e.g. 30 November 2026" value={st.survey_deadline ?? ""} onChange={(e) => set({ survey_deadline: e.target.value })}/></Field>
            <Field label="Contact for questions (optional)"><input className="input" disabled={!canEdit} placeholder="e.g. sustainability@yourcompany.com" value={st.survey_contact ?? ""} onChange={(e) => set({ survey_contact: e.target.value })}/></Field>
          </div>
        </FormSection>)}

      {fin ? (<FormSection title="Financial materiality method" subtitle="Which sustainability topics could affect the organisation's finances, judged by your team using the GRI topics.">
          <div className="flex flex-col gap-2 text-[13.5px] leading-relaxed">
            <p>For each topic your team scores two things, each from <b>1 to 5</b> (decimals allowed): the <b>magnitude</b> of the effect on cash flows, performance or cost of capital if it happens, and the <b>likelihood</b> that it happens. You can also note whether it is mainly a <i>risk</i> or an <i>opportunity</i>.</p>
            <p><b>Score = magnitude × likelihood ÷ 5.</b> A topic is material when its score reaches the cut-off (default 3.0, adjustable in Results). The matrix shows likelihood on the horizontal axis and magnitude on the vertical axis.</p>
            <p>Stakeholders are not surveyed in this type of assessment. If you also want their views on impacts, use a Traditional or Double materiality assessment.</p>
          </div>
        </FormSection>) : dbl ? (<FormSection title="Double-materiality method" subtitle="How impact and financial materiality are judged. Topics are GRI topics; the scoring follows the concepts of the European standards (ESRS). It is a GRI-based assessment, not an ESRS-compliant one.">
          <div className="mb-4 flex flex-col gap-2">
            <Explain title="What is double materiality?" open>
              <p>A topic is <b>material</b> if it matters in <i>either</i> of two directions:</p>
              <ul className="list-disc flex flex-col gap-1 pl-5">
                <li><b>Impact materiality</b> (inside-out): how the organisation's activities affect people and the environment - positive or negative, actual or potential.</li>
                <li><b>Financial materiality</b> (outside-in): how sustainability matters create <b>risks or opportunities</b> for the organisation's cash flows, performance, access to finance or cost of capital.</li>
              </ul>
              <p>For each topic you record its <b>impacts, risks and opportunities (IROs)</b>, score them, and the topic is material when its impact score <i>or</i> its financial score reaches the cut-off. Stakeholders' views inform the judgement; they do not set the score.</p>
            </Explain>
            <Explain title="How are IROs scored?">
              <p><b>Impacts</b> - <i>severity</i> from <b>scale</b> (how grave), <b>scope</b> (how widespread) and, for <i>negative</i> impacts only, <b>irremediability</b> (how hard to reverse). Actual impacts use severity alone. Potential impacts are multiplied by <b>likelihood ÷ 5</b> - except a potential negative <b>human-rights</b> impact, where severity takes precedence over likelihood.</p>
              <p><b>Risks and opportunities</b> - <b>magnitude × likelihood ÷ 5</b>. All inputs are 1 to 5; decimals are allowed.</p>
              <p>A topic's score is the highest (or mean) of its IROs on each side. Cut-offs default to 3.0 and can be adjusted in the Results step.</p>
            </Explain>
            <Explain title="What do the levels 1 to 5 mean?">
              <p>Two people should read "scale 4" the same way. Each level has a short description that appears in the scoring form and in the report. The defaults are SustainRepo's own wording: edit them to fit your organisation, especially the money bands for magnitude, which should reflect your size.</p>
              <div className="flex flex-col gap-3">
                {SCALE_DIMS.map(([k, label]) => (<details key={k} className="rounded-lg border border-line">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{label}</summary>
                    <div className="flex flex-col gap-1.5 border-t border-line px-3 py-2.5">
                      {[0, 1, 2, 3, 4].map((i) => (<div key={i} className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold">{i + 1}</span>
                          <input className="input py-1.5 text-[13px]" disabled={!canEdit} value={scl[k]?.[i] ?? ""} onChange={(e) => setScl({ ...scl, [k]: (scl[k] ?? []).map((x, n) => (n === i ? e.target.value : x)) })}/></div>))}
                    </div>
                  </details>))}
              </div>
            </Explain>
            <Explain title="Bottom-up or top-down?">
              <p><b>Bottom-up</b> builds each topic's score from its IROs - most traceable and audit-friendly. <b>Top-down</b> lets you score impact and financial materiality directly per topic (1–5), a lighter option for proportionate assessments. Qualitative judgement is also accepted: use a <i>judgement override</i> with a written justification.</p>
            </Explain>
            <Explain title="What do stakeholders answer?">
              <p>The survey asks about each topic's <b>impact</b> on people or the environment. If you tick the financial option, selected groups get a second part about <b>financial effects</b>. Averages appear next to your scores as evidence.</p>
            </Explain>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Topic list" hint={a.topics.length ? "Fixed: this assessment already has topics." : "GRI topics, or ESRS topics (E1 - G1) linked to GRI."}>
              <Segmented pill value={st.topic_list ?? "gri"} onChange={(v) => canEdit && !a.topics.length && set({ topic_list: v })} options={[{ value: "gri", label: "GRI topics" }, { value: "esrs", label: "ESRS topics" }]}/>
            </Field>
            <Field label="Approach">
              <Segmented pill value={st.approach ?? "bottom-up"} onChange={(v) => canEdit && set({ approach: v })} options={[{ value: "bottom-up", label: "Bottom-up (from IROs)" }, { value: "top-down", label: "Top-down (topic level)" }]}/>
            </Field>
            <Field label="Topic score from several IROs" hint="Max = the most significant IRO decides. Mean = average of all IROs.">
              <Segmented pill value={st.aggregation ?? "max"} onChange={(v) => canEdit && set({ aggregation: v })} options={[{ value: "max", label: "Maximum" }, { value: "mean", label: "Mean" }]}/>
            </Field>
            <Field label="Severity of an impact" hint="Severity combines scale, scope and (negative impacts only) irremediability.">
              <Segmented pill value={st.severity_method ?? "mean"} onChange={(v) => canEdit && set({ severity_method: v })} options={[{ value: "mean", label: "Mean of the three" }, { value: "max", label: "Highest of the three" }]}/>
            </Field>
            <Field label="Value-chain coverage">
              <div className="flex flex-wrap gap-4 pt-1">
                {CHAIN.map((c) => (<label key={c} className="flex items-center gap-2 text-sm capitalize">
                    <input type="checkbox" className="accent-green-800" disabled={!canEdit} checked={(st.value_chain ?? []).includes(c)} onChange={() => set({ value_chain: toggle(st.value_chain, c) })}/>{c}
                  </label>))}
              </div>
            </Field>
          </div>
        </FormSection>) : (<FormSection title="Traditional matrix method" subtitle="Y = importance to stakeholders, X = importance to the business, both scored 1 to 5 (decimals allowed).">
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="A topic is material when">
              <Segmented pill value={st.material_rule ?? "both"} onChange={(v) => canEdit && set({ material_rule: v })} options={[{ value: "both", label: "Both axes reach the cut-off" }, { value: "either", label: "Either axis reaches it" }]}/>
            </Field>
          </div>
          <details className="mt-5 rounded-xl border border-line">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Advanced: how importance to the business is calculated</summary>
            <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
              <p className="text-[13.5px] leading-relaxed text-ink">The business axis is not one question: each topic is rated on four lenses - <b>financial</b> effect, <b>regulatory</b> exposure, <b>reputation</b> and <b>strategic</b> fit - and the score is their weighted average. These weights say how much each lens counts. Equal (25% each) is a sensible default; a heavily regulated business might raise regulatory.</p>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {Object.keys(cw).map((k) => (<label key={k} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">{CRIT_LABEL[k] ?? k}
                    <span className="flex items-center gap-1"><input type="number" min={0} max={100} step={1} disabled={!canEdit} className="input w-16 px-2 py-1 text-center" value={cw[k]} onChange={(e) => set({ criteria_weights: { ...cw, [k]: Number(e.target.value) } })}/><span className="text-ink-soft">%</span></span>
                  </label>))}
              </div>
              <div className={`text-xs ${Math.abs(cwTotal - 100) < 0.05 ? "text-green-700" : "text-amber-700"}`}>Total {cwTotal.toFixed(1)}%{Math.abs(cwTotal - 100) < 0.05 ? "" : " - should add up to 100% (results are normalised either way)"}</div>
            </div>
          </details>
        </FormSection>)}
      <CutoffSection a={a} canEdit={canEdit} reload={reload}/>
      <ErrorNote error={save.error}/>
      {canEdit && <div className="flex justify-end"><button className="btn-primary" disabled={save.isPending || !sector || (subs.length > 0 && !sub)} onClick={() => save.mutate()}>Save & continue to topics</button></div>}
      {!canEdit && <Hint>This assessment is locked or you have read-only access.</Hint>}
    </div>);
}
