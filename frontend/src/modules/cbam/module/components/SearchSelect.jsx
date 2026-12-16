import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

const LIST_HEIGHT = 290;

/** Searchable single-choice dropdown with a white list. It opens upward when there is no room below. options: [{ value, label }]. */
export function SearchSelect({ options, value, onChange, placeholder = "Select", testid = "search-select", width = "w-56" }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [rect, setRect] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const shut = () => setOpen(false);
    document.addEventListener("mousedown", close);
    const onScroll = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    window.addEventListener("resize", shut);
    window.addEventListener("scroll", onScroll, true);
    return () => { document.removeEventListener("mousedown", close); window.removeEventListener("resize", shut); window.removeEventListener("scroll", onScroll, true); };
  }, []);
  const shown = useMemo(() => options.filter((o) => o.label.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 80), [options, text]);
  const openUp = rect && window.innerHeight - rect.bottom < LIST_HEIGHT && rect.top > window.innerHeight - rect.bottom;
  const pick = (v) => { onChange(v); setOpen(false); setText(""); };
  return (
    <div className={`relative ${width}`} ref={box} data-testid={testid}>
      <button type="button" className="input flex w-full items-center justify-between gap-2 text-left" onClick={() => { setRect(box.current.getBoundingClientRect()); setOpen(!open); }} data-testid={`${testid}-trigger`}>
        <span className={`truncate text-sm ${value ? "" : "text-ink-soft"}`}>{options.find((o) => o.value === value)?.label ?? value ?? placeholder}</span>
        <ChevronDown size={14} className="shrink-0 text-ink-soft" />
      </button>
      {open && rect && (
        <div style={{ position: "fixed", ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }), left: rect.left, width: Math.max(rect.width, 220) }} className="z-50 rounded-lg border border-line bg-white text-ink shadow-lg">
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
