import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, Calculator, Check, Database, FileSpreadsheet, FileText, Handshake, Loader2, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Trophy } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { downloadFile, peersApi, useAuthedImage } from "../api";
import { UploadModal, currentFy as getCurrentFy, fyOptions } from "../components/UploadModal";
import { RadarCard } from "../components/RadarCard";
import { ModePicker } from "../components/ModePicker";
import { CreditsBadge } from "../components/CreditsBadge";
import { ModulePageHeader } from "../../../../components/ModulePageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../../components/ui/select";
import { getMode } from "../lib/mode";
import { BriefingCard } from "../components/BriefingCard";
import { NameTick } from "../components/NameTick";
import { OWN_COLOUR, PEER_COLOURS } from "../lib/palette";
import { ChartCard, Drawer, Empty, ErrorNote, Field, Loading, Modal, Segmented, useToast } from "../../ui";
const DOT = { verified: "bg-green-500", confirmed: "bg-blue-500", check: "bg-amber-500", missing: "bg-gray-300" };
const STATUS_TEXT = {
    verified: "Verified: read from the report and matched to the page", confirmed: "Confirmed by a person",
    check: "Needs review before it is used", missing: "Not found in the report",
};
const ACCENTS = ["green", "blue", "purple", "amber", "teal", "indigo", "orange", "slate"];
export function num(v) {
    if (v === null || v === undefined || Number.isNaN(v))
        return "–";
    const a = Math.abs(v);
    return v.toLocaleString("en-IN", { maximumFractionDigits: a >= 1000 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3 });
}
/** The size of a move: percent, or points for percentages. null when there is no earlier year. */
const moveOf = (c) => (c ? (c.pct ?? c.points) : null);
/** A small "up 4.2%" / "down 3 pts" mark, green when the move is an improvement for this KPI and red when it is not. */
function ChangeMark({ k, c, fy }) {
    const move = moveOf(c);
    if (move === null || !c)
        return null;
    const size = Math.abs(move);
    const text = `${size >= 100 ? Math.round(size) : size.toFixed(1)}${c.pct === null ? " pts" : "%"}`;
    const tone = move === 0 || !k.better ? "text-ink-soft" : (move < 0) === (k.better === "low") ? "text-green-700" : "text-red-600";
    return (<span className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${tone}`} title={`${fy ?? "Previous year"}: ${num(c.previous)} ${k.unit}. ${move === 0 ? "No change" : move > 0 ? "Up" : "Down"} ${text}.`}>
      {move === 0 ? "=" : move > 0 ? <ArrowUp size={10}/> : <ArrowDown size={10}/>}{move === 0 ? "" : text}
    </span>);
}
export default function Peers() {
    const qc = useQueryClient();
    const { toast, node } = useToast();
    const [fy, setFy] = useState(getCurrentFy);
    const [adding, setAdding] = useState(false);
    const [picked, setPicked] = useState(null);
    const [toDelete, setToDelete] = useState(null);
    const cmp = useQuery({
        queryKey: ["compare", fy], queryFn: () => peersApi.get(`/compare?fy=${encodeURIComponent(fy)}`),
        refetchInterval: (q) => ((q.state.data?.pending.length ?? 0) > 0 ? 3000 : false),
    });
    const all = useQuery({ queryKey: ["peer-companies"], queryFn: () => peersApi.get("/companies"), refetchInterval: 5000 });
    const refresh = () => { qc.invalidateQueries({ queryKey: ["compare"] }); qc.invalidateQueries({ queryKey: ["peer-companies"] }); qc.invalidateQueries({ queryKey: ["usage"] }); };
    const rerun = useMutation({ mutationFn: (id) => peersApi.post(`/companies/${id}/extract?only_missing=true&mode=${getMode()}`), onSuccess: () => { toast("Reading the missing values again."); refresh(); } });
    const chooseBasis = useMutation({ mutationFn: ({ id, basis }) => peersApi.post(`/companies/${id}/basis`, { basis, mode: getMode() }), onSuccess: (r) => { toast(r.status === "processing" ? "Reading the report again on that basis." : "Basis kept."); refresh(); } });
    const remove = useMutation({ mutationFn: (id) => peersApi.del(`/companies/${id}`), onSuccess: () => { setToDelete(null); toast("Peer removed."); refresh(); } });
    const d = cmp.data;
    const fys = Array.from(new Set([...(d?.fys ?? []), ...fyOptions(), fy])).sort().reverse();
    const peers = (d?.companies ?? []).filter((c) => !c.own);
    const ranked = (d?.kpis ?? []).filter((k) => k.ranked);
    const failed = (all.data ?? []).filter((c) => c.fy === fy && c.status === "failed");
    const name = (id) => d?.companies.find((c) => c.id === id)?.name ?? id;
    // the drawer always shows the latest copy of the picked company
    const live = picked && d ? { kpi: picked.kpi, company: d.companies.find((c) => c.id === picked.company.id) ?? picked.company } : null;
    const [view, setView] = useState("now");
    const exportExcel = useMutation({ mutationFn: () => downloadFile(`/export.xlsx?fy=${encodeURIComponent(fy)}`, "peer-benchmarking.xlsx", "/api/peers") });
    // a change chart needs at least two companies with an earlier year, otherwise there is nothing to compare
    const trendCharts = ranked.filter((k) => k.id !== "board_women_pct" && (d?.companies ?? []).filter((c) => moveOf(c.changes?.[k.id]) !== null).length >= 2);
    const hasTrend = trendCharts.length > 0;
    const charts = ranked.filter((k) => (k.stats?.n ?? 0) >= 1 && k.id !== "board_women_pct");
    return (<div className="h-full overflow-y-auto">
      <ModulePageHeader title="Peer Benchmarking" icon={Handshake} iconClassName="border-teal-200 bg-teal-50 text-teal-700" testId="peers" aside={<>
          <CreditsBadge />
          <Select value={fy} onValueChange={setFy}>
            <SelectTrigger className="w-40 bg-white" aria-label="Financial year" data-testid="peers-fy-select"><SelectValue placeholder="Select year" /></SelectTrigger>
            <SelectContent>{fys.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
          </Select>
          <ModePicker tall />
          <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={15}/> Add peer</button>
        </>}/>
      <div className="space-y-5 pb-8 pt-7">
        <ErrorNote error={cmp.error ?? rerun.error ?? remove.error ?? exportExcel.error}/>
        {cmp.isLoading || !d ? <Loading label="Loading comparison"/> : (<>
            {d.pending.length > 0 && <Note tone="blue" icon={<Loader2 size={15} className="animate-spin"/>}>Reading {d.pending.join(", ")}. KPIs appear here when it finishes.</Note>}
            {failed.map((c) => (<Note key={c.id} tone="red" icon={<AlertTriangle size={15}/>}>
                {c.name}: {c.error} <button className="ml-2 font-semibold underline" onClick={() => rerun.mutate(c.id)}>Try again</button>
                <button className="ml-3 underline" onClick={() => setToDelete(c)}>Remove</button>
              </Note>))}
            {peers.filter((c) => c.other_basis).map((c) => { const other = c.basis === "standalone" ? "consolidated" : "standalone"; return (<Note key={c.id} tone="blue" icon={<AlertTriangle size={15}/>}>
                <span data-testid={`basis-ask-${c.id}`}>{c.name}'s report prints both consolidated and standalone figures. Figures shown are {c.basis}.</span>
                <button className="ml-3 font-semibold underline" disabled={chooseBasis.isPending} onClick={() => chooseBasis.mutate({ id: c.id, basis: c.basis })} data-testid={`basis-keep-${c.id}`}>Keep {c.basis}</button>
                <button className="ml-3 underline" disabled={chooseBasis.isPending} onClick={() => chooseBasis.mutate({ id: c.id, basis: other })} data-testid={`basis-switch-${c.id}`}>Use {other} (reads the report again)</button>
              </Note>); })}
            {!d.own_has_data && <Note tone="amber" icon={<AlertTriangle size={15}/>}>SustainRepo has no data for your company in {fy}, so peers are shown without your figures.</Note>}

            {peers.length === 0 && d.pending.length === 0 ? (<div className="card"><Empty icon={<Handshake size={22}/>} title={`No peers for ${fy} yet`} body="Upload a peer's BRSR report here. Its KPIs are read from the report and shown with the page they came from." action={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={15}/> Add peer</button>}/></div>) : (<>
                <RadarCard d={d}/>
                <BriefingCard fy={fy} peersReady={peers.some((c) => c.status === "ready")}/>

                {hasTrend && (<div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-[13px] text-ink-soft">
                      {view === "change" ? "How each company moved from its previous year. Shown only where both years exist; nothing is estimated." : "This year's figures, company by company."}
                    </div>
                    <Segmented pill value={view} onChange={setView} options={[{ value: "now", label: "This year" }, { value: "change", label: "Change from last year" }]}/>
                  </div>)}
                <div className="grid gap-4 lg:grid-cols-2">
                  {(view === "change" && hasTrend ? trendCharts : charts).map((k, i, list) => {
                    const moving = view === "change" && hasTrend;
                    const data = moving
                        ? d.companies.map((c) => ({ name: c.name, own: c.own, value: moveOf(c.changes?.[k.id]) })).filter((x) => x.value !== null)
                        : d.companies.map((c) => ({ name: c.name, own: c.own, value: k.type === "derived" ? c.derived[k.id]?.value : (["verified", "confirmed"].includes(c.values[k.id]?.status) ? c.values[k.id]?.canonical : null) }))
                            .filter((x) => x.value !== null && x.value !== undefined);
                    const last = i === list.length - 1 && list.length % 2 === 1; // an odd one out spans the row, so the grid is even
                    const points = k.unit === "%";
                    return (<ChartCard key={k.id} className={last ? "lg:col-span-2" : ""} accent={ACCENTS[i % ACCENTS.length]} title={moving ? `${k.label}: change (${points ? "points" : "%"})` : `${k.label} (${k.unit || "rate"})`} subtitle={moving
                            ? `${k.better === "low" ? "A fall is an improvement" : "A rise is an improvement"}. ${data.length} of ${d.companies.length} companies have an earlier year.`
                            : k.stats.n < 2 ? `Only ${name(k.stats.best.company_id)} has this figure so far, so there is nothing to compare it with yet. ${k.formula ?? ""}`
                            : `${k.better === "low" ? "Lower is better" : "Higher is better"}. ${k.stats.median !== null ? `Peer median ${num(k.stats.median)}. ` : ""}Best: ${name(k.stats.best.company_id)}. ${k.formula ?? ""}`}>
                        <div className="h-[250px]">
                          <ResponsiveContainer>
                            <BarChart data={data} margin={{ top: 14, right: 12, left: 4, bottom: 6 }} barCategoryGap="30%">
                              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb"/>
                              <XAxis dataKey="name" tick={<NameTick />} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} interval={0} height={46}/>
                              <YAxis tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={num} width={64}/>
                              <Tooltip formatter={(v) => moving ? [`${v > 0 ? "+" : ""}${num(v)}${points ? " points" : "%"}`, "Change from last year"] : [`${num(v)} ${k.unit}`, k.label]} cursor={{ fill: "rgba(16,185,129,.06)" }}/>
                              {moving ? <ReferenceLine y={0} stroke="#334155"/> : k.stats.n >= 2 && k.stats.median !== null && <ReferenceLine y={k.stats.median} stroke="#334155" strokeDasharray="5 4"/>}
                              <Bar dataKey="value" radius={moving ? 4 : [5, 5, 0, 0]} maxBarSize={54}>
                                {data.map((x, j) => <Cell key={j} fill={moving ? ((x.value < 0) === (k.better === "low") ? "#16a34a" : "#dc2626") : x.own ? "#14532d" : "#93c5fd"} stroke={moving && x.own ? "#14532d" : undefined} strokeWidth={moving && x.own ? 2 : 0}/>)}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] text-ink-soft">
                          {moving ? (<>
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-green-600"/> Improved</span>
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-600"/> Got worse</span>
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-brand"/> Your company (outlined)</span>
                          </>) : (<>
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand"/> Your company</span>
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue-300"/> Peers</span>
                            {k.stats.n >= 2 && <span className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-2 border-dashed border-slate-600"/> Peer median</span>}
                          </>)}
                        </div>
                      </ChartCard>);
                })}
                </div>

                <div id="kpi-table" className="card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-5">
                    <div>
                      <div className="text-[17px] font-semibold tracking-tight text-ink">All KPIs <span className="font-normal text-ink-soft">· {fy}</span></div>
                      <div className="mt-0.5 text-[12.5px] text-ink-soft">Click any value to see the page it came from, or to confirm or enter it.</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11.5px] text-ink-soft">
                      <span className="flex items-center gap-3 rounded-full bg-gray-50 px-3.5 py-1.5 ring-1 ring-inset ring-line">
                        {Object.entries({ verified: "Matched on the page", confirmed: "Confirmed by a person", check: "Needs a check", missing: "Not found" }).map(([st, t]) => (<span key={st} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${DOT[st]}`}/>{t}</span>))}
                      </span>
                      <button type="button" className="btn-outline" disabled={exportExcel.isPending} onClick={() => exportExcel.mutate()} title="The table, the change from last year, where every peer figure came from, and the method. No credits.">
                        {exportExcel.isPending ? <Loader2 size={14} className="animate-spin"/> : <FileSpreadsheet size={14}/>} Excel
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-separate border-spacing-0">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-20 min-w-[260px] border-b border-line bg-white px-6 py-4 text-left align-bottom text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">KPI</th>
                          {d.companies.map((c, ci) => {
                    const colour = c.own ? OWN_COLOUR : PEER_COLOURS[(ci - 1) % PEER_COLOURS.length];
                    return (<th key={c.id} className={`group/h min-w-[176px] border-b border-line px-4 py-4 align-bottom ${c.own ? "bg-brand-50/70" : "bg-white"}`} style={c.own ? { boxShadow: `inset 0 3px 0 ${OWN_COLOUR}` } : undefined}>
                                <div className="flex items-center justify-end gap-2">
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: colour }}>{c.name.trim().charAt(0).toUpperCase()}</span>
                                  <span className="max-w-[104px] truncate text-[13.5px] font-semibold text-ink" title={c.name}>{c.name}</span>
                                  {c.own
                            ? <span className="rounded-full bg-mint px-1.5 py-0.5 text-[9.5px] font-bold tracking-wide text-brand">YOU</span>
                            : (<span className="-mr-1 flex shrink-0 opacity-0 transition focus-within:opacity-100 group-hover/h:opacity-100">
                                        <button title="Read the missing values again. Confirmed values are kept." className="rounded p-1 text-ink-soft hover:bg-gray-100 hover:text-ink" onClick={() => rerun.mutate(c.id)}><RefreshCw size={12}/></button>
                                        <button title="Remove peer" className="rounded p-1 text-ink-soft hover:bg-red-50 hover:text-red-600" onClick={() => setToDelete(c)}><Trash2 size={12}/></button>
                                      </span>)}
                                </div>
                                {!c.own && c.status === "ready" && (() => {
                            const all = Object.values(c.values ?? {});
                            const usable = all.filter((v) => ["verified", "confirmed"].includes(v.status)).length;
                            const check = all.filter((v) => v.status === "check").length;
                            return all.length > 0 && (<div className="mt-1 text-right text-[11px] font-normal text-ink-soft" title={`${usable} usable, ${check} need a check, ${all.length - usable - check} not found`}>{usable} of {all.length} values usable</div>);
                        })()}
                              </th>);
                })}
                          <th className="min-w-[130px] border-b border-l border-dashed border-line bg-gray-50/70 px-4 py-4 text-right align-bottom">
                            <div className="text-[13.5px] font-semibold text-ink">Peer median</div><div className="text-[11px] font-normal text-ink-soft">without you</div>
                          </th>
                          <th className="min-w-[104px] border-b border-line bg-white px-4 py-4 text-right align-bottom text-[13.5px] font-semibold text-ink">Your rank</th>
                        </tr>
                      </thead>
                      <tbody>
                        {["derived", "extracted"].map((type) => (<KpiRows key={type} type={type} d={d} onPick={(company, kpi) => setPicked({ company, kpi })}/>))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>)}
          </>)}
      </div>
      {adding && <UploadModal mode="peers" fy={fy} onClose={() => setAdding(false)} onDone={(msg, f) => { setAdding(false); if (f)
        setFy(f); toast(msg); qc.invalidateQueries({ queryKey: ["docs"] }); refresh(); }}/>}
      {live && <ValueDrawer picked={live} labels={Object.fromEntries((d?.kpis ?? []).map((k) => [k.id, k.label]))} onClose={() => setPicked(null)} onChanged={refresh}/>}
      {toDelete && (<Modal title="Remove this peer?" onClose={() => setToDelete(null)} wide={false}>
          <div className="card p-5 text-sm">
            <p><b>{toDelete.name}</b> ({toDelete.fy}) and its reviewed values will be removed from the comparison. The uploaded report stays under Documents.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-outline" onClick={() => setToDelete(null)}>Cancel</button>
              <button className="btn rounded-full bg-red-600 px-5 text-white hover:bg-red-700" disabled={remove.isPending} onClick={() => remove.mutate(toDelete.id)}>Remove peer</button>
            </div>
          </div>
        </Modal>)}
      {node}
    </div>);
}
function Note({ tone, icon, children }) {
    const cls = { amber: "border-amber-200 bg-amber-50 text-amber-800", blue: "border-blue-200 bg-blue-50 text-blue-800", red: "border-red-200 bg-red-50 text-red-700" }[tone];
    return <div className={`flex items-start gap-2 rounded-lg border px-4 py-2.5 text-[13px] ${cls}`}><span className="mt-0.5 shrink-0">{icon}</span><span>{children}</span></div>;
}
function RankPill({ k }) {
    const st = k.stats;
    if (!st?.own_rank)
        return <span className="text-ink-soft">–</span>;
    const tone = st.own_rank === 1 ? "bg-green-50 text-green-700 ring-green-200" : st.own_rank === st.n ? "bg-red-50 text-red-700 ring-red-200" : "bg-amber-50 text-amber-800 ring-amber-200";
    return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums ring-1 ring-inset ${tone}`}>{st.own_rank === 1 && <Trophy size={11}/>}{st.own_rank} of {st.n}</span>;
}
function KpiRows({ type, d, onPick }) {
    const rows = d.kpis.filter((k) => k.type === type);
    if (!rows.length)
        return null;
    const cols = d.companies.length + 3;
    return (<>
      <tr><td colSpan={cols} className="border-b border-line bg-gray-50/80 px-6 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
        <span className="mr-2 inline-block h-3 w-1 rounded-sm bg-brand align-[-2px]"/>
        {type === "derived" ? "Comparable ratios, calculated from the published figures" : "Published figures, read from the reports"}
        <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium normal-case tracking-normal text-ink-soft ring-1 ring-inset ring-line">{rows.length}</span></td></tr>
      {rows.map((k) => (<tr key={k.id} className="group">
          <td className="sticky left-0 z-10 border-b border-line/60 bg-white px-6 py-3.5 group-hover:bg-gray-50">
            <div className="text-[13.5px] font-medium leading-snug text-ink">{k.label}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-soft">
              <span className="rounded-full bg-gray-100 px-2 py-0.5">{k.unit || "number"}</span>
              {k.better && <span className="inline-flex items-center gap-0.5">{k.better === "low" ? <ArrowDown size={11}/> : <ArrowUp size={11}/>}{k.better === "low" ? "lower" : "higher"} is better</span>}
            </div>
          </td>
          {d.companies.map((c) => {
                const v = c.values[k.id];
                const value = type === "derived" ? c.derived[k.id]?.value : v?.canonical;
                const status = type === "derived" ? (value === null || value === undefined ? "missing" : "verified") : (v?.status ?? "missing");
                const best = k.stats?.best?.company_id === c.id && (k.stats?.n ?? 0) >= 2;
                const shown = type === "extracted" && value === null && v?.text ? v.text : num(value);
                return (<td key={c.id} className={`border-b border-line/60 px-4 py-3.5 text-right ${c.own ? "bg-brand-50/40" : "bg-white"} group-hover:bg-gray-50/80`}>
                <button onClick={() => onPick(c, k)} title={type === "derived" ? (c.derived[k.id]?.waiting_on.length ? "Waiting for values to be reviewed" : k.formula) : `${STATUS_TEXT[status]}${value === null && v?.text ? `: ${v.text}` : ""}`} className={`-mr-1.5 inline-flex min-w-[96px] items-center justify-end rounded-lg px-2 py-1.5 text-[13.5px] transition hover:ring-1 hover:ring-line ${best ? "bg-green-50 font-semibold text-green-700" : status === "check" ? "bg-amber-50 text-amber-900" : status === "missing" ? "text-ink-soft" : "text-ink"}`}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="mr-1"><ChangeMark k={k} c={c.changes?.[k.id]} fy={c.previous_fy}/></span>
                    {best && <Trophy size={12}/>}<span className="max-w-[118px] truncate tabular-nums">{shown}</span>
                    <span className="flex w-1.5 justify-center">{type === "extracted" && !c.own && <span className={`h-1.5 w-1.5 rounded-full ${DOT[status]}`}/>}</span>
                  </span>
                </button>
              </td>);
            })}
          <td className="border-b border-l border-dashed border-line/80 bg-gray-50/60 px-4 py-3.5 text-right text-[13.5px] text-ink-soft" title={k.stats?.median != null ? `Median of ${k.stats.peer_n} peer${k.stats.peer_n === 1 ? "" : "s"}, without your company. Mean: ${num(k.stats.mean)}.` : undefined}>
            <span className="-mr-1.5 inline-flex px-2"><span className="tabular-nums">{k.stats?.median != null ? num(k.stats.median) : "–"}</span><span className="w-3"/></span>
          </td>
          <td className="border-b border-line/60 bg-white px-4 py-3.5 text-right"><RankPill k={k}/></td>
        </tr>))}
    </>);
}
function ValueDrawer({ picked, labels, onClose, onChanged }) {
    const { company, kpi } = picked;
    const v = company.values[kpi.id];
    const derived = kpi.type === "derived";
    const rowsList = !derived && v?.rows?.length ? v.rows : null;
    const [rowIdx, setRowIdx] = useState(null);
    const activeRow = rowsList ? (rowIdx ?? Math.max(0, rowsList.findIndex((r) => r.hazard_class === "hazardous"))) : null;
    const needs = derived && !company.derived[kpi.id]?.as_printed ? (kpi.needs ?? []) : [];
    const [inputId, setInputId] = useState(null);
    const evidenceId = derived ? (company.derived[kpi.id]?.as_printed ? `${kpi.id}_printed` : (inputId ?? needs.find((n) => company.values[n]?.source?.doc_id) ?? null)) : kpi.id;
    const ev = rowsList ? rowsList[activeRow] : (evidenceId ? company.values[evidenceId] : null);
    const hasPage = !!ev?.source?.doc_id;
    const [full, setFull] = useState(false);
    const img = useAuthedImage(hasPage ? `/companies/${company.id}/values/${evidenceId}/image?crop=${!full}${rowsList ? `&row=${activeRow}` : ""}` : null, "/api/peers");
    const evidence = hasPage && (<div data-testid="value-evidence">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-medium"><FileText size={14}/> {needs.length > 0 && `${labels?.[evidenceId] ?? evidenceId}: `}{company.doc_title}, page {ev.source.page}</span>
          <button className="btn-ghost px-2 py-1 text-[12px]" onClick={() => setFull(!full)}>{full ? "Evidence only" : "Whole page"}</button>
        </div>
        {img.loading && <div className="flex h-32 items-center justify-center rounded-lg border border-line text-ink-soft"><Loader2 size={16} className="mr-2 animate-spin"/> Loading page</div>}
        {img.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">{img.error}</div>}
        {img.url && <img src={img.url} alt={`Page ${ev.source.page} with the value highlighted`} className="w-full rounded-lg border border-line"/>}
      </div>);
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState("");
    const [unit, setUnit] = useState(v?.canonical_unit ?? kpi.unit);
    const [reason, setReason] = useState("");
    const review = useMutation({
        mutationFn: (body) => peersApi.patch(`/companies/${company.id}/values/${kpi.id}`, body),
        onSuccess: () => { setEditing(false); onChanged(); },
    });
    const status = v?.status ?? "missing";
    return (<Drawer title={<span>{kpi.label} <span className="font-normal text-ink-soft">· {company.name}</span></span>} onClose={onClose}>
      <div className="space-y-4 text-[13.5px]">
        {derived ? (<>
            <div className="rounded-lg border border-line p-4">
              <div className="flex items-center gap-2 font-medium"><Calculator size={15}/> {company.derived[kpi.id]?.as_printed ? "Printed in the report" : "Calculated by SustainRepo"}</div>
              <div className="mt-2 text-[26px] font-semibold tabular-nums">{num(company.derived[kpi.id]?.value)} <span className="text-sm font-normal text-ink-soft">{kpi.unit}</span></div>
              {!company.derived[kpi.id]?.as_printed && <div className="mt-1 text-ink-soft">{kpi.formula}</div>}
              {company.changes?.[kpi.id] && (<div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-ink-soft">
                  {company.previous_fy ?? "Previous year"}: <span className="tabular-nums text-ink">{num(company.changes[kpi.id].previous)} {kpi.unit}</span>
                  <ChangeMark k={kpi} c={company.changes[kpi.id]} fy={company.previous_fy}/>
                </div>)}
            </div>
            
            {evidence}
            {!company.derived[kpi.id]?.as_printed && company.derived[kpi.id]?.waiting_on.length > 0 && (<Note tone="amber" icon={<AlertTriangle size={15}/>}>Not calculated yet. These inputs are missing or need review: {company.derived[kpi.id].waiting_on.join(", ")}.</Note>)}
            {needs.length > 0 && (<div className="overflow-hidden rounded-lg border border-line" data-testid="ratio-inputs">
                <div className="bg-gray-50 px-3 py-2 text-[12.5px] text-ink-soft">Figures used in this ratio{company.own ? "" : ". Click one to see its page"}.</div>
                {needs.map((id) => { const iv = company.values[id]; const pg = iv?.source?.page;
                  return (<div key={id} onClick={() => pg && setInputId(id)} className={`grid grid-cols-[1fr_auto_56px] items-center gap-2 border-t border-line px-3 py-2 ${pg ? "cursor-pointer" : ""} ${id === evidenceId ? "bg-brand-50/50" : pg ? "hover:bg-gray-50" : ""}`} data-testid={`ratio-input-${id}`}>
                      <span className="flex min-w-0 items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${DOT[iv?.status ?? "missing"]}`}/><span className="truncate">{labels?.[id] ?? id}</span></span>
                      <span className="tabular-nums">{iv?.text ? `${iv.text} ${iv.unit_text ?? ""}` : iv?.canonical != null ? `${num(iv.canonical)} ${iv.canonical_unit ?? ""}` : <span className="text-ink-soft">Not available</span>}</span>
                      <span className="text-right text-[12px] text-ink-soft">{pg ? `p. ${pg}` : ""}</span>
                    </div>); })}
              </div>)}
          </>) : (<>
            <div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${DOT[status]}`}/><span className="font-medium">{STATUS_TEXT[status]}</span></div>
            {v?.reason && status !== "verified" && <Note tone="amber" icon={<AlertTriangle size={15}/>}>{v.reason}</Note>}
            <div className="overflow-hidden rounded-lg border border-line">
              {[["As printed", v?.text ? `${v.text} ${v.unit_text ?? ""}` : "–"], ["Used in comparison", v?.canonical !== null && v?.canonical !== undefined ? `${num(v.canonical)} ${v.canonical_unit}${v.unit_by_ai ? " (unit read by AI)" : ""}` : "Not used"],
                ["Row", v?.label || "–"], ["Column", v?.header || "–"], ["Previous year", v?.previous ? `${v.previous.text} (${v.previous.header})` : "–"]]
                .filter(([k, val]) => !(company.own && ["Row", "Column", "Previous year"].includes(k)) && !(v?.manual && ["Row", "Column"].includes(k) && val === "–"))
                .map(([k, val]) => (<div key={k} className="grid grid-cols-[140px_1fr] border-t border-line first:border-t-0">
                    <span className="bg-gray-50 px-3 py-2 text-ink-soft">{k}</span><span className="px-3 py-2">{val}</span>
                  </div>))}
            </div>
            {rowsList && (<div className="overflow-hidden rounded-lg border border-line" data-testid="hazard-rows">
                <div className="bg-gray-50 px-3 py-2 text-[12.5px] text-ink-soft">Waste categories read from the report. The AI marked each as hazardous or not; only hazardous ones are added up. Click a row to see its page.</div>
                {rowsList.map((r, i) => (<div key={i} onClick={() => setRowIdx(i)} className={`grid cursor-pointer grid-cols-[1fr_auto_150px] items-center gap-2 border-t border-line px-3 py-2 ${i === activeRow ? "bg-brand-50/50" : "hover:bg-gray-50"}`} data-testid={`hazard-row-${i}`}>
                    <span className="min-w-0"><span className="block truncate" title={r.label}>{r.label}</span><span className="block truncate text-[11.5px] text-ink-soft" title={r.basis}>p. {r.source?.page ?? "–"}{r.basis ? ` · ${r.basis}` : ""}</span></span>
                    <span className="tabular-nums">{r.text} <span className="text-[11.5px] text-ink-soft">{r.unit_text}</span></span>
                    {company.own ? <span>{r.hazard_class}</span> : (<select className="input py-1 text-[12.5px]" value={r.hazard_class} onClick={(e) => e.stopPropagation()} disabled={review.isPending}
                        onChange={(e) => review.mutate({ action: "classify", row: i, hazard_class: e.target.value })} data-testid={`hazard-class-${i}`}>
                        {r.hazard_class === "unclear" && <option value="unclear" disabled>Unclear: choose</option>}
                        <option value="hazardous">Hazardous</option><option value="non_hazardous">Not hazardous</option>
                      </select>)}
                  </div>))}
              </div>)}
            {company.changes?.[kpi.id] && (<div className="flex items-center gap-2 text-ink-soft">
                Change from {company.previous_fy ?? "the previous year"} ({num(company.changes[kpi.id].previous)} {kpi.unit}):
                <ChangeMark k={kpi} c={company.changes[kpi.id]} fy={company.previous_fy}/>
              </div>)}
            {v?.manual && <p className="text-[12.5px] text-ink-soft">Entered by {v.reviewed_by}. Reason: {v.reason}</p>}
            {company.own ? (<div className="flex items-center gap-2 rounded-lg border border-line p-3 text-ink-soft"><Database size={15}/> From your SustainRepo data (demo figures in this test version).</div>) : hasPage ? evidence : <p className="text-ink-soft">No page is linked to this value.</p>}

            {!company.own && (editing ? (<div className="space-y-3 rounded-lg border border-line p-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Value" required><input className="input" type="number" value={value} onChange={(e) => setValue(e.target.value)}/></Field>
                  <Field label="Unit" hint={`Compared in ${v?.canonical_unit || kpi.unit || "plain numbers"}`}><input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. tCO2e, GJ, kL, crore"/></Field>
                </div>
                <Field label="Reason" required hint="Kept with the value for audit."><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Read from page 12 of the report"/></Field>
                <ErrorNote error={review.error}/>
                <div className="flex justify-end gap-2">
                  <button className="btn-outline" onClick={() => setEditing(false)}>Cancel</button>
                  <button className="btn-primary" disabled={value === "" || reason.trim().length < 5 || review.isPending} onClick={() => review.mutate({ action: "override", value: Number(value), unit, reason })}>Save value</button>
                </div>
              </div>) : (<div className="flex flex-wrap gap-2">
                {status === "check" && v?.canonical !== null && v?.canonical !== undefined && (<button className="btn-primary" disabled={review.isPending} onClick={() => review.mutate({ action: "confirm" })}><Check size={15}/> Confirm value</button>)}
                <button className="btn-outline" onClick={() => { setValue(v?.value !== null && v?.value !== undefined ? String(v.value) : ""); setEditing(true); }}><Pencil size={14}/> Enter value</button>
                {(status === "confirmed") && <button className="btn-ghost" disabled={review.isPending} onClick={() => review.mutate({ action: "reset" })}><RotateCcw size={14}/> Back to what was read</button>}
                {!editing && <ErrorNote error={review.error}/>}
              </div>))}
          </>)}
      </div>
    </Drawer>);
}
