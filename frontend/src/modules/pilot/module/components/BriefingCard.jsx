/** Executive briefing. Nothing is written until you ask; then it is written and downloaded as a PDF. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Download, FileDown, Loader2, Sparkles } from "lucide-react";
import { downloadFile, peersApi } from "../api";
import { getMode } from "../lib/mode";
import { ErrorNote, IconTile, fmtDate } from "../../ui";
export function BriefingCard({ fy, peersReady }) {
    const qc = useQueryClient();
    const [done, setDone] = useState(false);
    const q = useQuery({ queryKey: ["briefing", fy], queryFn: () => peersApi.get(`/briefing?fy=${encodeURIComponent(fy)}`) });
    const file = () => downloadFile(`/briefing.pdf?fy=${encodeURIComponent(fy)}`, `executive-briefing-${fy.replace(" ", "-").toLowerCase()}.pdf`, "/api/peers");
    const generate = useMutation({
        mutationFn: async () => { const b = await peersApi.post("/briefing", { fy, mode: getMode() }); await file(); return b; },
        onSuccess: () => { setDone(true); qc.invalidateQueries({ queryKey: ["briefing", fy] }); qc.invalidateQueries({ queryKey: ["usage"] }); },
    });
    const saved = useMutation({ mutationFn: file });
    const b = generate.data ?? q.data?.briefing;
    const available = !!q.data?.available && peersReady;
    const usable = !!b?.snapshot; // written before PDFs existed: no table to put in it
    return (<div className="card p-5" style={{ borderTop: "4px solid #f59e0b" }}>
      <div className="flex flex-wrap items-center gap-4">
        <IconTile icon={<Sparkles size={18}/>} accent="amber" size={42}/>
        <div className="min-w-[260px] flex-1">
          <h3 className="text-[15px] font-semibold text-ink">Executive briefing</h3>
          <p className="mt-0.5 text-[13px] text-ink-soft">A short written gap analysis with the comparison and where each peer figure came from, as a PDF. It is only written when you click, and uses credits (a few in Standard, about 35 in Deep).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {usable && !q.data?.stale && (<button className="btn-outline" onClick={() => saved.mutate()} disabled={saved.isPending || generate.isPending} title="Download the last one again. No credits.">
              {saved.isPending ? <Loader2 size={14} className="animate-spin"/> : <Download size={14}/>} Last one · {fmtDate(b.generated_at).slice(0, 6)}
            </button>)}
          <button className="btn-primary" disabled={!available || generate.isPending} title={available ? "Writes a new briefing and downloads it" : "Needs your own data for the year and at least one peer with reviewed values"} onClick={() => { setDone(false); generate.mutate(); }}>
            {generate.isPending ? <Loader2 size={14} className="animate-spin"/> : <FileDown size={14}/>}
            {generate.isPending ? "Writing…" : usable ? "Write new and download" : "Generate and download"}
          </button>
        </div>
      </div>
      <div className="mt-2 space-y-1.5 text-[12.5px]">
        <ErrorNote error={generate.error ?? saved.error ?? q.error}/>
        {done && generate.data && <div className="flex items-center gap-1.5 text-green-700"><Check size={13}/> Downloaded. It used {generate.data.credits.toLocaleString("en-IN")} credits.</div>}
        {done && generate.data && generate.data.unmatched.length > 0 && (<div className="flex items-start gap-1.5 text-amber-700"><AlertTriangle size={13} className="mt-0.5 shrink-0"/> These figures in the text are not in the comparison and are marked in the PDF: {generate.data.unmatched.join(", ")}.</div>)}
        {q.data?.stale && usable && <div className="flex items-center gap-1.5 text-amber-700"><AlertTriangle size={13}/> The comparison has changed since the last briefing was written.</div>}
        {!available && !b && <div className="text-ink-soft">Add at least one peer, review its values, and make sure SustainRepo has your data for the year.</div>}
      </div>
    </div>);
}
