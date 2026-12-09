import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Lightbulb, Lock, Save } from "lucide-react";
import { api, fmt } from "../api";
import { ErrorNote, Field, FormSection, Modal } from "../../ui";
export const CUT_LABEL = { y_threshold: "Stakeholder importance cut-off (Y)", x_threshold: "Business importance cut-off (X)", impact_threshold: "Impact cut-off", financial_threshold: "Financial cut-off" };
const keysFor = (type) => (type === "double" ? ["impact_threshold", "financial_threshold"] : type === "financial" ? ["financial_threshold"] : ["y_threshold", "x_threshold"]);
/** Setup step: decide the cut-offs and write down why, before any scoring. Once scoring has started a change needs a reason, which is kept. */
export function CutoffSection({ a, canEdit, reload }) {
    const keys = keysFor(a.type);
    const init = () => Object.fromEntries(keys.map((k) => [k, a.settings[k] ?? 3]));
    const [v, setV] = useState(init());
    const [why, setWhy] = useState(a.settings.cutoff_rationale ?? "");
    const [reason, setReason] = useState("");
    useEffect(() => { setV(init()); setWhy(a.settings.cutoff_rationale ?? ""); setReason(""); }, [a.id, a.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
    const g = a.cutoff_guidance;
    const moved = keys.some((k) => v[k] !== a.settings[k]);
    const dirty = moved || why !== (a.settings.cutoff_rationale ?? "");
    const needReason = moved && a.scoring_started;
    const save = useMutation({ mutationFn: () => api.put(`/assessments/${a.id}`, { settings: { ...v, cutoff_rationale: why }, ...(needReason ? { cutoff_reason: reason } : {}) }), onSuccess: reload });
    const differs = g && keys.some((k) => g.suggested[k] != null && g.suggested[k] !== v[k]);
    return (<FormSection title="Cut-offs" subtitle="The score a topic must reach to count as material. Decide it now, before scoring, and write down why: an auditor will ask, and deciding first means the results cannot steer the choice.">
      <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {keys.map((k) => (<Field key={k} label={CUT_LABEL[k]} hint="1 to 5">
                <input type="number" min={1} max={5} step={0.1} className="input" disabled={!canEdit} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}/>
              </Field>))}
          </div>
          <Field label="Why these cut-offs?" hint="Printed in the report">
            <textarea className="input" rows={3} disabled={!canEdit} placeholder="e.g. 3 is the middle of the scale; the sustainability committee agreed it on 4 April." value={why} onChange={(e) => setWhy(e.target.value)}/>
          </Field>
          {a.scoring_started && <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900"><Lock size={14} className="mt-0.5 shrink-0"/> Scoring has started. A cut-off can still be changed, but only with a written reason, which is kept in the history and printed in the report.</p>}
          {needReason && <Field label="Reason for changing the cut-off now" required><textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)}/></Field>}
          <ErrorNote error={save.error}/>
          {canEdit && <button className="btn-primary" disabled={!dirty || save.isPending || v && keys.some((k) => !(v[k] >= 1 && v[k] <= 5)) || (needReason && !reason.trim())} onClick={() => save.mutate()}><Save size={14}/> Save cut-offs</button>}
        </div>
        <div className="flex flex-col gap-3">
          {g && (<div className="rounded-xl border border-brand/20 bg-brand-50/50 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-brand"><Lightbulb size={15}/> Suggested for your sector: {keys.map((k) => `${CUT_LABEL[k].replace(/ cut-off.*/, "").toLowerCase()} ${g.suggested[k]}`).join(", ")}</div>
              <ul className="mt-2 list-disc flex flex-col gap-1 pl-5 text-[13px] leading-snug text-ink">{g.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="mt-2 text-xs text-ink-soft">{g.note}</p>
              {canEdit && differs && <button className="btn-outline mt-3 px-3 py-1" onClick={() => setV({ ...v, ...g.suggested })}>Use the suggested values</button>}
            </div>)}
          {(a.cutoff_changes ?? []).length > 0 && (<div className="rounded-xl border border-line p-3 text-[13px]">
              <div className="mb-1 font-semibold">Changes made after scoring started</div>
              {(a.cutoff_changes ?? []).map((c, i) => (<div key={i} className="border-t border-line/70 py-1.5 first:border-0">
                  {Object.entries(c.changes).map(([k, [from, to]]) => `${CUT_LABEL[k] ?? k}: ${from} → ${to}`).join("; ")}
                  <div className="text-ink-soft">{c.reason}</div><div className="text-xs text-ink-soft">{c.by} · {fmt.dateTime(c.at)}</div>
                </div>))}
            </div>)}
        </div>
      </div>
    </FormSection>);
}
/** Results step: saving a what-if cut-off after scoring has started asks for the reason first. */
export function CutoffReasonModal({ busy, error, onClose, onSave }) {
    const [reason, setReason] = useState("");
    return (<Modal title="Why is the cut-off changing?" onClose={onClose} wide={false}>
      <p className="mb-3 text-sm text-ink-soft">Scoring has already started, so this change is recorded with your reason and printed in the report.</p>
      <textarea className="input" rows={3} autoFocus placeholder="e.g. The committee agreed a lower impact cut-off so that severe but unlikely impacts stay in view." value={reason} onChange={(e) => setReason(e.target.value)}/>
      <div className="mt-2"><ErrorNote error={error}/></div>
      <div className="mt-4 flex justify-end gap-3"><button className="btn-outline rounded-full" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!reason.trim() || busy} onClick={() => onSave(reason)}>Save cut-offs</button></div>
    </Modal>);
}
