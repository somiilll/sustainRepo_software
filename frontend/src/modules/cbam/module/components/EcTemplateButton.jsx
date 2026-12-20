import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { api } from "../api";

/** Downloads the run in the European Commission's operator emissions report workbook. It takes a while to build. */
export function EcTemplateButton({ id, year }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async () => {
    setBusy(true); setErr("");
    try { await api.download(`/installations/${id}/ec-template.xlsx`, `CBAM_operator_emissions_report_${year}.xlsx`); } catch (e) { setErr(e.message || "Download failed"); }
    setBusy(false);
  };
  return (
    <>
      <button className="btn-outline rounded-full" onClick={run} disabled={busy} data-testid="download-ec-template">
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}{busy ? "Preparing template…" : "CBAM Communication template (Excel)"}</button>
      {err && <span className="self-center text-xs text-red-600" data-testid="ec-template-error">{err}</span>}
    </>
  );
}
