import { useState } from "react";

/** Pointer dragging of nodes inside a canvas element. The new position is saved once, when the pointer is released. */
export function useNodeDrag(canvasRef, positions, onCommit) {
  const [drag, setDrag] = useState(null);
  const origin = (e) => {
    const c = canvasRef.current, r = c.getBoundingClientRect();
    return { x: e.clientX - r.left + c.scrollLeft, y: e.clientY - r.top + c.scrollTop };
  };
  const clamp = (v) => Math.max(0, v);
  return {
    position: (id) => (drag?.id === id ? drag : positions[id]),
    start: (e, id) => {
      if (e.target.closest("[data-nodrag]")) return;
      const o = origin(e), p = positions[id];
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id, ...p, off: { x: o.x - p.x, y: o.y - p.y } });
    },
    move: (e) => {
      if (!drag) return;
      const o = origin(e);
      setDrag({ ...drag, x: clamp(o.x - drag.off.x), y: clamp(o.y - drag.off.y) });
    },
    end: () => {
      if (drag) onCommit(drag.id, { x: drag.x, y: drag.y });
      setDrag(null);
    },
  };
}
