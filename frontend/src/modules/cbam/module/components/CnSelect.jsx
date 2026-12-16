import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, X } from "lucide-react";
import { api } from "../api";

export const fmtCn = (c) => (c || "").replace(/^(\d{4})(\d{2})(\d{2})$/, "$1 $2 $3").replace(/^(\d{4})(\d{2})$/, "$1 $2");

export function CnSelect({ value, onChange, multiple = false, pinned = [], placeholder = "Search CN code or description", testid = "cn-select" }) {
  const q = useQuery({ queryKey: ["cn-codes"], queryFn: () => api.get("/reference/cn-codes"), staleTime: Infinity });
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const box = useRef(null);
  useEffect(() => {
    const h = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const sel = multiple ? value || [] : value ? [value] : [];
  const byCode = useMemo(() => Object.fromEntries((q.data || []).map((o) => [o.code, o])), [q.data]);
  const list = useMemo(() => {
    const digits = text.replace(/\s/g, ""), words = text.trim().toLowerCase();
    const hit = (o) => !words || o.code.startsWith(digits) || o.description.toLowerCase().includes(words);
    const all = (q.data || []).filter(hit);
    const first = all.filter((o) => pinned.includes(o.code));
    return [...first, ...all.filter((o) => !pinned.includes(o.code))].slice(0, 60);
  }, [q.data, text, pinned]);
  const pick = (code) => {
    if (multiple) onChange(sel.includes(code) ? sel.filter((c) => c !== code) : [...sel, code]);
    else { onChange(code); setOpen(false); }
    setText("");
  };
  return (
    <div className="relative" ref={box} data-testid={testid}>
      <div className="input flex min-h-[38px] cursor-text flex-wrap items-center gap-1" onClick={() => setOpen(true)}>
        {multiple && sel.map((c) => (
          <span key={c} className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{fmtCn(c)}
            <button type="button" aria-label={`Remove ${c}`} onClick={(e) => { e.stopPropagation(); pick(c); }}><X size={11} /></button></span>
        ))}
        {!multiple && sel[0] && !open && <span className="truncate text-sm">{fmtCn(sel[0])} <span className="text-ink-soft">{byCode[sel[0]]?.description?.slice(0, 40)}</span></span>}
        {(open || !sel.length || multiple) && (
          <input className="min-w-[120px] flex-1 bg-transparent text-sm outline-none" placeholder={sel.length && multiple ? "Add another" : placeholder} value={text}
            onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); }} data-testid={`${testid}-search`} />
        )}
        {!multiple && sel[0] ? <button type="button" aria-label="Clear" onClick={(e) => { e.stopPropagation(); onChange(""); }}><X size={14} /></button> : <ChevronDown size={14} className="text-ink-soft" />}
      </div>
      {open && (
        <div className="absolute z-30 mt-1 max-h-64 w-full min-w-[320px] overflow-y-auto rounded-lg border border-line bg-white shadow-lg" data-testid={`${testid}-list`}>
          {q.isLoading ? <p className="p-3 text-xs text-ink-soft">Loading…</p> : !list.length ? <p className="p-3 text-xs text-ink-soft">No CN code found</p> : list.map((o) => (
            <button type="button" key={o.code} className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50 ${sel.includes(o.code) ? "bg-blue-50/60" : ""}`} onClick={() => pick(o.code)} data-testid={`${testid}-option-${o.code}`}>
              <span className="w-24 shrink-0 font-medium tabular-nums">{fmtCn(o.code)}</span><span className="text-xs text-ink-soft">{o.description.slice(0, 90)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
