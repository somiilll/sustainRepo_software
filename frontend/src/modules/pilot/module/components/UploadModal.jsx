/** One upload dialog for both places documents come from: the Documents page and Peer Benchmarking. */
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Building2, FileText, Handshake, Loader2, Upload } from "lucide-react";
import { api, peersApi } from "../api";
import { getMode } from "../lib/mode";
import { ErrorNote, Field, FormSection, Modal, Segmented } from "../../ui";
import { useModuleAccess } from "../../../../hooks/useModuleAccess";
/** India's financial year runs April to March: December 2026 is "FY 2026-2027". */
const fyLabel = (start) => `FY ${start}-${start + 1}`;
export const currentFy = () => { const d = new Date(); return fyLabel(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1); };
export const fyOptions = () => { const start = Number(currentFy().slice(3, 7)); return [0, 1, 2, 3].map((i) => fyLabel(start - i)); };
export function UploadModal({ mode, fy, onClose, onDone }) {
    const input = useRef(null);
    const [over, setOver] = useState(false);
    const [file, setFile] = useState(null);
    const { hasAccess, loading: accessLoading } = useModuleAccess();
    const allowed = { own: accessLoading || hasAccess("repo_pilot.data_retrieval"), peer: accessLoading || hasAccess("peer_benchmarking") };
    const [kind, setKind] = useState(mode === "peers" || !allowed.own ? "peer" : "own");
    const [source, setSource] = useState("upload");
    const [name, setName] = useState("");
    const [year, setYear] = useState(fy);
    const [docId, setDocId] = useState("");
    const docs = useQuery({ queryKey: ["docs"], queryFn: () => api.get("/documents"), enabled: mode === "peers" });
    const ready = (docs.data ?? []).filter((d) => d.status !== "failed");
    const uploading = kind === "own" || source === "upload";
    const isPeer = kind === "peer";
    const valid = allowed[kind] && (!uploading || !!file) && (uploading || !!docId) && (!isPeer || name.trim().length >= 2);
    const submit = useMutation({
        mutationFn: async () => {
            let id = docId;
            let duplicate = false;
            if (uploading) {
                const doc = await api.upload(isPeer || mode === "peers" ? "/documents?feature=peer_benchmarking" : "/documents", file);
                id = doc.id;
                duplicate = !!doc.duplicate;
            }
            if (isPeer)
                await peersApi.post("/companies", { name: name.trim(), fy: year, doc_id: id, mode: getMode() });
            return { duplicate };
        },
        onSuccess: ({ duplicate }) => onDone(isPeer ? `${name.trim()} added. Reading its report and extracting KPIs now.`
            : duplicate ? "This file was already uploaded; nothing was read again." : "Upload received. Reading the document now.", isPeer ? year : undefined),
    });
    const drop = (e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f)
        setFile(f); };
    return (<Modal title={mode === "peers" ? "Add a peer" : "Upload a document"} onClose={onClose} wide={false}>
      {mode === "documents" && (<FormSection title="What is this document?" subtitle="This decides what is done with it after upload.">
          <div className="grid gap-3 sm:grid-cols-2">
            {[["own", "Our own document", "Searchable in Repo-Pilot. Reports, policies, evidence.", <Building2 size={18}/>],
                ["peer", "A peer's report", "Also read for Peer Benchmarking: KPIs are extracted and compared with yours.", <Handshake size={18}/>]].map(([k, title, body, icon]) => (<button key={k} type="button" disabled={!allowed[k]} data-testid={`upload-kind-${k}`} title={allowed[k] ? undefined : "Not enabled for your organisation"} onClick={() => setKind(k)} aria-pressed={kind === k} className={`rounded-xl border p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${kind === k ? "border-brand bg-brand-50" : "border-line bg-white hover:bg-gray-50"}`}>
                <div className={`flex items-center gap-2 text-[14px] font-semibold ${kind === k ? "text-brand" : "text-ink"}`}>{icon}{title}</div>
                <div className="mt-1 text-[12.5px] text-ink-soft">{body}</div>
              </button>))}
          </div>
        </FormSection>)}

      <FormSection title={isPeer ? "Peer company" : "File"} subtitle="PDF only, up to 60 MB. Reading uses credits; a file already uploaded is not read again.">
        <div className="space-y-4">
          {mode === "peers" && (<Segmented pill value={source} onChange={setSource} options={[{ value: "upload", label: "Upload a new report" }, { value: "existing", label: "Use an uploaded document" }]}/>)}
          {isPeer && (<div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company name" required><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Indian Oil Corporation"/></Field>
              <Field label="Financial year of the report" required>
                <select className="input" value={year} onChange={(e) => setYear(e.target.value)}>{Array.from(new Set([year, ...fyOptions()])).map((f) => <option key={f}>{f}</option>)}</select>
              </Field>
            </div>)}
          {uploading ? (<div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && input.current?.click()} className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${over ? "border-brand bg-brand-50" : "border-line hover:bg-gray-50"}`}>
              {file ? <FileText size={22} className="text-brand"/> : <Upload size={22} className="text-ink-soft"/>}
              <div className="text-[14px] font-medium text-ink">{file ? file.name : "Drop a PDF here, or click to choose"}</div>
              {file && <div className="text-[12px] text-ink-soft">{(file.size / 1024 / 1024).toFixed(1)} MB. Click to choose a different file.</div>}
              <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)}/>
            </div>) : (<Field label="Document" required hint={ready.length ? undefined : "No documents yet. Switch to Upload a new report."}>
              <select className="input" value={docId} onChange={(e) => setDocId(e.target.value)}>
                <option value="">Choose a document</option>
                {ready.map((d) => <option key={d.id} value={d.id}>{d.title}{d.pages ? ` (${d.pages} pages)` : " (reading)"}</option>)}
              </select>
            </Field>)}
          <ErrorNote error={submit.error}/>
          <div className="flex justify-end gap-2">
            <button className="btn-outline" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={!valid || submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending && <Loader2 size={14} className="animate-spin"/>}{isPeer ? "Add peer" : "Upload"}
            </button>
          </div>
        </div>
      </FormSection>
    </Modal>);
}
