import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, Filter, Lock, Plus, Settings2, Trash2 } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, Empty, ErrorNote, Field, FormSection, KpiCard, Loading, Modal, PageHeader, Segmented } from "../../ui";
import { Hint, usePeriods } from "../shared";
export default function ScopePage() {
    const qc = useQueryClient();
    const periods = usePeriods();
    const [picked, setFy] = useState("");
    const fy = picked || periods.current;
    const [f, setF] = useState("all");
    const [q, setQ] = useState("");
    const [add, setAdd] = useState(false);
    const [cfg, setCfg] = useState(false);
    const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/me") });
    const sc = useQuery({ queryKey: ["scope", fy], queryFn: () => api.get(`/scope?fy=${encodeURIComponent(fy)}`) });
    const hist = useQuery({ queryKey: ["scope-history", fy], queryFn: () => api.get(`/scope/history?fy=${encodeURIComponent(fy)}`) });
    const refresh = () => qc.invalidateQueries({ queryKey: ["scope"] });
    const rm = useMutation({ mutationFn: (id) => api.del(`/scope/overrides/${id}`), onSuccess: refresh });
    const isAdmin = me.data?.user.role === "admin";
    const items = (sc.data?.items ?? []).filter((i) => (f === "all" || i.reason === f) && (!q || `${i.id} ${i.title} ${i.topic ?? ""}`.toLowerCase().includes(q.toLowerCase())));
    const s = sc.data;
    return (<div>
      <PageHeader icon={<Filter size={22}/>} title="Reporting Scope" subtitle="The KPIs and disclosures SustainRepo asks for, driven by the approved materiality assessment" actions={<>
          <select className="input w-40 rounded-full" value={fy} onChange={(e) => setFy(e.target.value)}>{periods.options.map((x) => <option key={x}>{x}</option>)}</select>
          <button className="btn-outline" onClick={() => setCfg(true)}><Settings2 size={15}/> Always-on KPIs</button>
        </>}/>
      <div className="space-y-5 p-6">
        {sc.isLoading ? <Loading /> : !s?.approved ? (<div className="card"><Empty icon={<Filter size={22}/>} title={`No approved assessment for ${fy}`} body="Until an assessment is approved, SustainRepo shows every KPI (nothing is hidden). Approve a traditional or double-materiality assessment to switch non-material KPIs off." action={<Link to="/materiality" className="btn-primary">Go to assessments</Link>}/></div>) : (<>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <KpiCard label="Approved assessment" value={<span className="text-[18px]">{s.assessment_name}</span>} icon={<CheckCircle2 size={18}/>} accent="green" delta={`${fmt.date(s.approved_at)} · ${s.approved_by}`}/>
              <KpiCard label="From material topics" value={s.counts?.material ?? 0} icon={<CheckCircle2 size={18}/>} accent="teal"/>
              <KpiCard label="Always required" value={s.counts?.mandatory ?? 0} icon={<Lock size={18}/>} accent="slate"/>
              <KpiCard label="Admin overrides" value={s.counts?.override ?? 0} icon={<Settings2 size={18}/>} accent="amber" delta="Each has a recorded reason"/>
            </div>
            <Hint>Not listed here = hidden from KPI entry and reporting for {fy}. KPI ids use the form <code>201-1: 2016</code>. Rows marked <b>legacy standard kept</b> belong to a superseded GRI standard whose replacement's disclosure list is not loaded yet, so no KPI silently disappears.</Hint>
            <div className="flex flex-wrap items-center gap-3">
              <Segmented pill value={f} onChange={setF} options={[{ value: "all", label: `All (${s.items.length})` }, { value: "material", label: "Material" }, { value: "mandatory", label: "Mandatory" }, { value: "override", label: "Overrides" }]}/>
              <input className="input w-64 rounded-full" placeholder="Search KPI id or title…" value={q} onChange={(e) => setQ(e.target.value)}/>
              {isAdmin && <button className="btn-primary ml-auto" onClick={() => setAdd(true)}><Plus size={15}/> Add disclosure</button>}
            </div>
            <div className="card overflow-x-auto">
              <table className="w-full">
                <thead><tr>{["KPI id", "Disclosure", "Standard", "Topic", "Reason", "Why", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>
                  {items.map((i, n) => {
                const ov = s.overrides?.find((o) => o.disclosure === i.id && o.action === "include");
                return (<tr key={`${i.id}-${n}`}>
                        <td className="td font-mono text-xs">{i.id}</td>
                        <td className="td max-w-[360px] truncate" title={i.title}>{i.title}</td>
                        <td className="td text-ink-soft">{i.standard}</td>
                        <td className="td">{i.topic ?? "–"}</td>
                        <td className="td"><Badge tone={i.reason === "material" ? "green" : i.reason === "mandatory" ? "gray" : "amber"}>{i.reason}</Badge> {i.legacy && <Badge tone="blue" tiny>legacy standard kept</Badge>}</td>
                        <td className="td max-w-[280px] truncate text-xs text-ink-soft" title={i.why}>{i.why}</td>
                        <td className="td">{ov && isAdmin && <button className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Remove override" onClick={() => rm.mutate(ov.id)}><Trash2 size={14}/></button>}</td>
                      </tr>);
            })}
                </tbody>
              </table>
            </div>
            <ErrorNote error={rm.error}/>
          </>)}
      </div>
      {(hist.data?.length ?? 0) > 0 && (<div className="px-6 pb-6">
          <div className="card p-5">
            <h3 className="text-[15px] font-semibold">Scope history for {fy}</h3>
            <p className="mb-3 text-[13px] text-ink-soft">Every time a scope was published for this year. Only the active one decides which KPIs are asked.</p>
            <div className="divide-y divide-line/70">
              {hist.data.map((h) => (<div key={h.id} className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
                  <Badge tone={h.status === "active" ? "green" : h.status === "withdrawn" ? "red" : "gray"}>{h.status}</Badge>
                  <div className="min-w-0 flex-1"><div className="font-medium">{h.assessment_name}</div><div className="text-xs text-ink-soft">{h.material_topics.join(", ")}</div></div>
                  <div className="text-xs text-ink-soft">{h.approved_by} · {fmt.dateTime(h.approved_at)}</div>
                </div>))}
            </div>
          </div>
        </div>)}
      {add && <AddOverride fy={fy} onClose={() => setAdd(false)} onDone={() => { setAdd(false); refresh(); }}/>}
      {cfg && <AlwaysOn isAdmin={isAdmin} onClose={() => setCfg(false)} onDone={() => { setCfg(false); refresh(); }}/>}
    </div>);
}
function AddOverride({ fy, onClose, onDone }) {
    const [d, setD] = useState("");
    const [reason, setReason] = useState("");
    const m = useMutation({ mutationFn: () => api.post("/scope/overrides", { fy, disclosure: d.trim(), action: "include", reason }), onSuccess: onDone });
    return (<Modal title={`Add a disclosure to ${fy}`} onClose={onClose} wide={false}>
      <FormSection title="Override" subtitle="Ask for a KPI even though its topic is not material. Mandatory items can never be removed.">
        <div className="space-y-4">
          <Field label="KPI id" required hint='e.g. "202-1: 2016"'><input className="input" value={d} onChange={(e) => setD(e.target.value)}/></Field>
          <Field label="Reason" required><textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)}/></Field>
        </div>
      </FormSection>
      <ErrorNote error={m.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!d || !reason.trim() || m.isPending} onClick={() => m.mutate()}>Add</button></div>
    </Modal>);
}
function AlwaysOn({ isAdmin, onClose, onDone }) {
    const cur = useQuery({ queryKey: ["org-settings"], queryFn: () => api.get("/settings") });
    const [txt, setTxt] = useState(null);
    const [brsr, setBrsr] = useState(null);
    const m = useMutation({ mutationFn: () => api.put("/settings", { always_on: (txt ?? cur.data?.always_on.join("\n") ?? "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean), brsr_core: brsr ?? cur.data?.brsr_core ?? false }), onSuccess: onDone });
    return (<Modal title="Always-on KPIs" onClose={onClose} wide={false}>
      <FormSection title="Asked regardless of materiality" subtitle="GRI 2 (general disclosures) and GRI 3-1 / 3-2 are always on. Add the KPIs your organisation must report every year.">
        <div className="space-y-4">
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 accent-green-800" disabled={!isAdmin} checked={brsr ?? cur.data?.brsr_core ?? false} onChange={(e) => setBrsr(e.target.checked)}/>
            <span><b>BRSR Core preset</b> - switches on {cur.data?.brsr_core_ids.length} GRI disclosures that map to the BRSR Core attributes. <i>Indicative mapping - confirm against your BRSR filing.</i></span></label>
          <Field label="Extra KPI ids (one per line)"><textarea className="input font-mono text-xs" rows={5} disabled={!isAdmin} value={txt ?? cur.data?.always_on.join("\n") ?? ""} onChange={(e) => setTxt(e.target.value)}/></Field>
        </div>
      </FormSection>
      <ErrorNote error={m.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Close</button>{isAdmin && <button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}>Save</button>}</div>
    </Modal>);
}
