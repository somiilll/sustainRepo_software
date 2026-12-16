import { useState } from "react";

/** Pointer dragging of nodes inside a canvas element. The new position is saved once, when the pointer is released. */
export function useNodeDrag(canvasRef, positions, onCommit) {
  const [drag, setDrag] = useState(null);
  const rect = () => canvasRef.current.getBoundingClientRect();
  const clamp = (v) => Math.max(0, v);
  return {
    position: (id) => (drag?.id === id ? drag : positions[id]),
    start: (e, id) => {
      if (e.target.closest("[data-nodrag]")) return;
      const r = rect(), p = positions[id];
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id, ...p, off: { x: e.clientX - r.left - p.x, y: e.clientY - r.top - p.y } });
    },
    move: (e) => {
      if (!drag) return;
      const r = rect();
      setDrag({ ...drag, x: clamp(e.clientX - r.left - drag.off.x), y: clamp(e.clientY - r.top - drag.off.y) });
    },
    end: () => {
      if (drag) onCommit(drag.id, { x: drag.x, y: drag.y });
      setDrag(null);
    },
  };
}
