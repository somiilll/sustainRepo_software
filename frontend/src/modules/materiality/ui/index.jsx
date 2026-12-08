/** SustainRepo UI kit (rebuilt from the platform screenshots so the add-on looks native). */
import { useEffect, useState } from "react";
import { Bell, ChevronDown, FileDown, Loader2, SlidersHorizontal, X } from "lucide-react";
export const ACCENTS = {
    green: "#16a34a", teal: "#0d9488", amber: "#f59e0b", lime: "#84cc16", blue: "#2563eb",
    slate: "#475569", purple: "#7c3aed", red: "#dc2626", indigo: "#4f46e5", orange: "#ea580c",
};
const tint = (hex, a = 0.12) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
export function IconTile({ icon, accent = "green", size = 36 }) {
    return (<span className="inline-flex shrink-0 items-center justify-center rounded-lg" style={{ width: size, height: size, background: tint(ACCENTS[accent]), color: ACCENTS[accent] }}>
      {icon}
    </span>);
}
/** Dashboard header: "Org1 · <Title>" + reporting window + bell / Export PDF / Show filters. */
export function DashboardHeader({ title, subtitle, onExport, right, onFilters, activeFilters = 0 }) {
    return (<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-7 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-md border border-line bg-black text-[9px] font-bold text-white">ORG1</div>
        <div className="min-w-0">
          <h1 className="text-[19px] font-semibold text-ink">{title}</h1>
          {subtitle && <p className="text-xs text-ink-soft">{subtitle}</p>}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {right}
        <Bell size={18} className="text-ink-soft"/>
        {onExport && (<button className="btn-outline" onClick={onExport}>
            <FileDown size={15}/> Export PDF
          </button>)}
        {onFilters && (<button className="btn-outline" onClick={onFilters}>
            <SlidersHorizontal size={15}/> Show filters
            {activeFilters > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] text-white">{activeFilters}</span>}
            <ChevronDown size={14}/>
          </button>)}
      </div>
    </div>);
}
/** Page header: the same look as the app's other pages (ModulePageHeader): icon tile, 3xl title, grey subtitle, actions on the right. */
export function PageHeader({ icon, title, actions, subtitle }) {
    return (<header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5" data-testid="materiality-page-header">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-700 shadow-sm">{icon}</span>
        <div className="min-w-0">
          <h1 className="text-3xl font-bold text-emerald-950" data-testid="materiality-page-heading">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-stone-500">{subtitle}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>
    </header>);
}
export function KpiCard({ label, value, unit, icon, accent = "green", delta, children, bar }) {
    return (<div className="group relative min-w-0 overflow-hidden rounded-2xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_-10px_rgba(16,24,40,0.16)]">
      <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: ACCENTS[accent] }}/>
      <div className="flex min-w-0 items-center gap-2.5">
        <IconTile icon={icon} accent={accent} size={32}/>
        <span className="line-clamp-2 text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] text-stone-500" title={label}>{label}</span>
      </div>
      <div className="mt-3.5 flex min-w-0 items-baseline gap-1.5">
        <span className="truncate text-[28px] font-bold leading-none tracking-tight tabular-nums text-stone-900" title={typeof value === "string" ? value : undefined}>{value}</span>
        {unit && <span className="shrink-0 text-xs font-medium text-stone-400">{unit}</span>}
        {bar !== undefined && (<span className="ml-2 h-1.5 flex-1 self-center overflow-hidden rounded-full bg-stone-100">
            <span className="block h-1.5 rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0, bar * 100))}%`, background: ACCENTS[accent] }}/>
          </span>)}
      </div>
      {delta && <div className="mt-2 text-[11px] leading-snug text-stone-500">{delta}</div>}
      {children}
    </div>);
}
export function ChartCard({ title, subtitle, accent = "green", right, children, className = "" }) {
    return (<div className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${className}`}>
      <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: ACCENTS[accent] }}/>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold tracking-tight text-stone-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{subtitle}</p>}
        </div>
        {right}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>);
}
export function Segmented({ options, value, onChange, pill = false }) {
    if (pill)
        return (<div className="inline-flex rounded-full border border-line bg-white p-1">
        {options.map((o) => (<button key={o.value} onClick={() => onChange(o.value)} className={`whitespace-nowrap rounded-full px-5 py-1.5 text-sm transition ${value === o.value ? "bg-brand text-white" : "text-ink hover:bg-gray-50"}`}>
            {o.label}
          </button>))}
      </div>);
    return (<div className="inline-flex gap-1.5">
      {options.map((o) => (<button key={o.value} onClick={() => onChange(o.value)} className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${value === o.value ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:bg-gray-50"}`}>
          {o.label}
        </button>))}
    </div>);
}
const BADGE = {
    green: "bg-mint text-green-700", amber: "bg-amber-50 text-amber-700", blue: "bg-blue-50 text-blue-700",
    purple: "bg-purple-50 text-purple-700", red: "bg-red-50 text-red-700", gray: "bg-gray-100 text-gray-600",
};
export function Badge({ children, tone = "green", tiny = false }) {
    return <span className={`inline-flex items-center rounded ${tiny ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs"} font-medium ${BADGE[tone]}`}>{children}</span>;
}
export function statusTone(s) {
    if (!s)
        return "gray";
    if (/verified|completed|ready|submitted|accepted|actual/i.test(s))
        return "green";
    if (/awaiting|opened|sent|draft|pending|needs|invited|planned/i.test(s))
        return "amber";
    if (/reject|error/i.test(s))
        return "red";
    if (/default/i.test(s))
        return "blue";
    return "gray";
}
export function FormSection({ title, subtitle, children, right }) {
    return (<div className="card p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] font-medium text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>}
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      {children}
    </div>);
}
export function Field({ label, required, children, hint, icon }) {
    return (<label className="block">
      <span className="label">{label} {required && <span className="text-red-500">*</span>}</span>
      <div className="relative">
        {icon && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand">{icon}</span>}
        <div className={icon ? "[&_.input]:pl-9" : ""}>{children}</div>
      </div>
      {hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}
    </label>);
}
export function Modal({ title, onClose, children, wide = true }) {
    useEffect(() => {
        const k = (e) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", k);
        return () => window.removeEventListener("keydown", k);
    }, [onClose]);
    return (<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-6">
      <div className={`w-full ${wide ? "max-w-5xl" : "max-w-xl"} rounded-2xl bg-[#f3f5f4] shadow-2xl`}>
        <div className="flex items-center justify-between px-7 pb-3 pt-6">
          <h2 className="text-[19px] font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-ink-soft hover:bg-gray-200"><X size={18}/></button>
        </div>
        <div className="flex flex-col gap-4 px-7 pb-7">{children}</div>
      </div>
    </div>);
}
export function Drawer({ title, onClose, children }) {
    return (<div className="fixed inset-0 z-40 flex justify-end bg-black/20" onClick={onClose}>
      <div className="flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-6 py-4">
          <div className="text-[17px] font-semibold">{title}</div>
          <button onClick={onClose} className="rounded p-1 text-ink-soft hover:bg-gray-100"><X size={18}/></button>
        </div>
        <div className="flex-1 p-6">{children}</div>
      </div>
    </div>);
}
export function Loading({ label = "Loading" }) {
    return <div className="flex items-center gap-2 p-10 text-sm text-ink-soft"><Loader2 className="animate-spin" size={16}/> {label}…</div>;
}
export function ErrorNote({ error }) {
    if (!error)
        return null;
    return <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{String(error.message ?? error)}</div>;
}
export function Empty({ icon, title, body, action }) {
    return (<div className="flex flex-col items-center justify-center gap-2 p-14 text-center">
      <IconTile icon={icon} size={48}/>
      <h4 className="mt-2 font-semibold">{title}</h4>
      <p className="max-w-md text-sm text-ink-soft">{body}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>);
}
export function useToast() {
    const [msg, setMsg] = useState(null);
    useEffect(() => {
        if (!msg)
            return;
        const t = setTimeout(() => setMsg(null), 3200);
        return () => clearTimeout(t);
    }, [msg]);
    const node = msg ? (<div className="fixed bottom-6 right-6 z-[60] rounded-lg bg-brand px-4 py-3 text-sm text-white shadow-lg">{msg}</div>) : null;
    return { toast: setMsg, node };
}
export function LegendRow({ color, label, value }) {
    return (<div className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[13px]">
      <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }}/>{label}</span>
      <span className="font-semibold">{value}</span>
    </div>);
}
/** Calculation trace (formula -> value) used in drawers and installation results. */
export function Trace({ steps }) {
    return (<div className="overflow-hidden rounded-lg border border-line">
      {steps.map((s, i) => (<div key={i} className="grid grid-cols-[1.3fr_1.4fr_auto] items-center gap-3 border-t border-line px-3 py-2 text-[13px] first:border-t-0 odd:bg-gray-50/60">
          <span className="font-medium">{s.label}</span>
          <code className="truncate text-[12px] text-ink-soft" title={s.formula}>{s.formula}</code>
          <span className="text-right font-semibold tabular-nums">
            {s.value.toLocaleString("en-GB", { maximumFractionDigits: 4 })} <span className="font-normal text-ink-soft">{s.unit}</span>
          </span>
        </div>))}
    </div>);
}
