import { Download, FileText, Maximize2, ZoomIn, ZoomOut } from "lucide-react";

function Btn({ onClick, label, testid, children }) {
  return <button className="btn-outline rounded-full" onClick={onClick} aria-label={label} title={label} data-testid={testid}>{children}</button>;
}

/** Zoom, fit and download controls above the diagram. */
export function DiagramToolbar({ scale, onZoom, onFit, onActual, onPng, onPdf }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5" data-testid="diagram-toolbar">
      <Btn onClick={() => onZoom(1 / 1.2)} label="Zoom out" testid="diagram-zoom-out"><ZoomOut size={15} /></Btn>
      <span className="w-12 text-center text-xs text-slate-500" data-testid="diagram-zoom-level">{Math.round(scale * 100)}%</span>
      <Btn onClick={() => onZoom(1.2)} label="Zoom in" testid="diagram-zoom-in"><ZoomIn size={15} /></Btn>
      <Btn onClick={onFit} label="Fit to screen" testid="diagram-fit"><Maximize2 size={15} />Fit</Btn>
      <Btn onClick={onActual} label="Actual size" testid="diagram-actual">100%</Btn>
      <div className="ml-auto flex gap-2">
        <Btn onClick={onPng} label="Download PNG" testid="diagram-download-png"><Download size={15} />PNG</Btn>
        <Btn onClick={onPdf} label="Download PDF" testid="diagram-download-pdf"><FileText size={15} />PDF</Btn>
      </div>
    </div>
  );
}
