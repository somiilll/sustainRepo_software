import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Dropdown with checkboxes for choosing several values. options: { value: label }. */
export function CheckboxSelect({ options, value = [], onChange, placeholder = "Select", testid = "checkbox-select", width = "w-72" }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className={`relative ${width}`} ref={box} data-testid={testid}>
      <button type="button" className="input flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(!open)} data-testid={`${testid}-trigger`}>
        <span className={`truncate text-sm ${value.length ? "" : "text-ink-soft"}`}>{value.length ? value.map((v) => options[v]).join(", ") : placeholder}</span>
        <ChevronDown size={14} className="shrink-0 text-ink-soft" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[300px] rounded-lg border border-line bg-white py-1 text-ink shadow-lg">
          {Object.entries(options).map(([v, label]) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50">
              <input type="checkbox" checked={value.includes(v)} onChange={() => toggle(v)} data-testid={`${testid}-option-${v}`} />{label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
