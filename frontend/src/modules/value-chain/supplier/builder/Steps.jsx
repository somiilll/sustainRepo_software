import { useMutation } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, Plus, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, ErrorNote, Field, Input, Modal, Select } from "../../shared";
import { api } from "../api";
import { uid } from "./types";
const Row = ({
  children,
  onDelete,
  disabled
}) => <div className="flex flex-wrap items-end gap-3 rounded-xl bg-white p-3 shadow-card">
    {children}
    <Button variant="ghost" aria-label="Remove row" disabled={disabled} onClick={onDelete}><Trash2 size={16} /></Button>
  </div>;
const Measured = ({
  value,
  onChange,
  disabled
}) => <Field label="How sure are you?">
    <Select disabled={disabled} value={value ? "m" : "e"} onChange={e => onChange(e.target.value === "m")}>
      <option value="m">From a bill or record</option>
      <option value="e">A good guess</option>
    </Select>
  </Field>;
const Title = ({
  children,
  hint
}) => <div className="mb-3"><h2 className="text-xl font-semibold text-slate-900">{children}</h2>{hint && <p className="text-sm text-slate-500">{hint}</p>}</div>;
const stepSelect = (p, value, onChange) => p.inputs.steps.length > 0 && <Field label="Production step"><Select disabled={!p.editable} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{p.inputs.steps[0]?.name ? "- not set -" : ""}</option>{p.inputs.steps.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </Select></Field>;

// ------------------------------------------------------------------ 1 About
export function AboutStep(p) {
  const {
    inputs,
    set,
    cat,
    editable
  } = p;
  const [newStep, setNewStep] = useState("");
  return <>
      <Title hint="Two quick facts. Everything else is calculated for you.">About the item and your site</Title>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Weight of one finished piece (kg)" required hint="Weigh one piece or take it from the drawing">
          <Input disabled={!editable} type="number" min="0" step="any" value={inputs.about.unit_mass_kg} onChange={e => set(i => ({
          ...i,
          about: {
            ...i.about,
            unit_mass_kg: e.target.value === "" ? "" : Number(e.target.value)
          }
        }))} />
        </Field>
        <Field label="Site or plant name"><Input disabled={!editable} value={inputs.about.site_name} onChange={e => set(i => ({
          ...i,
          about: {
            ...i.about,
            site_name: e.target.value
          }
        }))} /></Field>
        <Field label="Country of your plant" required hint="Used for the electricity grid">
          <Select disabled={!editable} value={inputs.about.site_country} onChange={e => set(i => ({
          ...i,
          about: {
            ...i.about,
            site_country: e.target.value
          }
        }))}>
            <option value="">- choose -</option>{cat.countries.map(c => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Type of site">
          <Select disabled={!editable} value={inputs.about.sector} onChange={e => set(i => ({
          ...i,
          about: {
            ...i.about,
            sector: e.target.value
          }
        }))}>
            {cat.sectors.map(s => <option key={s}>{s}</option>)}
          </Select>
        </Field>
      </div>
      <div className="mt-6 rounded-xl bg-white p-4 shadow-card">
        <div className="font-medium text-slate-900">Production steps <span className="text-xs font-normal text-slate-500">(optional)</span></div>
        <p className="mb-2 text-xs text-slate-500">Only if you know it: split the work in steps, for example Casting, Machining, Painting. Skip this if unsure.</p>
        <div className="flex flex-wrap gap-2">
          {inputs.steps.map(s => <Badge key={s.id} tone="blue">{s.name} {editable && <button aria-label={`Remove ${s.name}`} className="ml-1" onClick={() => set(i => ({
            ...i,
            steps: i.steps.filter(x => x.id !== s.id)
          }))}>×</button>}</Badge>)}
        </div>
        {editable && <div className="mt-2 flex gap-2"><Input className="max-w-xs" placeholder="Step name" value={newStep} onChange={e => setNewStep(e.target.value)} />
            <Button variant="outline" disabled={!newStep.trim()} onClick={() => {
          set(i => ({
            ...i,
            steps: [...i.steps, {
              id: uid(),
              name: newStep.trim()
            }]
          }));
          setNewStep("");
        }}>Add step</Button></div>}
      </div>
    </>;
}

// ------------------------------------------------------------------ 2 Materials (+ BOM upload)
function BomModal({
  p,
  onClose
}) {
  const [res, setRes] = useState(null);
  const [rows, setRows] = useState([]);
  const up = useMutation({
    mutationFn: f => {
      const fd = new FormData();
      fd.append("file", f);
      return api.upload(`/supplier/tasks/${p.taskId}/bom`, fd);
    },
    onSuccess: r => {
      setRes(r);
      setRows(r.lines.map(l => ({
        ...l,
        use: !!l.material_key
      })));
    }
  });
  const mats = p.cat.materials;
  const apply = () => {
    const add = rows.filter(r => r.use && r.material_key).map(r => ({
      id: uid(),
      step_id: "",
      material_key: r.material_key,
      name: r.name,
      mass_kg: r.mass_kg,
      scrap_pct: 0,
      measured: true
    }));
    p.set(i => ({
      ...i,
      materials: [...i.materials.filter(m => m.material_key || m.mass_kg !== ""), ...add]
    }));
    onClose();
  };
  return <Modal title="Upload your bill of materials" onClose={onClose} wide>
      <p className="text-sm text-slate-600">Any Excel or CSV layout works if there is a weight column. Weights in g, kg or t are changed to kg for you. <b>Check every row before you use it.</b></p>
      <input type="file" accept=".xlsx,.csv" onChange={e => e.target.files?.[0] && up.mutate(e.target.files[0])} />
      <ErrorNote error={up.error} />
      {res && res.lines.length === 0 && <p className="text-sm text-amber-700">{res.message || "No rows found."}</p>}
      {rows.length > 0 && <>
          <div className="max-h-80 overflow-auto rounded-lg border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2">Use</th><th>Part</th><th>Weight (kg)</th><th>Material</th></tr></thead>
              <tbody>
                {rows.map((r, i) => <tr key={i} className="border-t">
                    <td className="p-2"><input type="checkbox" checked={r.use} onChange={e => setRows(rows.map((x, j) => j === i ? {
                  ...x,
                  use: e.target.checked
                } : x))} /></td>
                    <td>{r.name}<div className="text-[11px] text-slate-400">{r.source_text}</div></td>
                    <td><Input className="w-24" type="number" step="any" value={r.mass_kg} onChange={e => setRows(rows.map((x, j) => j === i ? {
                  ...x,
                  mass_kg: Number(e.target.value)
                } : x))} /></td>
                    <td>
                      <Select value={r.material_key} onChange={e => setRows(rows.map((x, j) => j === i ? {
                  ...x,
                  material_key: e.target.value,
                  use: !!e.target.value
                } : x))}>
                        <option value="">- choose material -</option>{mats.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}
                      </Select>
                      {r.by_ai && <span className="text-[11px] text-purple-600">suggested by AI</span>}
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>
          {res?.message && <p className="text-xs text-amber-700">{res.message}</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={apply}>Use {rows.filter(r => r.use && r.material_key).length} rows</Button></div>
        </>}
    </Modal>;
}
export function MaterialsStep(p) {
  const {
    inputs,
    set,
    cat,
    editable
  } = p;
  const [bom, setBom] = useState(false);
  const sum = inputs.materials.reduce((s, m) => s + (Number(m.mass_kg) || 0), 0);
  const w = Number(inputs.about.unit_mass_kg) || 0;
  const upd = (id, patch) => set(i => ({
    ...i,
    materials: i.materials.map(m => m.id === id ? {
      ...m,
      ...patch
    } : m)
  }));
  return <>
      <Title hint="What is one piece made of? Give the weight of each material in the finished piece.">Materials</Title>
      <div className="space-y-3">
        {inputs.materials.map(m => <Row key={m.id} disabled={!editable} onDelete={() => set(i => ({
        ...i,
        materials: i.materials.filter(x => x.id !== m.id)
      }))}>
            <div className="min-w-[12rem] flex-1"><Field label="Material"><Select disabled={!editable} value={m.material_key} onChange={e => upd(m.id, {
              material_key: e.target.value
            })}>
              <option value="">- choose -</option>{cat.materials.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}</Select></Field></div>
            <div className="w-28"><Field label="Weight (kg)"><Input disabled={!editable} type="number" min="0" step="any" value={m.mass_kg} onChange={e => upd(m.id, {
              mass_kg: e.target.value === "" ? "" : Number(e.target.value)
            })} /></Field></div>
            <div className="w-32"><Field label="Extra lost (%)"><Input disabled={!editable} type="number" min="0" step="any" value={m.scrap_pct} onChange={e => upd(m.id, {
              scrap_pct: e.target.value === "" ? "" : Number(e.target.value)
            })} /></Field></div>
            {stepSelect(p, m.step_id, v => upd(m.id, {
          step_id: v
        }))}
            <Measured disabled={!editable} value={m.measured} onChange={v => upd(m.id, {
          measured: v
        })} />
          </Row>)}
      </div>
      {editable && <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => set(i => ({
        ...i,
        materials: [...i.materials, {
          id: uid(),
          step_id: "",
          material_key: "",
          name: "",
          mass_kg: "",
          scrap_pct: "",
          measured: false
        }]
      }))}><Plus size={16} />Add material</Button>
          <Button variant="outline" onClick={() => setBom(true)}><FileSpreadsheet size={16} />Upload bill of materials</Button>
        </div>}
      {inputs.materials.length > 0 && <p className={`mt-3 text-sm ${w && Math.abs(sum - w) / w > 0.15 ? "text-amber-700" : "text-slate-500"}`}>
          Materials add up to {+sum.toFixed(4)} kg{w ? ` · piece weighs ${w} kg` : ""}.{w && Math.abs(sum - w) / w > 0.15 ? " These should be close. Please check." : ""}
        </p>}
      <p className="mt-1 text-xs text-slate-500">"Extra lost" = material cut away or wasted. 10 means 10 kg lost for every 100 kg used.</p>
      {bom && <BomModal p={p} onClose={() => setBom(false)} />}
    </>;
}

// ------------------------------------------------------------------ 3 Energy
function InvoiceModal({
  p,
  onClose
}) {
  const [res, setRes] = useState(null);
  const [rows, setRows] = useState([]);
  const up = useMutation({
    mutationFn: f => {
      const fd = new FormData();
      fd.append("file", f);
      return api.upload(`/supplier/tasks/${p.taskId}/invoice`, fd);
    },
    onSuccess: r => {
      setRes(r);
      setRows(r.items.map(x => ({
        ...x,
        use: true,
        file_id: r.file_id
      })));
    }
  });
  const apply = () => {
    const add = rows.filter(r => r.use).map(r => ({
      id: uid(),
      step_id: "",
      kind: r.kind,
      fuel_key: r.fuel_key,
      qty: r.qty,
      unit: r.unit,
      basis: "period",
      pieces_in_period: "",
      share_pct: 100,
      period_label: r.period_label,
      measured: true,
      estimated_by: "",
      evidence_file_id: r.file_id
    }));
    p.set(i => ({
      ...i,
      energy: [...i.energy, ...add]
    }));
    onClose();
  };
  return <Modal title="Read an invoice" onClose={onClose} wide>
      <p className="text-sm text-slate-600">Upload an electricity or fuel bill (PDF, PNG or JPG). The AI proposes the amounts. <b>You check them</b>, then add how many pieces you made in that period.</p>
      <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => e.target.files?.[0] && up.mutate(e.target.files[0])} />
      <ErrorNote error={up.error} />
      {res && !res.available && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{res.message}</p>}
      {res && res.available && rows.length === 0 && <p className="text-sm text-amber-700">{res.message}</p>}
      {rows.length > 0 && <>
          <div className="space-y-2">
            {rows.map((r, i) => <div key={i} className="flex flex-wrap items-center gap-3 rounded-lg bg-white p-2 shadow-card text-sm">
                <input type="checkbox" checked={r.use} onChange={e => setRows(rows.map((x, j) => j === i ? {
            ...x,
            use: e.target.checked
          } : x))} />
                <span className="w-20 font-medium">{r.kind === "electricity" ? "Electricity" : "Fuel"}</span>
                <Input className="w-28" type="number" step="any" value={r.qty} onChange={e => setRows(rows.map((x, j) => j === i ? {
            ...x,
            qty: Number(e.target.value)
          } : x))} />
                <span>{r.unit}</span><span className="text-slate-500">{r.period_label}</span>
                {r.kind === "fuel" && !r.fuel_key && <Select className="w-48" value={r.fuel_key} onChange={e => setRows(rows.map((x, j) => j === i ? {
            ...x,
            fuel_key: e.target.value
          } : x))}>
                    <option value="">- which fuel? -</option>{p.cat.fuels.map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
                  </Select>}
              </div>)}
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={apply}>Add to my energy list</Button></div>
        </>}
    </Modal>;
}
function EstimateModal({
  p,
  onClose
}) {
  const [proc, setProc] = useState("machining");
  const [mass, setMass] = useState(p.inputs.about.unit_mass_kg);
  const m = useMutation({
    mutationFn: () => api.post("/supplier/ai/estimate-energy", {
      process: proc,
      mass_kg: Number(mass)
    })
  });
  const add = () => {
    p.set(i => ({
      ...i,
      energy: [...i.energy, {
        id: uid(),
        step_id: "",
        kind: "electricity",
        fuel_key: "",
        qty: m.data.kwh_per_piece,
        unit: "kWh",
        basis: "per_piece",
        pieces_in_period: "",
        share_pct: 100,
        period_label: "",
        measured: false,
        estimated_by: "rule",
        evidence_file_id: ""
      }]
    }));
    onClose();
  };
  return <Modal title="Estimate electricity for me" onClose={onClose}>
      <p className="text-sm text-slate-600">No bills at hand? We can give a rough number. It is marked as an <b>estimate</b>, and your customer will see that.</p>
      <Field label="Main process"><Select value={proc} onChange={e => setProc(e.target.value)}>{p.cat.processes.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}</Select></Field>
      <Field label="Weight of one piece (kg)"><Input type="number" step="any" value={mass} onChange={e => setMass(e.target.value === "" ? "" : Number(e.target.value))} /></Field>
      <Button variant="outline" onClick={() => m.mutate()} disabled={!mass}>Calculate estimate</Button>
      {m.data && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{m.data.ok ? `About ${m.data.kwh_per_piece} kWh per piece. ${m.data.message}` : m.data.message}</div>}
      {m.data?.ok && <div className="flex justify-end"><Button onClick={add}>Add this estimate</Button></div>}
    </Modal>;
}
export function EnergyStep(p) {
  const {
    inputs,
    set,
    cat,
    editable
  } = p;
  const [modal, setModal] = useState("");
  const evid = useRef(null);
  const upd = (id, patch) => set(i => ({
    ...i,
    energy: i.energy.map(e => e.id === id ? {
      ...e,
      ...patch
    } : e)
  }));
  const units = e => e.kind === "electricity" ? cat.energy_units : e.kind === "refrigerant" ? ["kg", "g"] : [...cat.mass_units.filter(u => ["kg", "g", "t"].includes(u)), ...cat.volume_units];
  const up = useMutation({
    mutationFn: f => {
      const fd = new FormData();
      fd.append("file", f);
      return api.upload(`/supplier/tasks/${p.taskId}/files`, fd);
    },
    onSuccess: r => set(i => ({
      ...i,
      electricity_contract: {
        ...i.electricity_contract,
        evidence_file_id: r.id
      }
    }))
  });
  const ec = inputs.electricity_contract;
  return <>
      <Title hint="Electricity and fuel used to make the piece. Use your bills. A monthly bill is fine: we divide it by the pieces you made.">Energy at your site</Title>
      <div className="space-y-3">
        {inputs.energy.map(e => <Row key={e.id} disabled={!editable} onDelete={() => set(i => ({
        ...i,
        energy: i.energy.filter(x => x.id !== e.id)
      }))}>
            <div className="w-40"><Field label="What">
              <Select disabled={!editable} value={e.kind} onChange={ev => upd(e.id, {
              kind: ev.target.value,
              fuel_key: "",
              unit: ev.target.value === "electricity" ? "kWh" : "kg"
            })}>
                <option value="electricity">Electricity</option><option value="fuel">Fuel (gas, diesel, coal...)</option><option value="refrigerant">Cooling gas leaked</option>
              </Select></Field></div>
            {e.kind !== "electricity" && <div className="min-w-[11rem] flex-1"><Field label={e.kind === "fuel" ? "Which fuel" : "Which gas"}>
                <Select disabled={!editable} value={e.fuel_key} onChange={ev => upd(e.id, {
              fuel_key: ev.target.value
            })}>
                  <option value="">- choose -</option>{(e.kind === "fuel" ? cat.fuels : cat.refrigerants).map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
                </Select></Field></div>}
            <div className="w-28"><Field label="Amount"><Input disabled={!editable} type="number" min="0" step="any" value={e.qty} onChange={ev => upd(e.id, {
              qty: ev.target.value === "" ? "" : Number(ev.target.value)
            })} /></Field></div>
            <div className="w-24"><Field label="Unit"><Select disabled={!editable} value={e.unit} onChange={ev => upd(e.id, {
              unit: ev.target.value
            })}>{units(e).map(u => <option key={u}>{u}</option>)}</Select></Field></div>
            <div className="w-56"><Field label="This amount is">
              <Select disabled={!editable} value={e.basis} onChange={ev => upd(e.id, {
              basis: ev.target.value
            })}>
                <option value="per_piece">for one piece</option><option value="period">a total for a month or year</option>
              </Select></Field></div>
            {e.basis === "period" && <>
                <div className="w-36"><Field label="Pieces made then"><Input disabled={!editable} type="number" min="0" step="any" value={e.pieces_in_period} onChange={ev => upd(e.id, {
                pieces_in_period: ev.target.value === "" ? "" : Number(ev.target.value)
              })} /></Field></div>
                <div className="w-32"><Field label="Share for this item (%)"><Input disabled={!editable} type="number" min="0" max="100" step="any" placeholder="100" value={e.share_pct} onChange={ev => upd(e.id, {
                share_pct: ev.target.value === "" ? "" : Number(ev.target.value)
              })} /></Field></div>
                <div className="w-32"><Field label="Period"><Input disabled={!editable} placeholder="Mar 2026" value={e.period_label} onChange={ev => upd(e.id, {
                period_label: ev.target.value
              })} /></Field></div>
              </>}
            {stepSelect(p, e.step_id, v => upd(e.id, {
          step_id: v
        }))}
            <Measured disabled={!editable} value={e.measured} onChange={v => upd(e.id, {
          measured: v,
          estimated_by: v ? "" : e.estimated_by
        })} />
            {e.estimated_by && <Badge tone="amber">estimate</Badge>}
          </Row>)}
      </div>
      {editable && <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => set(i => ({
        ...i,
        energy: [...i.energy, {
          id: uid(),
          step_id: "",
          kind: "electricity",
          fuel_key: "",
          qty: "",
          unit: "kWh",
          basis: "per_piece",
          pieces_in_period: "",
          share_pct: "",
          period_label: "",
          measured: false,
          estimated_by: "",
          evidence_file_id: ""
        }]
      }))}><Plus size={16} />Add energy</Button>
          <Button variant="outline" onClick={() => setModal("invoice")}><FileText size={16} />Read an invoice</Button>
          <Button variant="outline" onClick={() => setModal("estimate")}><Sparkles size={16} />Estimate for me</Button>
        </div>}
      <div className="mt-6 rounded-xl bg-white p-4 shadow-card">
        <label className="flex items-center gap-2 font-medium text-slate-900"><input type="checkbox" disabled={!editable} checked={ec.green} onChange={e => set(i => ({
          ...i,
          electricity_contract: {
            ...ec,
            green: e.target.checked
          }
        }))} />We buy green electricity (own contract)</label>
        {ec.green && <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Emissions of your contract (kg CO₂e per kWh)" hint="0 for fully renewable"><Input disabled={!editable} type="number" min="0" step="any" value={ec.factor_kg_per_kwh} onChange={e => set(i => ({
            ...i,
            electricity_contract: {
              ...ec,
              factor_kg_per_kwh: e.target.value === "" ? "" : Number(e.target.value)
            }
          }))} /></Field>
            <Field label="Proof (contract or certificate)" hint="Your customer decides if it counts">
              <div><input ref={evid} type="file" accept=".pdf,.png,.jpg,.jpeg" className="text-sm" disabled={!editable} onChange={e => e.target.files?.[0] && up.mutate(e.target.files[0])} />{ec.evidence_file_id && <Badge tone="green">uploaded</Badge>}</div>
            </Field>
            <ErrorNote error={up.error} />
          </div>}
      </div>
      {modal === "invoice" && <InvoiceModal p={p} onClose={() => setModal("")} />}
      {modal === "estimate" && <EstimateModal p={p} onClose={() => setModal("")} />}
    </>;
}

// ------------------------------------------------------------------ 4 Transport
export function TransportStep(p) {
  const {
    inputs,
    set,
    cat,
    editable
  } = p;
  const upd = (id, patch) => set(i => ({
    ...i,
    transport: i.transport.map(t => t.id === id ? {
      ...t,
      ...patch
    } : t)
  }));
  return <>
      <Title hint="Only the transport of raw materials and parts TO your factory. Delivery to your customer is counted by the customer.">Transport to your factory</Title>
      <div className="space-y-3">
        {inputs.transport.map(t => <Row key={t.id} disabled={!editable} onDelete={() => set(i => ({
        ...i,
        transport: i.transport.filter(x => x.id !== t.id)
      }))}>
            <div className="w-56"><Field label="How"><Select disabled={!editable} value={t.mode} onChange={e => upd(t.id, {
              mode: e.target.value
            })}><option value="">- choose -</option>{cat.transport.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}</Select></Field></div>
            <div className="w-32"><Field label="Distance (km)"><Input disabled={!editable} type="number" min="0" step="any" value={t.distance_km} onChange={e => upd(t.id, {
              distance_km: e.target.value === "" ? "" : Number(e.target.value)
            })} /></Field></div>
            <div className="w-44"><Field label="Weight moved (kg)" hint="Empty = all material of one piece"><Input disabled={!editable} type="number" min="0" step="any" value={t.mass_kg} onChange={e => upd(t.id, {
              mass_kg: e.target.value === "" ? "" : Number(e.target.value)
            })} /></Field></div>
            <Measured disabled={!editable} value={t.measured} onChange={v => upd(t.id, {
          measured: v
        })} />
          </Row>)}
      </div>
      {editable && <Button className="mt-3" variant="outline" onClick={() => set(i => ({
      ...i,
      transport: [...i.transport, {
        id: uid(),
        mode: "road",
        distance_km: "",
        mass_kg: "",
        measured: false
      }]
    }))}><Plus size={16} />Add transport leg</Button>}
      {inputs.transport.length === 0 && <p className="mt-3 text-sm text-slate-500">No transport? That is fine if everything is made on your site from local material. Press Next.</p>}
    </>;
}

// ------------------------------------------------------------------ 5 Packaging and waste
export function PackWasteStep(p) {
  const {
    inputs,
    set,
    cat,
    editable
  } = p;
  return <>
      <Title hint="Both are optional. Give the weight per piece.">Packaging and waste</Title>
      <h3 className="mb-2 font-medium text-slate-800">Packaging that goes with each piece</h3>
      <div className="space-y-3">
        {inputs.packaging.map(x => <Row key={x.id} disabled={!editable} onDelete={() => set(i => ({
        ...i,
        packaging: i.packaging.filter(y => y.id !== x.id)
      }))}>
            <div className="w-64"><Field label="Type"><Select disabled={!editable} value={x.packaging_key} onChange={e => set(i => ({
              ...i,
              packaging: i.packaging.map(y => y.id === x.id ? {
                ...y,
                packaging_key: e.target.value
              } : y)
            }))}><option value="">- choose -</option>{cat.packaging.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}</Select></Field></div>
            <div className="w-32"><Field label="Weight (kg)"><Input disabled={!editable} type="number" min="0" step="any" value={x.mass_kg} onChange={e => set(i => ({
              ...i,
              packaging: i.packaging.map(y => y.id === x.id ? {
                ...y,
                mass_kg: e.target.value === "" ? "" : Number(e.target.value)
              } : y)
            }))} /></Field></div>
          </Row>)}
      </div>
      {editable && <Button className="mt-2" variant="outline" onClick={() => set(i => ({
      ...i,
      packaging: [...i.packaging, {
        id: uid(),
        packaging_key: "",
        mass_kg: ""
      }]
    }))}><Plus size={16} />Add packaging</Button>}
      <h3 className="mb-2 mt-8 font-medium text-slate-800">Waste made while producing one piece</h3>
      <div className="space-y-3">
        {inputs.waste.map(x => <Row key={x.id} disabled={!editable} onDelete={() => set(i => ({
        ...i,
        waste: i.waste.filter(y => y.id !== x.id)
      }))}>
            <div className="w-64"><Field label="What happens to it"><Select disabled={!editable} value={x.waste_key} onChange={e => set(i => ({
              ...i,
              waste: i.waste.map(y => y.id === x.id ? {
                ...y,
                waste_key: e.target.value
              } : y)
            }))}><option value="">- choose -</option>{cat.waste.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}</Select></Field></div>
            <div className="w-32"><Field label="Weight (kg)"><Input disabled={!editable} type="number" min="0" step="any" value={x.mass_kg} onChange={e => set(i => ({
              ...i,
              waste: i.waste.map(y => y.id === x.id ? {
                ...y,
                mass_kg: e.target.value === "" ? "" : Number(e.target.value)
              } : y)
            }))} /></Field></div>
          </Row>)}
      </div>
      {editable && <Button className="mt-2" variant="outline" onClick={() => set(i => ({
      ...i,
      waste: [...i.waste, {
        id: uid(),
        waste_key: "",
        mass_kg: ""
      }]
    }))}><Plus size={16} />Add waste</Button>}
    </>;
}