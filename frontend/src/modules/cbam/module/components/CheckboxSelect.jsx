import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Dropdown with checkboxes for choosing several values. options: { value: label }. */
export function CheckboxSelect({ options, value = [], onChange, placeholder = "Select", testid = "checkbox-select", width = "w-72", searchable = false }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const box = useRef(null);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const shown = useMemo(() => Object.entries(options).filter(([, label]) => label.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 100), [options, text]);
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className={`relative ${width}`} ref={box} data-testid={testid}>
      <button type="button" className="input flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(!open)} data-testid={`${testid}-trigger`}>
        <span className={`truncate text-sm ${value.length ? "" : "text-ink-soft"}`}>{value.length ? value.map((v) => options[v] ?? v).join(", ") : placeholder}</span>
        <ChevronDown size={14} className="shrink-0 text-ink-soft" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[300px] rounded-lg border border-line bg-white text-ink shadow-lg">
          {searchable && <input autoFocus className="w-full border-b border-line bg-white px-3 py-2 text-sm outline-none" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} data-testid={`${testid}-search`} />}
          <div className="max-h-60 overflow-y-auto py-1">
            {!shown.length && <p className="p-3 text-xs text-ink-soft">Nothing found</p>}
            {shown.map(([v, label]) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50">
              <input type="checkbox" checked={value.includes(v)} onChange={() => toggle(v)} data-testid={`${testid}-option-${v}`} />{label}
            </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
