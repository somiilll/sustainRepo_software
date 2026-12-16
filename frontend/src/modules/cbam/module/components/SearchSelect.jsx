import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Searchable single-choice dropdown with a white list. options: [{ value, label }]. */
export function SearchSelect({ options, value, onChange, placeholder = "Select", testid = "search-select", width = "w-56" }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const box = useRef(null);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const shown = useMemo(() => options.filter((o) => o.label.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 80), [options, text]);
  const pick = (v) => { onChange(v); setOpen(false); setText(""); };
  return (
    <div className={`relative ${width}`} ref={box} data-testid={testid}>
      <button type="button" className="input flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(!open)} data-testid={`${testid}-trigger`}>
        <span className={`truncate text-sm ${value ? "" : "text-ink-soft"}`}>{options.find((o) => o.value === value)?.label ?? value ?? placeholder}</span>
        <ChevronDown size={14} className="shrink-0 text-ink-soft" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[220px] rounded-lg border border-line bg-white text-ink shadow-lg">
          <input autoFocus className="w-full border-b border-line bg-white px-3 py-2 text-sm outline-none" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} data-testid={`${testid}-search`} />
          <div className="max-h-56 overflow-y-auto">
            {!shown.length && <p className="p-3 text-xs text-ink-soft">Nothing found</p>}
            {shown.map((o) => (
              <button type="button" key={o.value} className={`block w-full px-3 py-2 text-left text-sm hover:bg-gray-50 ${o.value === value ? "bg-blue-50/60" : ""}`} onClick={() => pick(o.value)} data-testid={`${testid}-option-${o.value}`}>{o.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
