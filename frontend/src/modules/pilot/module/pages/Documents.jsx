import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, Coins, FileText, Files, Handshake, Info, Loader2, Plus, Trash2 } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, Empty, ErrorNote, Loading, Modal, PageHeader, Segmented, statusTone, useToast } from "../../ui";
import { Link } from "react-router-dom";
import { UploadModal, currentFy as getCurrentFy } from "../components/UploadModal";
import { useModuleAccess } from "../../../../hooks/useModuleAccess";
const STATUS = { processing: "Reading", ready: "Ready", failed: "Failed" };
export default function Documents() {
    const qc = useQueryClient();
    const { toast, node } = useToast();
    const [toDelete, setToDelete] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [filter, setFilter] = useState("all");
    const { hasAccess, loading: accessLoading } = useModuleAccess();
    const canUpload = accessLoading || hasAccess("repo_pilot.data_retrieval") || hasAccess("peer_benchmarking");
    const docs = useQuery({
        queryKey: ["docs"], queryFn: () => api.get("/documents"),
        refetchInterval: (q) => ((q.state.data ?? []).some((d) => d.status === "processing") ? 2500 : false),
    });
    const refresh = () => {
        for (const k of ["docs", "peer-companies", "compare", "usage"])
            qc.invalidateQueries({ queryKey: [k] });
    };
    const remove = useMutation({
        mutationFn: (id) => api.del(`/documents/${id}`),
        onSuccess: () => { setToDelete(null); toast("Document deleted."); refresh(); },
    });
    const all = docs.data ?? [];
    const isPeer = (d) => (d.peers?.length ?? 0) > 0;
    const rows = all.filter((d) => filter === "all" || (filter === "peer" ? isPeer(d) : !isPeer(d)));
    const counts = { all: all.length, own: all.filter((d) => !isPeer(d)).length, peer: all.filter(isPeer).length };
    return (<div className="h-full overflow-y-auto">
      <PageHeader icon={<Files size={22}/>} title="Documents" subtitle="Everything Repo-Pilot and Peer Benchmarking read from, in one place." actions={<>
          <Link to="/credits-usage" className="btn-outline"><Coins size={15}/> Credits</Link>
          <button className="btn-primary disabled:opacity-50" disabled={!canUpload} title={canUpload ? undefined : "Uploading is not enabled for your organisation"} onClick={() => setUploading(true)} data-testid="documents-upload-btn"><Plus size={15}/> Upload</button>
        </>}/>

      <div className="space-y-4 px-7 py-6">
        <ErrorNote error={docs.error ?? remove.error}/>
        {all.length > 0 && (<Segmented pill value={filter} onChange={setFilter} options={[{ value: "all", label: `All (${counts.all})` }, { value: "own", label: `Your documents (${counts.own})` }, { value: "peer", label: `Peer reports (${counts.peer})` }]}/>)}
        <div className="card overflow-hidden">
          {docs.isLoading ? <Loading label="Loading documents"/> : rows.length === 0 ? (<Empty icon={<FileText size={22}/>} title={all.length ? "Nothing in this view" : "No documents yet"} body={all.length ? "Try another filter." : "Upload a BRSR, sustainability or annual report as a PDF. It is read once; after that you can ask questions about it, or compare it with your own KPIs if it is a peer's report."} action={all.length ? undefined : <button className="btn-primary" onClick={() => setUploading(true)}><Plus size={15}/> Upload</button>}/>) : (<div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="th">Document</th><th className="th">Used for</th><th className="th text-center">Pages</th><th className="th text-center">Tables</th>
                    <th className="th text-center">
                      <span className="inline-flex items-center gap-1" title="Pages with tables or scans go to the AI document reader. Plain text pages are read directly from the PDF at no cost.">
                        Read by AI reader <Info size={12} className="text-ink-soft"/>
                      </span>
                    </th>
                    <th className="th text-right">Credits</th><th className="th text-center">Status</th><th className="th">Uploaded</th><th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (<tr key={d.id} className="hover:bg-gray-50/60">
                      <td className="td max-w-[340px] whitespace-normal">
                        <div className="flex items-start gap-2.5">
                          <FileText size={17} className="mt-0.5 shrink-0 text-blue-600"/>
                          <div className="min-w-0">
                            <div className="truncate font-medium" title={d.title}>{d.title}</div>
                            <div className="text-[12px] text-ink-soft">{fmt.mb(d.size_bytes)} · {d.created_by}</div>
                            {d.status === "failed" && <div className="mt-1 text-[12px] text-red-700">{d.error}</div>}
                            {d.note && <div className="mt-1 flex items-start gap-1 text-[12px] text-amber-700"><AlertTriangle size={12} className="mt-0.5 shrink-0"/>{d.note}</div>}
                            {(d.image_only_pages?.length ?? 0) > 0 && (<div className="mt-1 text-[12px] text-ink-soft">{d.image_only_pages.length} scanned page{d.image_only_pages.length === 1 ? "" : "s"}: answers from them are marked as not cross-checked.</div>)}
                          </div>
                        </div>
                      </td>
                      <td className="td whitespace-normal">
                        {isPeer(d) ? (<div className="flex flex-col items-start gap-1">
                            {d.peers.map((p) => (<Link key={p.id} to="/peers" title="Open Peer Benchmarking">
                                <Badge tone="blue"><Handshake size={11} className="mr-1"/>{p.name} · {p.fy}</Badge>
                              </Link>))}
                          </div>) : <Badge tone="gray"><Building2 size={11} className="mr-1"/>Your document</Badge>}
                      </td>
                      <td className="td text-center tabular-nums">{d.pages ?? "–"}</td>
                      <td className="td text-center tabular-nums">{d.table_count ?? "–"}</td>
                      <td className="td text-center tabular-nums" title={d.status === "ready" ? `${d.reader_pages} of ${d.pages} pages have tables or scans and were sent to the AI reader. The other ${(d.pages ?? 0) - (d.reader_pages ?? 0)} are plain text, read directly from the PDF.` : undefined}>
                        {d.status === "ready" ? `${d.reader_pages} of ${d.pages}` : "–"}
                      </td>
                      <td className="td text-right tabular-nums">{d.credits !== undefined ? d.credits.toLocaleString("en-IN", { maximumFractionDigits: 0 }) : "–"}</td>
                      <td className="td text-center">
                        <Badge tone={statusTone(d.status === "processing" ? "pending" : d.status === "failed" ? "error" : "ready")}>
                          {d.status === "processing" && <Loader2 size={11} className="mr-1 animate-spin"/>}{STATUS[d.status]}
                        </Badge>
                      </td>
                      <td className="td text-ink-soft">{fmt.dateTime(d.created_at)}</td>
                      <td className="td text-right">
                        <button className="rounded p-1.5 text-ink-soft hover:bg-red-50 hover:text-red-600" title="Delete document" onClick={() => setToDelete(d)}><Trash2 size={16}/></button>
                      </td>
                    </tr>))}
                </tbody>
              </table>
            </div>)}
        </div>
        <p className="text-[12.5px] text-ink-soft">
          PDF only, up to 60 MB. Only pages with tables or scans are sent to the AI document reader (the credits column); plain text pages are read directly from the PDF at no cost.
        </p>
      </div>

      {uploading && <UploadModal mode="documents" fy={getCurrentFy()} onClose={() => setUploading(false)} onDone={(msg) => { setUploading(false); toast(msg); refresh(); }}/>}
      {toDelete && (<Modal title="Delete this document?" onClose={() => setToDelete(null)} wide={false}>
          <div className="card p-5 text-sm">
            <p><b>{toDelete.title}</b> will be removed and can no longer be searched. Past answers keep their text and sources, but their page screenshots will no longer load.
              {isPeer(toDelete) && <> It is also the source of <b>{toDelete.peers.map((p) => p.name).join(", ")}</b> in Peer Benchmarking; those values keep their numbers but lose their page proof.</>} This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-outline" onClick={() => setToDelete(null)}>Cancel</button>
              <button className="btn rounded-full bg-red-600 px-5 text-white hover:bg-red-700" disabled={remove.isPending} onClick={() => remove.mutate(toDelete.id)}>Delete document</button>
            </div>
          </div>
        </Modal>)}
      {node}
    </div>);
}
