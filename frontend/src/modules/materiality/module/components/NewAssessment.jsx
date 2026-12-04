import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { ErrorNote, Field, Modal, Segmented } from "../../ui";
import { FY_OPTIONS } from "../shared";
/** Compact "new assessment" form: type, year, sector and sub-sector (needed for topic suggestions), optional copy from last time. */
export default function NewAssessment({ onClose }) {
    const nav = useNavigate();
    const qc = useQueryClient();
    const lib = useQuery({ queryKey: ["library"], queryFn: () => api.get("/library") });
    const list = useQuery({ queryKey: ["assessments"], queryFn: () => api.get("/assessments") });
    const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/me") });
    const [type, setType] = useState("double");
    const [name, setName] = useState("");
    const [fy, setFy] = useState("FY2026-27");
    const [sector, setSector] = useState("");
    const [sub, setSub] = useState("");
    const [copy, setCopy] = useState("");
    const [topicList, setTopicList] = useState("gri");
    const defName = type === "double" ? "Double materiality" : type === "financial" ? "Financial materiality" : "Materiality";
    const sectors = lib.data?.sectors ?? [];
    const subs = sectors.find((s) => s.key === sector)?.subsectors ?? [];
    useEffect(() => { if (!sector && me.data?.org.sector && sectors.some((s) => s.key === me.data.org.sector))
        setSector(me.data.org.sector); }, [me.data, sectors.length]);
    useEffect(() => { if (sub && !subs.some((x) => x.key === sub))
        setSub(""); }, [sector]);
    const prev = (list.data ?? []).filter((a) => a.type === type);
    const ready = !!sector && (!subs.length || !!sub);
    const create = useMutation({
        mutationFn: () => api.post("/assessments", { type, name: name || `${defName} ${fy}`, fy, sector, subsector: sub || undefined, copy_from: copy || undefined, ...(type === "double" ? { settings: { topic_list: topicList } } : {}) }),
        onSuccess: (a) => { qc.invalidateQueries({ queryKey: ["assessments"] }); qc.invalidateQueries({ queryKey: ["analysis"] }); nav(`/materiality/a/${a.id}`); },
    });
    return (<Modal title="New assessment" onClose={onClose} wide={false}>
      <div className="space-y-4 rounded-xl bg-white p-5 shadow-card">
        <Field label="Type">
          <Segmented pill value={type} onChange={(t) => { setType(t); setCopy(""); }} options={[{ value: "double", label: "Double materiality" }, { value: "traditional", label: "Traditional" }, { value: "financial", label: "Financial" }]}/>
          <span className="mt-2 block text-xs text-ink-soft">{type === "double" ? "Impact and financial materiality from impacts, risks and opportunities, on GRI topics." : type === "financial" ? "Financial materiality only: how big the effect on the business could be, against how likely it is." : "Classic matrix: importance to stakeholders against importance to the business."}</span>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" hint="Optional"><input className="input" placeholder={`${defName} ${fy}`} value={name} onChange={(e) => setName(e.target.value)}/></Field>
          <Field label="Financial year" required><select className="input" value={fy} onChange={(e) => setFy(e.target.value)}>{FY_OPTIONS.map((f) => <option key={f}>{f}</option>)}</select></Field>
          <Field label="Sector" required><select className="input" value={sector} onChange={(e) => setSector(e.target.value)}><option value="">Select…</option>{sectors.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
          <Field label="Sub-sector" required={subs.length > 0}><select className="input" value={sub} disabled={!subs.length} onChange={(e) => setSub(e.target.value)}><option value="">{subs.length ? "Select…" : "–"}</option>{subs.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
        </div>
        {type === "double" && (<Field label="Topic list" hint="Which set of topics you assess. It is fixed once topics are added.">
            <Segmented pill value={topicList} onChange={setTopicList} options={[{ value: "gri", label: "GRI topics" }, { value: "esrs", label: "ESRS topics (E1 - G1)" }]}/>
            <span className="mt-2 block text-xs text-ink-soft">{topicList === "gri" ? "GRI topics: the usual choice for voluntary and Indian sustainability reporting." : "ESRS topics: for EU-linked reporting. Each ESRS topic is linked to the GRI topics that cover the same ground, so KPIs still switch on."}</span>
          </Field>)}
        {prev.length > 0 && (<Field label="Start from a previous assessment" hint="Copies topics, IROs and stakeholder groups - not the scores.">
            <select className="input" value={copy} onChange={(e) => setCopy(e.target.value)}><option value="">Start fresh</option>{prev.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.fy})</option>)}</select>
          </Field>)}
        <p className="text-xs text-ink-soft">The sector and sub-sector decide which topics are suggested.</p>
      </div>
      <ErrorNote error={create.error}/>
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!ready || create.isPending} onClick={() => create.mutate()}>Create & continue</button></div>
    </Modal>);
}
