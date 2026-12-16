import { useState } from "react";

const nodeIdAt = (e, except) => document.elementsFromPoint(e.clientX, e.clientY)
  .map((el) => el.closest?.("[data-node-id]")?.dataset.nodeId).find((id) => id && id !== except) ?? null;

/** Drag from a process handle to another process to join them. Calls onConnect(fromId, toId) when released on a process. */
export function useLinkDrag(canvasRef, onConnect) {
  const [link, setLink] = useState(null);
  const point = (e) => {
    const c = canvasRef.current, r = c.getBoundingClientRect();
    return { x: e.clientX - r.left + c.scrollLeft, y: e.clientY - r.top + c.scrollTop };
  };
  const handlers = (id) => ({
    onPointerDown: (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setLink({ from: id, ...point(e), hover: null }); },
    onPointerMove: (e) => { if (link?.from === id) setLink({ ...link, ...point(e), hover: nodeIdAt(e, id) }); },
    onPointerUp: (e) => {
      if (link?.from !== id) return;
      const to = nodeIdAt(e, id);
      if (to) onConnect(id, to);
      setLink(null);
    },
  });
  return { link, handlers };
}
