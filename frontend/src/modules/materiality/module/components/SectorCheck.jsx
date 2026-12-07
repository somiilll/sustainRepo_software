import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Info } from "lucide-react";
import { api } from "../api";
import { Badge, ErrorNote, FormSection, Loading } from "../../ui";
import { ThemeDot } from "../shared";
/** Before approval: topics that are typical for the sector but are left out or came out not material. Comply or explain -
 *  each one can carry the organisation's reason, which is printed in the report. It informs the approver; it does not block. */
export default function SectorCheck({ a, canEdit }) {
    const q = useQuery({ queryKey: ["sector-check", a.id, a.updated_at, a.results.summary.material], queryFn: () => api.get(`/assessments/${a.id}/sector-check`) });
    const [draft, setDraft] = useState({});
    const [collapsed, setCollapsed] = useState(false);
    const [open, setOpen] = useState(null);
    const save = useMutation({ mutationFn: (b) => api.put(`/assessments/${a.id}/sector-check`, b), onSuccess: () => q.refetch() });
    const d = q.data;
    if (q.isLoading)
        return <FormSection title="Sector cross-check"><Loading /></FormSection>;
    if (!d)
        return null;
    return (<FormSection title="Sector cross-check" subtitle={`Topics that are typical for ${d.sector} but are not material here. Give a short reason for each, or go back and reassess. The reasons are printed in the report.`} right={<div className="flex items-center gap-2">{d.items.length ? <Badge tone={d.open ? "amber" : "green"}>{d.open ? `${d.open} without a reason` : "All explained"}</Badge> : null}<button className="btn-outline rounded-full px-3 py-1" onClick={() => setCollapsed((c) => !c)} data-testid="sector-check-toggle">{collapsed ? "Expand" : "Collapse"}<ChevronDown size={14} className={collapsed ? "" : "rotate-180"}/></button></div>}>
      {collapsed ? null : (<>
      {!d.items.length ? (<p className="flex items-center gap-2 text-sm text-green-700"><CheckCircle2 size={16}/> Every topic that is typical for {d.sector} is material in this assessment.</p>) : (<div className="divide-y divide-line/70 rounded-lg border border-line">
          {d.items.map((i) => {
                const val = draft[i.family] ?? i.note;
                return (<div key={i.family} className="px-3 py-2.5">
                <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(open === i.family ? null : i.family)}>
                  <ThemeDot theme={i.theme}/><span className="font-medium">{i.title}</span><span className="text-xs text-ink-soft">GRI {i.gri_no ?? i.family}</span>
                  <Badge tone={i.status === "not_material" ? "blue" : "gray"} tiny>{i.status === "missing" ? "Not in this assessment" : i.status === "unscored" ? "Not scored yet" : "Assessed, not material"}</Badge>
                  {i.note ? <Badge tone="green" tiny>Explained</Badge> : <Badge tone="amber" tiny>No reason yet</Badge>}
                  <ChevronDown size={15} className={`ml-auto shrink-0 text-ink-soft transition ${open === i.family ? "rotate-180" : ""}`}/>
                </button>
                {open === i.family && (<div className="mt-2 flex flex-col gap-2 pl-5">
                    <p className="text-[13px] leading-snug text-ink"><b>Why it is typical:</b> {i.why}</p>
                    <p className="flex items-start gap-1.5 text-xs text-ink-soft"><Info size={12} className="mt-0.5 shrink-0"/> Basis: {i.sources.join("; ")}</p>
                    <textarea className="input text-[13px]" rows={2} disabled={!canEdit} placeholder={i.status === "missing" ? "Why this topic was left out, e.g. we buy the ore and do not mine it" : "Why it is not material for us, e.g. closed-loop water system, no discharge"} value={val} onChange={(e) => setDraft({ ...draft, [i.family]: e.target.value })}/>
                    {canEdit && val !== i.note && <button className="btn-primary px-3 py-1" disabled={save.isPending} onClick={() => save.mutate({ family: i.family, reason: val })}>Save reason</button>}
                  </div>)}
              </div>);
            })}
        </div>)}
      <p className="mt-2 text-xs text-ink-soft">{d.items.length > 0 && d.items.every((i) => i.published) ? "These typical topics come from a published standard (see each topic's basis)." : d.items.some((i) => i.published) ? "Some of these typical topics are backed by a published standard and some are SustainRepo's own sector profile: open a topic to see its basis." : "The list of typical topics is SustainRepo's own sector profile, not published guidance: use it as a prompt, not a rule."} This check does not block approval.</p>
      <ErrorNote error={save.error}/>
      </>)}
    </FormSection>);
}
