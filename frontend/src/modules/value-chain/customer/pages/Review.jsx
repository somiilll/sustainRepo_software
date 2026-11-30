import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, FileText, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Card, ErrorNote, Modal, PageHeader, Select, STATUS_TONE, Textarea, fmtDate, fmtDateTime } from "../../shared";
import { api } from "../api";
const fmt = (n, d = 3) => n == null ? "–" : Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d
});
const STAGE_NAMES = {
  materials: "Materials",
  energy: "Energy",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste"
};
async function openFile(id, name) {
  const res = await fetch(`/api/customer/files/${id}`, {
    headers: {
      Authorization: `Bearer ${api.token()}`
    }
  });
  if (!res.ok) return;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Which factor category a result line belongs to (needed to offer matching alternatives). */
function categoryOf(line, inputs) {
  if (line.section === "materials") return "material";
  if (line.section === "transport") return "transport";
  if (line.section === "packaging") return "packaging";
  if (line.section === "waste") return "waste";
  if (line.section === "energy") {
    const e = (inputs?.energy || []).find(x => x.id === line.id);
    return e && e.kind !== "electricity" ? e.kind : null; // the grid factor is not changed here
  }
  return null;
}
function FactorPicker({
  line,
  category,
  current,
  onPick,
  onClose
}) {
  const [q, setQ] = useState("");
  const rows = useQuery({
    queryKey: ["factors-pick", category, q],
    queryFn: () => api.get(`/customer/factors?category=${category}&q=${encodeURIComponent(q)}&limit=60`)
  });
  const [sel, setSel] = useState(current || "");
  return <Modal title={`Change factor: ${line.label}`} onClose={onClose}>
      <input className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
      <Select size={8} value={sel} onChange={e => setSel(e.target.value)} className="h-56">
        {rows.data?.rows.map(f => <option key={f.id} value={f.id}>{f.name}{f.country ? ` · ${f.country}` : ""}{f.sector ? ` · ${f.sector}` : ""} · {fmt(f.co2e, 4)} kg/{f.unit}</option>)}
      </Select>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!sel} onClick={() => onPick(sel)}>Use this factor</Button>
      </div>
    </Modal>;
}
export default function Review() {
  const {
    id = ""
  } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ["review", id],
    queryFn: () => api.get(`/customer/reviews/${id}`)
  });
  const [comment, setComment] = useState("");
  const [market, setMarket] = useState(false);
  const [pick, setPick] = useState(null);
  const refresh = () => {
    qc.invalidateQueries({
      queryKey: ["review", id]
    });
    qc.invalidateQueries({
      queryKey: ["dashboard"]
    });
    qc.invalidateQueries({
      queryKey: ["assignments"]
    });
  };
  const override = useMutation({
    mutationFn: o => api.put(`/customer/reviews/${id}/overrides`, {
      overrides: o
    }),
    onSuccess: () => {
      setPick(null);
      refresh();
    }
  });
  const approve = useMutation({
    mutationFn: () => api.post(`/customer/reviews/${id}/approve`, {
      comment,
      market_approved: market
    }),
    onSuccess: () => {
      refresh();
      nav("/supplier-assessment/pcf/assignments");
    }
  });
  const ret = useMutation({
    mutationFn: () => api.post(`/customer/reviews/${id}/return`, {
      comment
    }),
    onSuccess: () => {
      refresh();
      nav("/supplier-assessment/pcf/assignments");
    }
  });
  if (!q.data) return <div className="text-slate-500">{q.error ? <ErrorNote error={q.error} /> : "Loading..."}</div>;
  const d = q.data,
    r = d.result,
    inputs = d.inputs;
  const reviewable = d.status === "Submitted";
  const green = !!inputs?.electricity_contract?.green;
  const maxStage = Math.max(1e-9, ...Object.values(r?.stages || {}));
  const evidence = d.files.find(f => f.id === inputs?.electricity_contract?.evidence_file_id);
  return <>
      <Link to="/supplier-assessment/pcf/assignments" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} /> Assignments</Link>
      <PageHeader icon={<FileText size={22} />} title={`${d.item.name} · ${d.supplier.name}`} subtitle={`${d.item.part_number || "no part number"} · ${d.supplier.country || ""} · due ${fmtDate(d.due_date)}`} right={<Badge tone={STATUS_TONE[d.status]}>{d.status}</Badge>} />
      {!r && <Card>The supplier has not entered anything yet.</Card>}
      {r && <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card title="Result per declared unit" subtitle="Cradle-to-gate, kg CO₂e">
              <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
                <div><div className="text-4xl font-bold">{fmt(r.total)}</div><div className="text-sm text-slate-500">kg CO₂e per {d.item.declared_unit}</div></div>
                <div className="text-sm text-slate-600">Measured data: <b>{fmt((r.measured_share || 0) * 100, 0)}%</b></div>
                {r.per_kg != null && <div className="text-sm text-slate-600">{fmt(r.per_kg, 2)} kg CO₂e per kg</div>}
                {!!r.biogenic_kg && <div className="text-sm text-slate-600">Biogenic CO₂ (not included): {fmt(r.biogenic_kg)} kg</div>}
              </div>
              <div className="mt-4 space-y-1.5">
                {Object.entries(r.stages).map(([k, v]) => <div key={k} className="flex items-center gap-3 text-sm">
                    <div className="w-24 text-slate-600">{STAGE_NAMES[k] || k}</div>
                    <div className="h-2.5 flex-1 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-brand-600" style={{
                  width: `${v / maxStage * 100}%`
                }} /></div>
                    <div className="w-20 text-right tabular-nums">{fmt(v)}</div>
                  </div>)}
              </div>
            </Card>

            <Card title="Lines and factors" subtitle="Check what the supplier entered and which factor was used. You can change a factor.">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="tbl-head"><tr><th className="pb-2">Line</th><th>Amount</th><th>Factor</th><th className="text-right">kg CO₂e</th><th /></tr></thead>
                  <tbody>
                    {r.lines.map(l => {
                  const cat = categoryOf(l, inputs);
                  return <tr key={l.id} className="border-t border-slate-100 align-top">
                          <td className="py-2"><div className="font-medium">{l.label}</div><div className="text-xs text-slate-500">{STAGE_NAMES[l.section]} · {l.step}{l.measured ? " · measured" : " · estimated"}</div></td>
                          <td className="tabular-nums">{fmt(l.qty)} {l.unit}</td>
                          <td>{l.factor ? <><div>{l.factor.name}</div><div className="text-xs text-slate-500">{fmt(l.factor.co2e, 4)} kg/{l.factor.unit} · {l.factor.source}{l.factor.year && !String(l.factor.source).includes(String(l.factor.year)) ? ` ${l.factor.year}` : ""} · {l.factor.rule}</div></> : "–"}</td>
                          <td className="text-right tabular-nums">{fmt(l.kg)}</td>
                          <td className="pl-2 text-right">{reviewable && cat && <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setPick({
                        line: l,
                        category: cat
                      })}>Change</button>}</td>
                        </tr>;
                })}
                  </tbody>
                </table>
              </div>
              {Object.keys(d.overrides || {}).length > 0 && <div className="mt-3 flex items-center gap-3 text-xs text-amber-700">
                  {Object.keys(d.overrides).length} factor(s) changed by you.
                  <button className="font-medium underline" onClick={() => override.mutate({})}>Undo all</button>
                </div>}
              {r.unmapped.length > 0 && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">Not calculated: {r.unmapped.map(u => `${u.label} (${u.reason})`).join("; ")}</div>}
            </Card>

            {green && <Card title="Green electricity contract" subtitle="Counts only after you approve the evidence">
                <div className="text-sm text-slate-700">
                  Supplier states {fmt(inputs.electricity_contract.factor_kg_per_kwh, 4)} kg CO₂e per kWh.
                  Location-based {fmt(r.electricity.location_kg)} kg, market-based {fmt(r.electricity.market_kg)} kg per unit.
                  {inputs.electricity_contract.note && <div className="mt-1 italic text-slate-500">“{inputs.electricity_contract.note}”</div>}
                </div>
                <div className="mt-2 text-sm">
                  Evidence: {evidence ? <button className="font-medium text-brand-700 underline" onClick={() => openFile(evidence.id, evidence.name)}>{evidence.name}</button> : <span className="text-red-600">no document uploaded</span>}
                </div>
              </Card>}
          </div>

          <div className="space-y-4">
            {reviewable && <Card title="Your decision" accent="#f59e0b">
                {green && <label className="mb-3 flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1" checked={market} onChange={e => setMarket(e.target.checked)} />
                    <span>I checked the evidence: count the market-based electricity figure</span>
                  </label>}
                <Textarea rows={4} placeholder="Comment for the supplier (required when you return it)" value={comment} onChange={e => setComment(e.target.value)} />
                <div className="mt-3 flex gap-2">
                  <Button onClick={() => approve.mutate()} disabled={approve.isPending}><Check size={16} className="mr-1 inline" />Approve</Button>
                  <Button variant="outline" onClick={() => ret.mutate()} disabled={!comment.trim() || ret.isPending}><RotateCcw size={16} className="mr-1 inline" />Return</Button>
                </div>
                <ErrorNote error={approve.error || ret.error || override.error} />
              </Card>}
            <Card title="Warnings">
              {r.warnings.length === 0 ? <div className="text-sm text-slate-500">None</div> : <ul className="space-y-1.5 text-sm">
                  {r.warnings.map((w, i) => <li key={i} className="flex gap-2"><Badge tone={w.level === "error" ? "red" : w.level === "warn" ? "amber" : "blue"}>{w.level}</Badge><span>{w.text}</span></li>)}
                </ul>}
            </Card>
            <Card title="Other suppliers of this item" subtitle={d.peers.median ? `Median ${fmt(d.peers.median)} kg` : "Needs two footprints to compare"}>
              <table className="w-full text-sm">
                <tbody>
                  {d.peers.suppliers.map(s => <tr key={s.supplier_id} className={`border-t border-slate-100 ${s.supplier_id === d.supplier.id ? "font-semibold" : ""}`}>
                      <td className="py-1.5">{s.name}</td>
                      <td className="text-right tabular-nums">{s.pcf_kg == null ? <span className="text-slate-400">{s.status}</span> : fmt(s.pcf_kg)}</td>
                      <td className="w-16 text-right">{s.outlier && <Badge tone="red">+{fmt(s.vs_median_pct, 0)}%</Badge>}</td>
                    </tr>)}
                </tbody>
              </table>
            </Card>
            <Card title="History">
              <ul className="space-y-2 text-sm">
                {[...d.history].reverse().map((h, i) => <li key={i}><div className="font-medium">{h.event}</div><div className="text-xs text-slate-500">{fmtDateTime(h.at)} · {h.by}</div>{h.comment && <div className="text-slate-600">“{h.comment}”</div>}</li>)}
              </ul>
            </Card>
          </div>
        </div>}
      {pick && <FactorPicker line={pick.line} category={pick.category} current={pick.line.factor?.id} onClose={() => setPick(null)} onPick={fid => override.mutate({
      ...(d.overrides || {}),
      [pick.line.id]: fid
    })} />}
    </>;
}