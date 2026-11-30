import { X } from "lucide-react";
import { createContext, useEffect } from "react";
export const ReadOnlyContext = createContext(false);
export const cx = (...a) => a.filter(Boolean).join(" ");
export function Button({
  variant = "primary",
  className,
  ...p
}) {
  const v = {
    primary: "bg-brand-800 text-white hover:bg-brand-700 border-transparent",
    outline: "bg-white text-slate-700 border-slate-300 hover:bg-slate-50",
    danger: "bg-white text-red-700 border-red-300 hover:bg-red-50",
    ghost: "bg-transparent text-slate-600 border-transparent hover:bg-slate-100"
  }[variant];
  return <button {...p} className={cx("inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50", v, className)} />;
}
export function Card({
  title,
  subtitle,
  accent,
  right,
  children,
  className
}) {
  return <section className={cx("flex flex-col rounded-xl bg-white shadow-card", className)} style={accent ? {
    borderTop: `3px solid ${accent}`
  } : undefined}>
      {(title || right) && <header className="flex items-start justify-between gap-3 px-5 pt-4">
          <div>
            {title && <h3 className="text-base font-semibold text-slate-900">{title}</h3>}
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          {right}
        </header>}
      <div className="flex-1 p-5">{children}</div>
    </section>;
}
export function Kpi({
  label,
  value,
  unit,
  accent = "#10b981",
  icon,
  hint
}) {
  return <div className="rounded-xl bg-white p-4 shadow-card" style={{
    borderTop: `3px solid ${accent}`
  }}>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {icon && <span className="grid h-6 w-6 place-items-center rounded-md" style={{
        background: `${accent}22`,
        color: accent
      }}>{icon}</span>}
        {label}
      </div>
      <div className="mt-2 text-3xl font-bold text-slate-900">{value}<span className="ml-1 text-sm font-normal text-slate-500">{unit}</span></div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>;
}
const TONES = {
  green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-800",
  blue: "bg-blue-100 text-blue-800",
  slate: "bg-slate-100 text-slate-700",
  purple: "bg-purple-100 text-purple-800"
};
export function Badge({
  tone = "slate",
  children
}) {
  return <span className={cx("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone] || TONES.slate)}>{children}</span>;
}
export function Field({
  label,
  required,
  hint,
  children
}) {
  return <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-800">{label}{required && <span className="text-red-500"> *</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>;
}
export const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200";
export const Input = p => <input {...p} className={cx(inputCls, p.className)} />;
export const Select = p => <select {...p} className={cx(inputCls, p.className)} />;
export const Textarea = p => <textarea {...p} className={cx(inputCls, p.className)} />;
export function Modal({
  title,
  onClose,
  children,
  wide
}) {
  useEffect(() => {
    const h = e => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-10" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={cx("w-full rounded-2xl bg-white shadow-xl", wide ? "max-w-4xl" : "max-w-xl")}>
        <div className="flex items-center justify-between px-6 pt-5">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-full p-1 text-slate-500 hover:bg-slate-200"><X size={18} /></button>
        </div>
        <div className="space-y-4 p-6">{children}</div>
      </div>
    </div>;
}
export function PageHeader({
  icon,
  title,
  subtitle,
  right
}) {
  return <div className="mb-7 flex flex-col gap-4 border-b border-stone-200 pb-5 xl:flex-row xl:items-center xl:justify-between" data-testid="pcf-page-header">
      <div className="flex items-center gap-3">
        {icon && <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 shadow-sm">{icon}</div>}
        <div>
          <h1 className="text-3xl font-bold text-emerald-950">{title}</h1>
          {subtitle && <p className="text-sm text-stone-600">{subtitle}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{right}</div>
    </div>;
}
export function Empty({
  title,
  children
}) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>;
}
export function ErrorNote({
  error
}) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message || String(error)}</p>;
}
export const STATUS_TONE = {
  Assigned: "slate",
  "In progress": "blue",
  Submitted: "amber",
  Returned: "red",
  Approved: "green",
  active: "green",
  invited: "amber",
  disabled: "red"
};
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = n => String(n).padStart(2, "0");

/** 19 Oct 2026, the SustainRepo date format. A plain date (2026-10-19) is not shifted by the time zone. */
export function fmtDate(v) {
  if (!v) return "–";
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  return isNaN(d.getTime()) ? String(v) : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
}

/** 19 Oct 2026 11:55 */
export function fmtDateTime(v) {
  if (!v) return "–";
  const d = new Date(v);
  return isNaN(d.getTime()) ? String(v) : `${fmtDate(d)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}