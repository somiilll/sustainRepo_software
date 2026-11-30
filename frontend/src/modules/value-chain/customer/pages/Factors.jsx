import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Plus, Upload, Wand2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Select } from "../../shared";
import { api } from "../api";
import { History } from "../History";
const CATS = ["fuel", "electricity", "material", "transport", "packaging", "waste", "refrigerant"];
const CAT_LABEL = {
  fuel: "Fuels",
  electricity: "Electricity",
  material: "Materials",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste",
  refrigerant: "Refrigerants"
};
const FIELDS = ["name", "co2e", "unit", "category", "key", "country", "source", "year", "notes"];
function fmt(v) {
  if (!v) return "0";
  return v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toPrecision(3);
}
function AddFactor({
  onClose
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    category: "material",
    name: "",
    unit: "kg",
    co2e: "",
    country: "",
    source: "",
    notes: ""
  });
  const m = useMutation({
    mutationFn: () => api.post("/customer/factors", {
      ...f,
      co2e: Number(f.co2e)
    }),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["factors"]
      });
      qc.invalidateQueries({
        queryKey: ["factor-summary"]
      });
      onClose();
    }
  });
  const submit = e => {
    e.preventDefault();
    m.mutate();
  };
  return <Modal title="Add or change a factor" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Category" required><Select value={f.category} onChange={e => setF({
            ...f,
            category: e.target.value
          })}>{CATS.map(c => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}</Select></Field>
          <Field label="Unit" required hint="kg, kWh, tkm, m3 ..."><Input value={f.unit} onChange={e => setF({
            ...f,
            unit: e.target.value
          })} required /></Field>
        </div>
        <Field label="Name" required hint="Same name and country as an existing factor saves a new version."><Input value={f.name} onChange={e => setF({
          ...f,
          name: e.target.value
        })} required /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="kg CO₂e per unit" required><Input type="number" step="any" min="0" value={f.co2e} onChange={e => setF({
            ...f,
            co2e: e.target.value
          })} required /></Field>
          <Field label="Country" hint="Empty = valid everywhere"><Input value={f.country} onChange={e => setF({
            ...f,
            country: e.target.value
          })} /></Field>
        </div>
        <Field label="Source"><Input value={f.source} onChange={e => setF({
          ...f,
          source: e.target.value
        })} /></Field>
        <ErrorNote error={m.error} />
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={m.isPending}>Save</Button></div>
      </form>
    </Modal>;
}
function ImportModal({
  onClose
}) {
  const qc = useQueryClient();
  const [file, setFile] = useState(null);
  const [step, setStep] = useState(null);
  const [mapping, setMapping] = useState({});
  const [defCat, setDefCat] = useState("material");
  const [defSrc, setDefSrc] = useState("");
  const [result, setResult] = useState(null);
  const send = useMutation({
    mutationFn: withMapping => {
      const fd = new FormData();
      fd.append("file", file ?? new Blob([]), file?.name ?? "x");
      if (step?.import_id) fd.append("import_id", step.import_id);
      if (withMapping) {
        fd.append("mapping", JSON.stringify(mapping));
        fd.append("default_category", defCat);
        fd.append("default_source", defSrc);
      }
      return api.upload("/customer/factors/import/preview", fd);
    },
    onSuccess: r => {
      setStep(r);
      if (r.suggested_mapping) setMapping(r.suggested_mapping);
    }
  });
  const commit = useMutation({
    mutationFn: () => api.post("/customer/factors/import/commit", {
      import_id: step.import_id
    }),
    onSuccess: r => {
      setResult(r);
      qc.invalidateQueries({
        queryKey: ["factors"]
      });
      qc.invalidateQueries({
        queryKey: ["factor-summary"]
      });
    }
  });
  return <Modal title="Import factors from Excel or CSV" onClose={onClose} wide>
      {result ? <>
          <p className="text-sm text-slate-700">Done: {result.added} added, {result.updated} changed (new version), {result.unchanged} unchanged{result.duplicates ? `, ${result.duplicates} duplicate rows` : ""}.</p>
          <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
        </> : <>
          <Field label="File (.xlsx or .csv)" hint="The fuel workbook (IPCC 2006 + AR6 sheets) is detected on its own. Any other table: you map the columns.">
            <input type="file" accept=".xlsx,.xlsm,.csv" onChange={e => {
          setFile(e.target.files?.[0] ?? null);
          setStep(null);
        }} />
          </Field>
          {!step && <Button disabled={!file || send.isPending} onClick={() => send.mutate(false)}><Upload size={16} />Read file</Button>}
          <ErrorNote error={send.error || commit.error} />
          {step?.kind === "table" && !step.sample && <div className="space-y-3">
              <p className="text-sm text-slate-600">{step.rows} rows found. Choose which column holds what.</p>
              <div className="grid grid-cols-3 gap-3">
                {FIELDS.map(fld => <Field key={fld} label={fld === "co2e" ? "kg CO₂e per unit" : fld} required={["name", "co2e", "unit"].includes(fld)}>
                    <Select value={mapping[fld] ?? ""} onChange={e => setMapping({
              ...mapping,
              [fld]: e.target.value
            })}>
                      <option value="">- none -</option>
                      {step.headers.map(h => <option key={h} value={h}>{h}</option>)}
                    </Select>
                  </Field>)}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Category if the file has none"><Select value={defCat} onChange={e => setDefCat(e.target.value)}>{CATS.map(c => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}</Select></Field>
                <Field label="Source if the file has none"><Input value={defSrc} onChange={e => setDefSrc(e.target.value)} placeholder="e.g. Our own list 2026" /></Field>
              </div>
              <Button onClick={() => send.mutate(true)} disabled={send.isPending}>Preview</Button>
            </div>}
          {step?.sample && <div className="space-y-3">
              <p className="text-sm text-slate-700"><b>{step.count}</b> factors ready{step.kind === "fuel-workbook" ? " (fuels by sector and refrigerants, computed from the workbook)" : ""}. First rows:</p>
              <div className="max-h-64 overflow-auto rounded-lg border">
                <table className="w-full text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-2">Name</th><th>Category</th><th>Sector / country</th><th>kg CO₂e / unit</th></tr></thead>
                  <tbody>{step.sample.map((s, i) => <tr key={i} className="border-t"><td className="p-2">{s.name}</td><td>{s.category}</td><td>{s.sector || s.country || "-"}</td><td>{fmt(s.co2e)} / {s.unit}</td></tr>)}</tbody></table>
              </div>
              {step.errors?.length > 0 && <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{step.errors.length} rows skipped: {step.errors.slice(0, 4).join(" | ")}</div>}
              {step.warnings?.length > 0 && <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{step.warnings.slice(0, 4).join(" | ")}</div>}
              <div className="flex justify-end gap-2">
                {step.kind === "table" && <Button variant="outline" onClick={() => setStep({
            ...step,
            sample: undefined
          })}>Change mapping</Button>}
                <Button onClick={() => commit.mutate()} disabled={commit.isPending || !step.count}>Import {step.count} factors</Button>
              </div>
            </div>}
        </>}
    </Modal>;
}
export default function Factors() {
  const qc = useQueryClient();
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState("");
  const summary = useQuery({
    queryKey: ["factor-summary"],
    queryFn: () => api.get("/customer/factors/summary")
  });
  const list = useQuery({
    queryKey: ["factors", cat, q],
    queryFn: () => api.get(`/customer/factors?category=${cat}&q=${encodeURIComponent(q)}&limit=300`)
  });
  const starter = useMutation({
    mutationFn: () => api.post("/customer/factors/load-starter"),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["factors"]
      });
      qc.invalidateQueries({
        queryKey: ["factor-summary"]
      });
    }
  });
  const off = useMutation({
    mutationFn: id => api.del(`/customer/factors/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["factors"]
      });
      qc.invalidateQueries({
        queryKey: ["factor-summary"]
      });
    }
  });
  const empty = summary.data && summary.data.length === 0;
  return <>
      <PageHeader icon={<FlaskConical size={22} />} title="Emission factors" subtitle="Suppliers never see or choose these. The system picks them from what the supplier enters." right={<>
          <Button variant="outline" onClick={() => setModal("import")}><Upload size={16} />Import file</Button>
          <Button onClick={() => setModal("add")}><Plus size={16} />Add factor</Button>
        </>} />
      <ErrorNote error={starter.error || off.error} />
      {empty && <Card className="mb-6" accent="#f59e0b" title="No factors loaded yet" subtitle="Without factors, no supplier footprint can be calculated.">
          <p className="mb-3 text-sm text-slate-600">The starter set has your IPCC fuel workbook (208 fuel × sector rows, 295 refrigerants), country grid factors, and a small public set for materials, transport, packaging and waste. The public rows are indicative: replace them with your own list when you have it.</p>
          <Button onClick={() => starter.mutate()} disabled={starter.isPending}><Wand2 size={16} />{starter.isPending ? "Loading..." : "Load starter set"}</Button>
        </Card>}
      {!empty && <div className="mb-4 flex flex-wrap gap-2">
          <button onClick={() => setCat("")} className={`rounded-full px-4 py-1.5 text-sm font-medium ${cat === "" ? "bg-brand-800 text-white" : "border bg-white text-slate-600"}`}>All</button>
          {summary.data?.map(s => <button key={s.category} onClick={() => setCat(s.category)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${cat === s.category ? "bg-brand-800 text-white" : "border bg-white text-slate-600"}`}>{CAT_LABEL[s.category]} · {s.count}</button>)}
          <Input className="ml-auto max-w-xs !rounded-full" placeholder="Search factors..." value={q} onChange={e => setQ(e.target.value)} />
        </div>}
      {!empty && list.data && (list.data.rows.length === 0 ? <Empty title="No factor matches" /> : <Card>
            <p className="mb-2 text-xs text-slate-500">{list.data.total} factors{list.data.total > 300 ? " (first 300 shown, use search)" : ""}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="tbl-head"><tr><th className="pb-2">Name</th><th>Category</th><th>Sector / country</th><th className="text-right">kg CO₂e / unit</th><th className="pl-4">Source</th><th /></tr></thead>
                <tbody>
                  {list.data.rows.map(r => <tr key={r.id} className="border-t border-slate-100">
                      <td className="py-2 pr-3 font-medium">{r.name}{r.version > 1 && <span className="ml-2 text-xs text-slate-400">v{r.version}</span>}</td>
                      <td><Badge tone="slate">{CAT_LABEL[r.category]}</Badge></td>
                      <td className="text-slate-500">{r.sector || r.country || "global"}</td>
                      <td className="text-right font-mono">{fmt(r.co2e)} <span className="text-xs text-slate-400">/ {r.unit}</span>{r.biogenic_co2 > 0 && <div className="text-[11px] text-amber-600">+{fmt(r.biogenic_co2)} biogenic</div>}</td>
                      <td className="pl-4 text-xs text-slate-500">{r.source} {r.year ?? ""} {r.quality === "public" && <Badge tone="amber">indicative</Badge>}</td>
                      <td className="text-right"><Button variant="ghost" onClick={() => window.confirm(`Remove "${r.name}"? New footprints will no longer use this factor. Earlier results keep it for the audit trail.`) && off.mutate(r.id)}>Remove</Button></td>
                    </tr>)}
                </tbody>
              </table>
            </div>
          </Card>)}
      <History className="mt-6" prefix="factor" showTarget title="Factor history" subtitle="Factors added, changed, switched off or imported" />
      {modal === "add" && <AddFactor onClose={() => setModal("")} />}
      {modal === "import" && <ImportModal onClose={() => setModal("")} />}
    </>;
}