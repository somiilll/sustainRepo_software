import { RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { Badge } from "../ui";
/** The organisation's reporting years, in the same form as GHG records: "FY 2026-2027" (financial) or "CY 2026" (calendar). */
export function usePeriods() {
    const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/me") });
    const p = me.data?.periods;
    return { options: p?.options ?? [], current: p?.current ?? "", label: p?.label ?? "Financial year", ready: !!p };
}
export const THEME_COLOR = {
    Environment: "#10b981", Social: "#3b82f6", Governance: "#8b5cf6", Economic: "#f59e0b", Custom: "#64748b",
};
export function StatusBadge({ s }) {
    const m = { approved: ["Published", "green"], in_review: ["In progress", "amber"], draft: ["In progress", "gray"] };
    return <Badge tone={m[s][1]}>{m[s][0]}</Badge>;
}
export const typeLabel = (t) => (t === "double" ? "Double materiality" : t === "financial" ? "Financial materiality" : "Traditional");
export function TypeBadge({ t }) {
    return <Badge tone={t === "double" ? "purple" : t === "financial" ? "amber" : "blue"}>{typeLabel(t)}</Badge>;
}
/** Small grey GRI reference next to a topic name: "GRI 305", or "GRI 14 · 14.6" for a sector-standard topic. Custom topics show nothing. */
export const SDG_COLOURS = { 1: "#e5243b", 2: "#dda63a", 3: "#4c9f38", 4: "#c5192d", 5: "#ff3a21", 6: "#26bde2", 7: "#fcc30b", 8: "#a21942", 9: "#fd6925", 10: "#dd1367", 11: "#fd9d24", 12: "#bf8b2e", 13: "#3f7e44", 14: "#0a97d9", 15: "#56c02b", 16: "#00689d", 17: "#19486a" };
const SDG_NAMES = { 1: "No poverty", 2: "Zero hunger", 3: "Good health and well-being", 4: "Quality education", 5: "Gender equality", 6: "Clean water and sanitation", 7: "Affordable and clean energy", 8: "Decent work and economic growth", 9: "Industry, innovation and infrastructure", 10: "Reduced inequalities", 11: "Sustainable cities and communities", 12: "Responsible consumption and production", 13: "Climate action", 14: "Life below water", 15: "Life on land", 16: "Peace, justice and strong institutions", 17: "Partnerships for the goals" };
/** Small numbered squares in the UN SDG colours. Links come from GRI's "Linking the SDGs and the GRI Standards". */
export function SdgTags({ sdgs }) {
    if (!sdgs?.length)
        return null;
    return <span className="inline-flex flex-wrap gap-0.5">{sdgs.map((n) => <span key={n} title={`SDG ${n} · ${SDG_NAMES[n]}`} className="flex h-[18px] min-w-[18px] items-center justify-center rounded-[3px] px-1 text-[10px] font-bold text-white" style={{ background: SDG_COLOURS[n] }}>{n}</span>)}</span>;
}
export function GriTag({ family, gri, esrsCode, families }) {
    if (esrsCode)
        return <span title={families?.length ? `Covers GRI ${families.join(", ")}` : undefined} className="whitespace-nowrap rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-normal text-ink-soft">ESRS {esrsCode}{families?.length ? ` · GRI ${families.join(", ")}` : ""}</span>;
    if (!family)
        return null;
    const label = family.includes(".") ? `GRI ${family.split(".")[0]} · ${family}` : `GRI ${gri ?? family}`;
    return <span className="whitespace-nowrap rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-normal text-ink-soft">{label}</span>;
}
export function ThemeDot({ theme }) {
    return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: THEME_COLOR[theme ?? "Custom"] ?? "#64748b" }} title={theme}/>;
}
export function EsrsTags({ tags }) {
    return <>{tags.map((t) => <Badge key={t} tone="gray" tiny>{t}</Badge>)}</>;
}
export const IRO_KIND = {
    impact_neg: { label: "Negative impact", tone: "red" },
    impact_pos: { label: "Positive impact", tone: "green" },
    risk: { label: "Risk", tone: "amber" },
    opportunity: { label: "Opportunity", tone: "blue" },
};
export function Stepper({ steps, value, onChange }) {
    return (<ol className="flex flex-wrap gap-2">
      {steps.map((s, i) => (<li key={s.key}>
          <button onClick={() => onChange(s.key)} className={`flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm transition ${value === s.key ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:bg-gray-50"}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${value === s.key ? "bg-white/20" : s.done ? "bg-mint text-green-700" : "bg-gray-100 text-ink-soft"}`}>
              {s.done && value !== s.key ? "✓" : i + 1}
            </span>
            {s.label}
          </button>
        </li>))}
    </ol>);
}
export function Hint({ children }) {
    return <p className="rounded-lg bg-blue-50 px-3 py-2 text-[13px] text-blue-800">{children}</p>;
}
/** Score input: any decimal from 1 to 5. Turns red when out of range (and callers must not save until valid). */
export const validScore = (v) => v === "" || v === null || v === undefined || (typeof v === "number" && v >= 1 && v <= 5);
export function NumberCell({ value, onChange, disabled, placeholder = "–" }) {
    const bad = !validScore(value);
    return (<input type="number" min={1} max={5} step={0.1} disabled={disabled} placeholder={placeholder} value={value ?? ""} title={bad ? "Enter a value between 1 and 5" : "1 to 5, decimals allowed"} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} onBlur={(e) => { const n = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(n))
        onChange(Math.round(Math.min(5, Math.max(1, n)) * 100) / 100); }} className={`input w-[72px] px-2 py-1.5 text-center tabular-nums disabled:bg-gray-50 ${bad ? "border-red-400 bg-red-50 focus:border-red-500" : ""}`}/>);
}
/** Re-reads the assessment (new survey answers, scores entered elsewhere). Hover shows when it last updated. */
export function RefreshButton({ onClick, busy, updatedAt }) {
    const when = updatedAt ? new Date(updatedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : null;
    return (<button className="btn-outline px-3 py-1.5" onClick={onClick} disabled={busy} title={when ? `Last updated ${when}` : "Check for new scores and survey answers"}>
      <RefreshCw size={14} className={busy ? "animate-spin" : ""}/> Refresh
    </button>);
}
