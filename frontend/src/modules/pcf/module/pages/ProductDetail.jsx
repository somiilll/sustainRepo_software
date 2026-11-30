import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Boxes, CalendarDays, CheckCircle2, ChevronDown, Copy, Download, Factory, FileJson, FileSpreadsheet, FileText, Flame, History, MapPin, Pencil, Plus, Recycle, RotateCcw, Save, ShieldCheck, Sparkles, Trash2, Truck, Upload, Weight, Zap } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { api, fmt } from "../api";
import { Badge, ChartCard, Drawer, Empty, ErrorNote, Field, FormSection, KpiCard, Loading, Modal, Trace, statusTone, useToast } from "../../ui";
import { BoundaryBadge, DqrBadge, PriorityBadge, QualityBadge, STAGE, STAGE_ORDER, unitLabel } from "../shared";
import { BomUploadModal, ComponentModal, DistributionModal, EolModal, ResourceModal } from "../components/LineForms";
import { InsightsDrawer } from "../components/Insights";
const TABS = [{
  v: "components",
  label: "Composition",
  icon: <Boxes size={15} />
}, {
  v: "manufacturing",
  label: "Manufacturing",
  icon: <Factory size={15} />
}, {
  v: "distribution",
  label: "Distribution",
  icon: <Truck size={15} />,
  grave: true
}, {
  v: "use",
  label: "Use phase",
  icon: <Zap size={15} />,
  grave: true
}, {
  v: "eol",
  label: "End of life",
  icon: <Recycle size={15} />,
  grave: true
}, {
  v: "quality",
  label: "Data quality",
  icon: <ShieldCheck size={15} />
}, {
  v: "history",
  label: "Versions",
  icon: <History size={15} />
}];
export default function ProductDetail() {
  const {
    id = ""
  } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "components";
  const setTab = t => setSp({
    tab: t
  }, {
    replace: true
  });
  const q = useQuery({
    queryKey: ["product", id],
    queryFn: () => api.get(`/products/${id}`)
  });
  const [modal, setModal] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [exp, setExp] = useState(false);
  const [insights, setInsights] = useState(false);
  const {
    toast,
    node
  } = useToast();
  const dup = useMutation({
    mutationFn: () => api.post(`/products/${id}/duplicate`),
    onSuccess: p => {
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      nav(`/pcf-studio/products/${p.id}`);
    }
  });
  const del = useMutation({
    mutationFn: () => api.del(`/products/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      nav("/pcf-studio/products");
    }
  });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <div className="p-6"><ErrorNote error={q.error ?? "Not found"} /></div>;
  const p = q.data;
  const r = p.results;
  const u = unitLabel(p.declared_unit);
  const grave = p.boundary === "cradle-to-grave";
  const inStages = r.stages.filter(s => s.in_boundary);
  const download = (fmt_, label) => {
    setExp(false);
    api.download(`/products/${id}/export.${fmt_}`, `PCF_${(p.sku || p.name).replace(/[^\w-]+/g, "_")}_${p.reference_year}${fmt_ === "json" ? "_PACT" : ""}.${fmt_}`).then(() => toast(`${label} downloaded`)).catch(e => toast(String(e.message)));
  };
  const open = (section, lid) => setDrawer({
    section,
    id: lid
  });
  const lineOf = (section, lid) => p[section].find(l => l.id === lid);
  const resOf = (section, lid) => r.lines.find(l => l.section === section && l.id === lid);
  const edit = (section, line) => {
    setDrawer(null);
    setModal({
      kind: section,
      line
    });
  };
  return <div>
      {node}
      {/* header */}
      <div className="-mx-4 border-b border-line bg-white px-6 pb-5 pt-4 lg:-mx-5 lg:-mt-4 lg:px-8">
        <Link to="/pcf-studio/products" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink"><ArrowLeft size={14} /> Back to products</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[28px] font-semibold leading-tight text-[#0f2e22]">{p.name}</h1>
              <Badge tone={statusTone(p.status === "In review" ? "pending" : p.status)}>{p.status}</Badge>
              <BoundaryBadge b={p.boundary} />
              {!!p.version_no && <Badge tone="gray">v{p.version_no}</Badge>}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-ink-soft">
              {p.sku && <span>SKU <b className="text-ink">{p.sku}</b></span>}
              <span className="inline-flex items-center gap-1.5"><Factory size={13} /> {p.facility?.name ?? "No facility"}</span>
              <span className="inline-flex items-center gap-1.5"><MapPin size={13} /> {p.manufacturing_location || "–"}</span>
              <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} /> Reference year {p.reference_year}</span>
              <span>Declared unit <b className="text-ink">1 {p.declared_unit === "kg" ? "kg" : "piece"}</b></span>
              {p.verifier && <span className="inline-flex items-center gap-1.5 text-green-700"><ShieldCheck size={13} /> {p.verifier}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn relative rounded-full border border-violet-200 bg-gradient-to-r from-violet-50 to-emerald-50 text-violet-700 hover:from-violet-100 hover:to-emerald-100" onClick={() => setInsights(true)}>
              <Sparkles size={15} /> AI Insights
              {r.warnings.length > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-semibold text-white">{r.warnings.length}</span>}
            </button>
            <button className="btn-outline" onClick={() => setModal({
            kind: "header"
          })}><Pencil size={14} /> Edit details</button>
            <button className="btn-outline" onClick={() => setModal({
            kind: "version"
          })}><Save size={14} /> Save version</button>
            <div className="relative">
              <button className="btn-outline" onClick={() => setExp(!exp)}><Download size={14} /> Export & share <ChevronDown size={14} /></button>
              {exp && <div className="absolute right-0 z-30 mt-1 w-72 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
                  {[["pdf", "PCF report (PDF)", "ISO 14067 summary, inventory and sources", <FileText size={15} />], ["xlsx", "Inventory workbook (XLSX)", "Every line, factor and calculation", <FileSpreadsheet size={15} />], ["json", "PACT Pathfinder (JSON)", "Cradle-to-gate footprint for customers", <FileJson size={15} />]].map(([f, l, d, ic]) => <button key={f} onClick={() => download(f, l)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-gray-50">
                      <span className="mt-0.5 text-brand">{ic}</span><span><span className="block text-sm font-medium">{l}</span><span className="block text-xs text-ink-soft">{d}</span></span>
                    </button>)}
                </div>}
            </div>
            <button className="btn-ghost" title="Duplicate" onClick={() => dup.mutate()}><Copy size={15} /></button>
            <button className="btn-ghost text-red-600" title="Delete" onClick={() => confirm(`Delete ${p.name}? This cannot be undone.`) && del.mutate()}><Trash2 size={15} /></button>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-6">
        {/* KPIs */}
        <div className="grid grid-cols-2 gap-5 xl:grid-cols-4">
          <KpiCard label="Carbon intensity" value={fmt.kg(r.intensity_per_kg)} unit="kgCO₂e/kg" icon={<Flame size={18} />} accent="orange" delta={`Footprint per kg of product (${fmt.kg(r.unit_weight_kg)} kg)`} />
          <KpiCard label="Product weight" value={fmt.kg(r.unit_weight_kg)} unit="kg" icon={<Weight size={18} />} accent="slate" delta={`Bill of materials: ${fmt.kg(r.component_mass_kg)} kg excl. packaging`} />
          <KpiCard label="Primary data share" value={fmt.pct(r.primary_data_share, 0)} icon={<CheckCircle2 size={18} />} accent="blue" bar={r.primary_data_share} delta="Share of cradle-to-gate emissions from supplier or site data" />
          <KpiCard label="Data quality rating" value={r.dqr ? r.dqr.overall.toFixed(2) : "–"} unit={r.dqr?.rating} icon={<ShieldCheck size={18} />} accent="teal" delta={r.dqr ? <DqrSplit dqr={r.dqr} /> : "Add data to rate"} />
        </div>

        <div className="grid items-stretch gap-5 xl:grid-cols-3">
          <ChartCard title="Impact breakdown" subtitle={`kgCO₂e per ${u} by life-cycle stage`} accent="purple" className="h-full xl:col-span-2">
            <div className="grid items-center gap-6 md:grid-cols-[210px_1fr]">
            <div className="relative mx-auto h-[210px] w-[210px]">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={inStages.filter(s => s.co2e > 0)} dataKey="co2e" nameKey="label" innerRadius={68} outerRadius={98} paddingAngle={inStages.filter(s => s.co2e > 0).length > 1 ? 1.5 : 0} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
                    {inStages.filter(s => s.co2e > 0).map(s => <Cell key={s.key} fill={STAGE[s.key].color} />)}
                  </Pie>
                  <Tooltip formatter={(v, n) => [`${fmt.kg(v)} kgCO₂e`, n]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="kpi-label text-[10px]">Total</span>
                <span className="text-[22px] font-semibold leading-tight tabular-nums">{fmt.kg(r.total)}</span>
                <span className="text-xs text-ink-soft">kgCO₂e / {u}</span>
                {grave && <span className="mt-1 text-[10px] text-ink-soft">Gate: {fmt.kg(r.gate_total)}</span>}
              </div>
            </div>
            <div className="space-y-3">
              {STAGE_ORDER.map(k => r.stages.find(s => s.key === k)).filter(s => s.in_boundary).map(s => <div key={s.key}>
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-2 font-medium"><span style={{
                      color: STAGE[s.key].color
                    }}>{STAGE[s.key].icon}</span>{s.label}</span>
                    <span className="tabular-nums"><b>{fmt.kg(s.co2e)}</b> <span className="text-ink-soft">kgCO₂e</span> <span className="ml-2 inline-block w-12 text-right text-ink-soft">{fmt.pct(s.share)}</span></span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full" style={{
                    width: `${Math.max(0.5, s.share * 100)}%`,
                    background: STAGE[s.key].color
                  }} /></div>
                </div>)}
            </div>
            </div>
            {!grave && <p className="mt-4 text-xs text-ink-soft">Distribution, use phase and end of life are outside a cradle-to-gate boundary. Switch to cradle-to-grave in Edit details to include them.</p>}
          </ChartCard>
          <ChartCard title="Hotspots" subtitle="Largest contributors – focus primary data collection here" accent="red" className="h-full">
            <div className="space-y-2">
              {r.hotspots.map((h, i) => <button key={h.id} onClick={() => open(h.section, h.id)} className="flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-left text-[13px] hover:bg-gray-50">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-50 text-xs font-semibold text-red-600">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{h.name}</span>
                  <span className="tabular-nums font-semibold">{fmt.pct(h.share, h.share < 0.1 ? 1 : 0)}</span>
                </button>)}
              {!r.hotspots.length && <p className="text-sm text-ink-soft">No emissions yet.</p>}
            </div>
          </ChartCard>
        </div>

        {/* tabs */}
        <div className="mb-5 flex w-fit flex-wrap rounded-full border border-line bg-white p-1">
          {TABS.map(t => <button key={t.v} onClick={() => setTab(t.v)} className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm ${tab === t.v ? "bg-brand text-white" : t.grave && !grave ? "text-gray-400 hover:bg-gray-50" : "text-ink hover:bg-gray-50"}`}>
              {t.icon} {t.label} {t.v in p && <span className={`ml-0.5 text-xs ${tab === t.v ? "text-white/80" : "text-ink-soft"}`}>{p[t.v].length}</span>}
            </button>)}
        </div>

        {tab === "components" && <SectionTable p={p} section="components" title="Product composition" subtitle="Materials and components in one declared unit, with inbound transport" actions={<><button className="btn-outline" onClick={() => setModal({
          kind: "bom"
        })}><Upload size={14} /> Upload BOM</button>
              <button className="btn-primary" onClick={() => setModal({
          kind: "components"
        })}><Plus size={15} /> Add component</button></>} cols={["Component", "Type", "Priority", "Weight", "Origin", "Emission factor", "Transport", "kgCO₂e", "Share"]} row={(l, x) => [<span className="font-semibold">{l.name}{x?.warnings.length ? <AlertTriangle size={13} className="ml-1.5 inline text-amber-500" /> : null}</span>, <Badge tone={l.type === "packaging" ? "amber" : "gray"}>{l.type === "packaging" ? "Packaging" : l.type === "material" ? "Material" : "Component"}</Badge>, x && <PriorityBadge p={x.priority} />, <span className="tabular-nums">{fmt.kg(x?.net_mass_kg)} kg{l.waste_pct ? <span className="text-xs text-ink-soft"> +{l.waste_pct}%</span> : null}</span>, <span className="text-[13px]">{l.origin || "–"}</span>, <span className="flex max-w-[260px] items-center gap-1.5"><span className="truncate text-[13px]" title={x?.ef?.name}>{x?.ef?.name ?? "–"}</span><QualityBadge q={x?.ef?.quality} /></span>, <span className="text-[13px] text-ink-soft">{l.transport_mode === "none" ? "–" : (x?.transport_legs ?? []).map(t => t.mode).join(" + ")}{x?.transport_estimated ? " (est.)" : ""}</span>, <b className="tabular-nums">{fmt.kg(x?.co2e)}</b>, <span className="tabular-nums text-ink-soft">{fmt.pct(x?.share)}</span>]} onOpen={lid => open("components", lid)} empty="Add components one by one or upload a bill of materials (CSV)." />}
        {tab === "manufacturing" && <SectionTable p={p} section="manufacturing" title="Manufacturing resources" subtitle="Energy, fuels, process emissions, water and waste at the site, per declared unit" actions={<button className="btn-primary" onClick={() => setModal({
        kind: "manufacturing"
      })}><Plus size={15} /> Add resource</button>} cols={["Resource", "Type", "Amount", "Basis", "Emission factor", "kgCO₂e", "Share"]} row={(l, x) => [<span className="font-semibold">{l.name}</span>, <Badge tone="gray">{l.kind}</Badge>, <span className="tabular-nums">{fmt.n(l.amount, l.amount >= 100 ? 0 : 2)} {l.unit}</span>, <span className="text-[13px]">{l.basis === "per_period" ? `site/yr × ${l.allocation_pct ?? 100}%` : "per unit"}</span>, <span className="flex max-w-[240px] items-center gap-1.5"><span className="truncate text-[13px]">{x?.ef?.name ?? "–"}</span><QualityBadge q={x?.ef?.quality} /></span>, <b className="tabular-nums">{fmt.kg(x?.co2e)}</b>, <span className="tabular-nums text-ink-soft">{fmt.pct(x?.share)}</span>]} onOpen={lid => open("manufacturing", lid)} empty="Add the electricity, fuels, water and waste used to make one unit – or site totals with an allocation share." />}
        {tab === "distribution" && <SectionTable p={p} section="distribution" title="Distribution" subtitle="Transport from the factory gate to the customer" disabled={!grave} actions={<button className="btn-primary" onClick={() => setModal({
        kind: "distribution"
      })}><Plus size={15} /> Add leg</button>} cols={["Leg", "Mode", "Distance", "Factor", "kgCO₂e", "Share"]} row={(l, x) => [<span className="font-semibold">{l.name}</span>, l.mode, `${fmt.n(l.distance_km, 0)} km`, <span className="text-[13px]">{x?.ef?.name}</span>, <b className="tabular-nums">{fmt.kg(x?.co2e)}</b>, <span className="tabular-nums text-ink-soft">{fmt.pct(x?.share)}</span>]} onOpen={lid => open("distribution", lid)} empty="Add transport legs to the customer or distribution centre." />}
        {tab === "use" && <SectionTable p={p} section="use" title="Use phase" subtitle={`Energy and consumables over ${p.lifetime_years ?? "the"} year lifetime`} disabled={!grave} actions={<button className="btn-primary" onClick={() => setModal({
        kind: "use"
      })}><Plus size={15} /> Add input</button>} cols={["Input", "Type", "Amount", "Factor", "kgCO₂e", "Share"]} row={(l, x) => [<span className="font-semibold">{l.name}</span>, <Badge tone="gray">{l.kind}</Badge>, <span className="tabular-nums">{fmt.n(l.amount, 1)} {l.unit}{l.basis === "per_year" ? ` /yr × ${l.lifetime_years ?? p.lifetime_years ?? 1}` : ""}</span>, <span className="text-[13px]">{x?.ef?.name}</span>, <b className="tabular-nums">{fmt.kg(x?.co2e)}</b>, <span className="tabular-nums text-ink-soft">{fmt.pct(x?.share)}</span>]} onOpen={lid => open("use", lid)} empty="Add electricity or consumables used by the product during its life." />}
        {tab === "eol" && <EolTab p={p} disabled={!grave} onAdd={() => setModal({
        kind: "eol"
      })} onOpen={lid => open("eol", lid)} />}
        {tab === "quality" && <QualityTab p={p} onOpen={open} />}
        {tab === "history" && <HistoryTab p={p} onSave={() => setModal({
        kind: "version"
      })} />}
      </div>

      {drawer && (() => {
      const l = lineOf(drawer.section, drawer.id);
      const x = resOf(drawer.section, drawer.id);
      if (!l || !x) return null;
      return <LineDrawer p={p} l={l} x={x} onClose={() => setDrawer(null)} onEdit={() => edit(drawer.section, l)} />;
    })()}
      {modal?.kind === "components" && <ComponentModal product={p} line={modal.line} onClose={() => setModal(null)} />}
      {(modal?.kind === "manufacturing" || modal?.kind === "use") && <ResourceModal product={p} section={modal.kind} line={modal.line} onClose={() => setModal(null)} />}
      {modal?.kind === "distribution" && <DistributionModal product={p} line={modal.line} onClose={() => setModal(null)} />}
      {modal?.kind === "eol" && <EolModal product={p} line={modal.line} onClose={() => setModal(null)} />}
      {insights && <InsightsDrawer p={p} onClose={() => setInsights(false)} onOpen={(sec, lid) => {
      setInsights(false);
      open(sec, lid);
    }} />}
      {modal?.kind === "bom" && <BomUploadModal product={p} onClose={() => setModal(null)} />}
      {modal?.kind === "header" && <HeaderModal p={p} onClose={() => setModal(null)} />}
      {modal?.kind === "version" && <VersionModal p={p} onClose={() => setModal(null)} onSaved={() => {
      toast("Version saved");
      setTab("history");
    }} />}
    </div>;
}
function SectionTable({
  p,
  section,
  title,
  subtitle,
  actions,
  cols,
  row,
  onOpen,
  empty,
  disabled
}) {
  const lines = p[section];
  const res = new Map(p.results.lines.filter(l => l.section === section).map(l => [l.id, l]));
  return <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div><h3 className="text-[17px] font-medium">{title}</h3><p className="text-sm text-ink-soft">{subtitle}</p></div>
        <div className="flex gap-2">{actions}</div>
      </div>
      {disabled && <div className="border-b border-amber-100 bg-amber-50 px-5 py-2 text-[13px] text-amber-800">Outside the cradle-to-gate boundary – these lines are kept but not counted. Change the boundary in Edit details.</div>}
      {!lines.length ? <Empty icon={<Boxes size={20} />} title="Nothing here yet" body={empty} /> : <div className="overflow-x-auto">
          <table className={`w-full ${disabled ? "opacity-60" : ""}`}>
            <thead><tr>{cols.map(c => <th key={c} className="th">{c}</th>)}</tr></thead>
            <tbody>{lines.map(l => <tr key={l.id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => onOpen(l.id)}>
                {row(l, res.get(l.id)).map((c, i) => <td key={i} className="td">{c}</td>)}
              </tr>)}</tbody>
          </table>
        </div>}
    </div>;
}
function EolTab({
  p,
  disabled,
  onAdd,
  onOpen
}) {
  const qc = useQueryClient();
  const auto = useMutation({
    mutationFn: () => api.post(`/products/${p.id}/eol/auto`),
    onSuccess: x => {
      qc.setQueryData(["product", p.id], x);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
    }
  });
  return <SectionTable p={p} section="eol" title="End of life" subtitle="Treatment of the product and packaging after use (cut-off approach)" disabled={disabled} actions={<><button className="btn-outline" onClick={() => auto.mutate()} disabled={auto.isPending}><Sparkles size={14} /> {p.eol.length ? "Regenerate from BOM" : "Generate from BOM"}</button>
        <button className="btn-primary" onClick={onAdd}><Plus size={15} /> Add treatment</button></>} cols={["Fraction", "Material", "Treatment", "Mass", "Factor", "kgCO₂e", "Share"]} row={(l, x) => [<span className="font-semibold">{l.name}{l.auto && <Badge tone="gray" tiny>auto</Badge>}</span>, l.material_class, l.treatment, `${fmt.kg(l.mass_kg)} kg`, <span className="text-[13px]">{x?.ef?.name}</span>, <b className="tabular-nums">{fmt.kg(x?.co2e)}</b>, <span className="tabular-nums text-ink-soft">{fmt.pct(x?.share)}</span>]} onOpen={onOpen} empty="Generate a default scenario from the bill of materials (shares by material class, editable in Methodology)." />;
}
function LineDrawer({
  p,
  l,
  x,
  onClose,
  onEdit
}) {
  const tot = x.parts.reduce((a, s) => a + s.co2e, 0);
  const colors = ["#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#ef4444"];
  return <Drawer title={<span className="flex items-center gap-2"><Badge tone="purple">{{
        components: "Component",
        manufacturing: "Manufacturing",
        distribution: "Distribution",
        use: "Use phase",
        eol: "End of life"
      }[x.section]}</Badge> {l.name}</span>} onClose={onClose}>
      <div className="mb-5 flex justify-end"><button className="btn-primary" onClick={onEdit}><Pencil size={14} /> Edit details</button></div>
      <dl className="mb-5 grid grid-cols-3 gap-4 text-[13px]">
        {x.section === "components" && <>
          <div><dt className="text-ink-soft">Origin</dt><dd>{l.origin || "–"}</dd></div>
          <div><dt className="text-ink-soft">Net / gross mass</dt><dd>{fmt.kg(x.net_mass_kg)} / {fmt.kg(x.gross_mass_kg)} kg</dd></div>
          <div><dt className="text-ink-soft">Transport</dt><dd>{(x.transport_legs ?? []).map(t => `${t.mode} ${fmt.n(t.distance_km, 0)} km`).join(", ") || "–"}{x.transport_estimated && " (estimated)"}</dd></div>
        </>}
        {x.kwh !== undefined && <>
          <div><dt className="text-ink-soft">Electricity per unit</dt><dd>{fmt.n(x.kwh, 3)} kWh</dd></div>
          <div><dt className="text-ink-soft">T&D loss</dt><dd>{fmt.pct(x.td_loss)}</dd></div>
          <div><dt className="text-ink-soft">Contract factor</dt><dd>{l.contract_ef ?? "–"}</dd></div>
        </>}
        <div><dt className="text-ink-soft">Priority</dt><dd><PriorityBadge p={x.priority} /></dd></div>
        <div><dt className="text-ink-soft">Data</dt><dd>{x.primary ? <Badge tone="green">Primary</Badge> : <Badge tone="gray">Secondary</Badge>}</dd></div>
        <div><dt className="text-ink-soft">DQR (Te/Ge/Ti)</dt><dd>{x.dq ? `${x.dq.te} / ${x.dq.ge} / ${x.dq.ti}` : "–"}</dd></div>
      </dl>
      <div className="border-t border-line pt-4">
        <div className="kpi-label">Total emissions</div>
        <div className="mt-1 text-[30px] font-semibold text-brand tabular-nums">{fmt.kg(x.co2e)} <span className="text-base font-normal text-ink-soft">kgCO₂e {x.excluded && "(outside boundary)"}</span></div>
        <div className="mt-1 text-xs text-ink-soft">{fmt.pct(x.share)} of the product footprint</div>
      </div>
      {x.parts.length > 0 && <div className="mt-5">
          <div className="mb-2 text-sm font-semibold">Breakdown</div>
          <div className="flex h-3 overflow-hidden rounded-full bg-gray-100">{x.parts.map((s, i) => tot > 0 && <span key={i} style={{
          width: `${s.co2e / tot * 100}%`,
          background: colors[i % 5]
        }} />)}</div>
          <div className="mt-3 space-y-1.5">{x.parts.map((s, i) => <div key={i} className="flex items-center justify-between text-[13px]"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{
              background: colors[i % 5]
            }} />{s.label}</span>
              <span className="tabular-nums">{fmt.kg(s.co2e)} kgCO₂e</span></div>)}</div>
        </div>}
      {(x.biogenic_removal > 0 || x.biogenic_emission > 0) && <div className="mt-4 rounded-lg bg-lime-50 px-3 py-2 text-[13px] text-lime-800">Biogenic (reported separately): removals {fmt.kg(x.biogenic_removal)} kgCO₂ · emissions {fmt.kg(x.biogenic_emission)} kgCO₂</div>}
      {x.warnings.map(w => <div key={w} className="mt-3 flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{w}</div>)}
      <div className="mt-5"><div className="mb-2 text-sm font-semibold">Calculation</div><Trace steps={x.trace} /></div>
      {x.ef && <div className="mt-5 rounded-xl border border-line p-4 text-[13px]">
          <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">Emission factor</span><QualityBadge q={x.ef.quality} /></div>
          <div className="font-medium text-brand">{x.ef.name}</div>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            <div><dt className="text-ink-soft">Value</dt><dd className="tabular-nums">{x.ef.co2e?.toLocaleString("en-GB", {
              maximumFractionDigits: 5
            })} /{x.ef.unit}</dd></div>
            <div><dt className="text-ink-soft">Region</dt><dd>{x.ef.region || "–"}</dd></div>
            <div><dt className="text-ink-soft">Year</dt><dd>{x.ef.year ?? "–"}</dd></div>
          </dl>
          <div className="mt-3 text-xs text-ink-soft">{x.ef.source}</div>
        </div>}
    </Drawer>;
}
function QualityTab({
  p,
  onOpen
}) {
  const r = p.results;
  const rows = [...r.lines].filter(l => !l.excluded).sort((a, b) => b.co2e - a.co2e);
  const score = v => <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${v === 1 ? "bg-mint text-green-700" : v === 2 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>{v}</span>;
  return <div className="card">
      <div className="border-b border-line px-5 py-4">
        <h3 className="text-[17px] font-medium">Data quality</h3>
        <p className="text-sm text-ink-soft">PACT data quality ratings per line (1 = best, 3 = worst): technological (primary or published factor), geographical (factor matches the origin) and temporal (factor age vs {p.reference_year}). Overall = emission-weighted.</p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm"><DqrBadge dqr={r.dqr} /><Badge tone="blue">Primary data share {fmt.pct(r.primary_data_share, 0)}</Badge></div>
      </div>
      <div className="overflow-x-auto"><table className="w-full">
        <thead><tr>{["Line", "Section", "kgCO₂e", "Share", "Data", "Factor quality", "TeR", "GeR", "TiR", "Score"].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{rows.map(l => <tr key={l.section + l.id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => onOpen(l.section, l.id)}>
            <td className="td font-medium">{l.name}</td><td className="td text-[13px]">{l.section}</td><td className="td tabular-nums">{fmt.kg(l.co2e)}</td><td className="td tabular-nums">{fmt.pct(l.share)}</td>
            <td className="td">{l.primary ? <Badge tone="green">Primary</Badge> : <Badge tone="gray">Secondary</Badge>}</td><td className="td"><QualityBadge q={l.ef?.quality} /></td>
            <td className="td">{l.dq && score(l.dq.te)}</td><td className="td">{l.dq && score(l.dq.ge)}</td><td className="td">{l.dq && score(l.dq.ti)}</td><td className="td font-semibold tabular-nums">{l.dq?.score.toFixed(2)}</td>
          </tr>)}</tbody>
      </table></div>
    </div>;
}
function HistoryTab({
  p,
  onSave
}) {
  const qc = useQueryClient();
  const v = useQuery({
    queryKey: ["versions", p.id],
    queryFn: () => api.get(`/products/${p.id}/versions`)
  });
  const audit = useQuery({
    queryKey: ["audit", p.id, p.updated_at],
    queryFn: () => api.get(`/products/${p.id}/audit`)
  });
  const restore = useMutation({
    mutationFn: vid => api.post(`/products/${p.id}/versions/${vid}/restore`),
    onSuccess: x => {
      qc.setQueryData(["product", p.id], x);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
    }
  });
  return <div className="grid gap-5 xl:grid-cols-3">
      <div className="card xl:col-span-2">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div><h3 className="text-[17px] font-medium">Saved versions</h3><p className="text-sm text-ink-soft">Frozen snapshots – share a version with a customer or verifier and keep working on the draft.</p></div>
          <button className="btn-primary" onClick={onSave}><Save size={14} /> Save version</button>
        </div>
        {!v.data?.length ? <Empty icon={<History size={20} />} title="No versions yet" body="Save a version when the footprint is ready for review or sharing." /> : <table className="w-full"><thead><tr>{["Version", "Label", "PCF", "DQR", "Status", "Saved", ""].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{v.data.map(x => <tr key={x.id}><td className="td font-semibold">v{x.version_no}</td><td className="td">{x.label}</td>
                <td className="td tabular-nums">{fmt.kg(x.summary.total)} kgCO₂e</td><td className="td"><DqrBadge dqr={x.summary.dqr} /></td>
                <td className="td"><Badge tone={statusTone(x.status)}>{x.status}</Badge></td><td className="td text-xs text-ink-soft">{fmt.dateTime(x.created_at)} · {x.created_by}</td>
                <td className="td"><button className="btn-ghost" onClick={() => confirm(`Restore v${x.version_no}? Current unsaved changes are overwritten.`) && restore.mutate(x.id)}><RotateCcw size={14} /> Restore</button></td></tr>)}</tbody></table>}
      </div>
      <div className="card p-5">
        <h3 className="mb-3 text-[15px] font-semibold">Change log</h3>
        <ul className="max-h-80 space-y-2 overflow-y-auto text-[13px]">
          {audit.data?.map((a, i) => <li key={i} className="flex justify-between gap-3"><span><b>{a.action}</b> by {a.user}</span><span className="shrink-0 text-xs text-ink-soft">{fmt.dateTime(a.at)}</span></li>)}
        </ul>
      </div>
    </div>;
}
function HeaderModal({
  p,
  onClose
}) {
  const qc = useQueryClient();
  const fac = useQuery({
    queryKey: ["facilities"],
    queryFn: () => api.get("/platform/facilities")
  });
  const [f, setF] = useState({
    ...p
  });
  const set = k => e => setF({
    ...f,
    [k]: e.target.value
  });
  const m = useMutation({
    mutationFn: () => api.put(`/products/${p.id}`, Object.fromEntries(["name", "sku", "category", "description", "facility_id", "manufacturing_location", "reference_year", "declared_unit", "unit_weight_kg", "boundary", "production_volume", "lifetime_years", "use_location", "status", "verifier", "pcr", "allocation_method", "cpc_code"].map(k => [k, f[k] === "" ? null : f[k]]))),
    onSuccess: x => {
      qc.setQueryData(["product", p.id], x);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      onClose();
    }
  });
  return <Modal title="Edit product details" onClose={onClose}>
      <FormSection title="Product" subtitle="Identification and manufacturing site.">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2"><Field label="Name" required><input className="input" value={f.name ?? ""} onChange={set("name")} /></Field></div>
          <Field label="SKU"><input className="input" value={f.sku ?? ""} onChange={set("sku")} /></Field>
          <Field label="Facility"><select className="input" value={f.facility_id ?? ""} onChange={set("facility_id")}><option value="">–</option>{fac.data?.map(d => <option key={d.id} value={d.id}>{d.name} ({d.country})</option>)}</select></Field>
          <Field label="Manufacturing location"><input className="input" value={f.manufacturing_location ?? ""} onChange={set("manufacturing_location")} /></Field>
          <Field label="Category"><input className="input" value={f.category ?? ""} onChange={set("category")} /></Field>
          <Field label="CPC code" hint="UN Central Product Classification, used in PACT"><input className="input" value={f.cpc_code ?? ""} onChange={set("cpc_code")} /></Field>
          <div className="col-span-2"><Field label="Description"><input className="input" value={f.description ?? ""} onChange={set("description")} /></Field></div>
        </div>
      </FormSection>
      <FormSection title="Scope & method" subtitle="ISO 14067 goal and scope.">
        <div className="grid grid-cols-4 gap-4">
          <Field label="System boundary"><select className="input" value={f.boundary} onChange={set("boundary")}><option value="cradle-to-gate">Cradle-to-gate</option><option value="cradle-to-grave">Cradle-to-grave</option></select></Field>
          <Field label="Declared unit"><select className="input" value={f.declared_unit} onChange={set("declared_unit")}><option value="piece">1 piece</option><option value="kg">1 kg</option></select></Field>
          <Field label="Product weight (kg)"><input className="input" type="number" step="any" value={f.unit_weight_kg ?? ""} onChange={set("unit_weight_kg")} disabled={f.declared_unit === "kg"} /></Field>
          <Field label="Reference year"><input className="input" type="number" value={f.reference_year} onChange={set("reference_year")} /></Field>
          <Field label="Production volume / yr"><input className="input" type="number" value={f.production_volume ?? ""} onChange={set("production_volume")} /></Field>
          <Field label="Lifetime (years)"><input className="input" type="number" step="any" value={f.lifetime_years ?? ""} onChange={set("lifetime_years")} /></Field>
          <Field label="Use location"><input className="input" value={f.use_location ?? ""} onChange={set("use_location")} placeholder="Country of use" /></Field>
          <Field label="Allocation method"><input className="input" value={f.allocation_method ?? ""} onChange={set("allocation_method")} /></Field>
          <div className="col-span-2"><Field label="Product category rules (PCR)"><input className="input" value={f.pcr ?? ""} onChange={set("pcr")} placeholder="e.g. EPD International PCR 2019:14" /></Field></div>
        </div>
      </FormSection>
      <FormSection title="Status" subtitle="Workflow and verification.">
        <div className="grid grid-cols-3 gap-4">
          <Field label="Status"><select className="input" value={f.status} onChange={set("status")}>{["Draft", "In review", "Verified", "Archived"].map(s => <option key={s}>{s}</option>)}</select></Field>
          <div className="col-span-2"><Field label="Verifier / reviewer"><input className="input" value={f.verifier ?? ""} onChange={set("verifier")} /></Field></div>
        </div>
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}>Save</button></div>
    </Modal>;
}
function VersionModal({
  p,
  onClose,
  onSaved
}) {
  const qc = useQueryClient();
  const [label, setLabel] = useState("");
  const m = useMutation({
    mutationFn: () => api.post(`/products/${p.id}/versions`, {
      label
    }),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["versions", p.id]
      });
      qc.invalidateQueries({
        queryKey: ["product", p.id]
      });
      onSaved();
      onClose();
    }
  });
  return <Modal title="Save version" onClose={onClose} wide={false}>
      <FormSection title={`Version ${(p.version_no ?? 0) + 1}`} subtitle={`Freezes the current inputs and result (${fmt.kg(p.results.total)} kgCO₂e per ${unitLabel(p.declared_unit)}).`}>
        <Field label="Label"><input className="input" value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Sent to customer for FY26 tender" /></Field>
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}>Save version</button></div>
    </Modal>;
}

/** Data quality dimensions in plain words: which need work, which are good (1 best – 3 worst). */
function DqrSplit({
  dqr
}) {
  const dims = [["Technology", dqr.te], ["Geography", dqr.ge], ["Time", dqr.ti]];
  const weak = dims.filter(([, v]) => v > 1.5).sort((a, b) => b[1] - a[1]).map(([n]) => n);
  const good = dims.filter(([, v]) => v <= 1.5).map(([n]) => n);
  return <span className="flex flex-col gap-0.5">
      {weak.length > 0 && <span><span className="font-medium text-amber-700">Needs work:</span> {weak.join(", ")}</span>}
      {good.length > 0 && <span><span className="font-medium text-green-700">Good:</span> {good.join(", ")}</span>}
    </span>;
}