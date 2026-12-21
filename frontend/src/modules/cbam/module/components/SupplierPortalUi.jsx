import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, HelpCircle, Leaf } from "lucide-react";

const CARD = "rounded-3xl border border-slate-200/60 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.05)]";

export function Shell({ children }) {
  return (
    <div className="min-h-screen bg-[#f4f7f5]">
      <div className="flex items-center gap-2.5 border-b border-slate-200/70 bg-white px-8 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-orange-400 text-orange-900"><Leaf size={18} /></span>
        <span className="text-lg font-semibold">SustainRepo</span><span className="text-slate-500">· CBAM supplier portal</span>
      </div>
      <div className="mx-auto max-w-[1180px] space-y-6 px-6 py-8">{children}</div>
    </div>
  );
}

function InfoChip({ icon: Icon, label, value, tone }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
      <Icon size={20} className="text-emerald-800" />
      <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
        <p className={`text-sm font-medium ${tone ?? "text-slate-900"}`}>{value}</p></div>
    </div>
  );
}

/** Title, key facts and the customer's message. */
export function PortalHero({ org, chips, message, note, status }) {
  return (
    <section className={`${CARD} grid gap-6 bg-gradient-to-br from-white to-emerald-50/40 p-7 lg:grid-cols-[minmax(0,1fr)_21rem]`} data-testid="portal-hero">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">CBAM data request from {org}</h1>
        </div>
        <div className="flex flex-wrap gap-3">{chips.map((c) => <InfoChip key={c.label} {...c} />)}</div>
        {message && <div className="rounded-2xl border border-slate-200/70 border-l-4 border-l-emerald-700 bg-white px-5 py-4"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Message from {org}</p><p className="mt-1 text-sm text-slate-900">{message}</p></div>}
        {note && <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800"><b>Please complete:</b> {note}</p>}
      </div>
      {status}
    </section>
  );
}

export function StatusCard({ label, tone, done, total }) {
  const left = total - done;
  return (
    <aside className="h-fit rounded-3xl border border-slate-200/70 bg-white p-6" data-testid="portal-progress">
      <span className={`inline-block rounded-full px-3.5 py-1 text-xs font-medium ${tone}`}>{label}</span>
      <p className="mt-5 text-base font-medium text-slate-800">{done} of {total} required</p>
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-700 transition-all" style={{ width: `${total ? (done / total) * 100 : 100}%` }} /></div>
      <p className="mt-3 text-sm text-slate-500">{left > 0 ? `${left} required field${left > 1 ? "s" : ""} to go` : "All required fields are filled"}</p>
    </aside>
  );
}

/** Numbered steps. Done steps are green, steps left with missing required data are amber. */
export function Stepper({ steps, current, state, onGo }) {
  const nav = useRef(null);
  useEffect(() => { nav.current?.querySelector(`[data-testid="portal-step-${steps[current]?.key}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }, [current, steps]);
  return (
    <nav ref={nav} className={`${CARD} mb-6 flex items-start gap-1 overflow-x-auto p-6 pb-4 [scrollbar-width:thin]`} data-testid="portal-steps">
      {steps.map((s, i) => {
        const on = i === current, st = state[s.key];
        const ring = on ? "bg-emerald-950 text-white ring-4 ring-emerald-100" : st === "done" ? "border-emerald-700 bg-emerald-50 text-emerald-800" : st === "attention" ? "border-amber-400 text-amber-700" : "border-slate-200 text-slate-500";
        return (
          <div key={s.key} className={`flex shrink-0 flex-col ${i < steps.length - 1 ? "min-w-[7rem] flex-1" : "min-w-[6.5rem]"}`}>
            <div className="flex items-center">
              <button type="button" onClick={() => onGo(i)} data-testid={`portal-step-${s.key}`}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-sm font-medium transition-colors ${ring}`}>
                {st === "done" && !on ? <Check size={20} /> : i + 1}</button>
              {i < steps.length - 1 && <span className={`mx-2 h-0.5 flex-1 rounded ${i < current ? "bg-emerald-700" : "bg-slate-200"}`} />}
            </div>
            <p className={`mt-2.5 text-sm ${on || st ? "font-semibold text-slate-900" : "text-slate-600"}`}>{s.label}</p>
            <p className="text-xs text-slate-400">{s.optional ? "Optional" : s.key === "review" ? "" : "Required"}</p>
          </div>
        );
      })}
    </nav>
  );
}

/** One step: icon, title, content and the Back / Save draft / Next bar. */
export function StepCard({ icon: Icon, title, subtitle, badge, children, footer }) {
  return (
    <section className={`${CARD} overflow-hidden`}>
      <div className="p-8">
        <div className="mb-7 flex items-center gap-5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-900"><Icon size={22} /></span>
          <div><div className="flex items-center gap-3"><h2 className="text-xl font-semibold text-slate-900">{title}</h2>{badge && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500">{badge}</span>}</div>
            <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p></div>
        </div>
        {children}
      </div>
      {footer && <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-8 py-5">{footer}</div>}
    </section>
  );
}

export function HelpPanel({ items }) {
  return (
    <aside className={`${CARD} h-fit p-6`} data-testid="portal-help">
      <div className="mb-4 flex items-center gap-3 text-base font-semibold"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-900"><HelpCircle size={20} /></span>Help</div>
      {items.map(([q, a]) => <HelpItem key={q} q={q} a={a} />)}
    </aside>
  );
}

function HelpItem({ q, a }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="border-t border-slate-100 py-4">
      <button type="button" className="flex w-full items-center justify-between text-left text-sm font-semibold text-slate-900" onClick={() => setOpen(!open)}>{q}
        <ChevronDown size={18} className={`text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} /></button>
      {open && <p className="mt-2 text-sm leading-relaxed text-slate-600">{a}</p>}
    </div>
  );
}

const Row = ({ label, required, value }) => (
  <div className="grid grid-cols-[13rem_1fr] gap-4 border-t border-slate-100 py-3 first:border-t-0 text-sm">
    <span className="text-slate-500">{label}{required && <span className="ml-1 text-red-500">*</span>}</span>
    <span className={value === "" || value == null ? (required ? "text-amber-700" : "text-slate-400") : "text-slate-900"}>{value === "" || value == null ? (required ? "Missing" : "–") : value}</span>
  </div>
);

/** A summary block of the review step with an Edit link. */
export function ReviewBlock({ title, status, rows, onEdit, tid }) {
  const tone = status === "Needs attention" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800";
  return (
    <div className="mb-5 overflow-hidden rounded-3xl border border-slate-200/70" data-testid={tid}>
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-4">
        <p className="flex items-center gap-3 text-base font-semibold">{title}<span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{status}</span></p>
        <button type="button" className="px-3 text-slate-600 hover:text-slate-900" onClick={onEdit} data-testid={`${tid}-edit`}>Edit</button>
      </div>
      <div className="px-6">{rows.map((r) => <Row key={r.label} {...r} />)}</div>
    </div>
  );
}

export function FixBanner({ items }) {
  if (!items.length) return null;
  return (
    <div className="mb-6 rounded-3xl bg-amber-50 p-6 text-amber-800" data-testid="portal-fix-banner">
      <p className="flex items-center gap-3 text-base font-semibold"><AlertTriangle size={20} />{items.length} item{items.length > 1 ? "s" : ""} to fix before you can submit</p>
      <ul className="mt-3 list-disc space-y-1 pl-12 text-sm">{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

export const daysLeft = (iso) => Math.ceil((new Date(iso) - new Date()) / 86400000);
