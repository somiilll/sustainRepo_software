import { useQuery } from "@tanstack/react-query";
import { ChevronDown, History as HistoryIcon } from "lucide-react";
import { useState } from "react";
import { Card, cx, fmtDateTime } from "../shared";
import { api } from "./api";

/** Plain-English names for the logged actions. Unknown ones fall back to a cleaned-up code. */
const LABEL = {
  "product.created": "Product created",
  "product.updated": "Product details changed",
  "product.deleted": "Product deleted",
  "line.added": "Item added to the product",
  "allocation.saved": "Supplier split or prices saved",
  "assignments.created": "Tasks sent to suppliers",
  "pcf.submitted": "Supplier submitted a footprint",
  "pcf.override": "Factors changed by reviewer",
  "pcf.approved": "Footprint approved",
  "pcf.rejected": "Footprint sent back",
  "task.escalated": "Task escalated (overdue)",
  "supplier.created": "Supplier added",
  "supplier.updated": "Supplier details changed",
  "supplier.active": "Supplier enabled",
  "supplier.disabled": "Supplier disabled",
  "supplier_user.invited": "User invited",
  "supplier_user.active": "User enabled",
  "supplier_user.disabled": "User disabled",
  "supplier_user.accepted_invite": "User accepted the invite",
  "factor.saved": "Factor saved",
  "factor.deactivated": "Factor switched off",
  "factor.starter_loaded": "Starter factors loaded",
  "factor.imported": "Factors imported from file",
  "settings.saved": "Settings saved",
  "cap.created": "CAP opened"
};
const label = a => LABEL[a] || a.replace(/[._]/g, " ").replace(/^\w/, c => c.toUpperCase());
const DETAIL_SKIP = new Set(["product"]);
function detail(d = {}) {
  return Object.entries(d).filter(([k, v]) => !DETAIL_SKIP.has(k) && v !== "" && v != null && typeof v !== "object").map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "boolean" ? v ? "yes" : "no" : v}`).join(" · ");
}

/**
 * Who changed what and when, shown next to the data it belongs to.
 * targets: ids of the records (product, its items, an assignment ...). prefix: action groups ("supplier,supplier_user").
 */
export function History({
  targets,
  prefix,
  title = "History",
  subtitle = "Changes with time and person",
  showTarget,
  className,
  open: open0 = false
}) {
  const [open, setOpen] = useState(open0);
  const qs = new URLSearchParams();
  if (targets?.length) qs.set("targets", targets.join(","));
  if (prefix) qs.set("prefix", prefix);
  const q = useQuery({
    queryKey: ["history", qs.toString()],
    queryFn: () => api.get(`/customer/audit?${qs}`),
    enabled: open
  });
  const rows = q.data || [];
  return <Card className={className} title={<button onClick={() => setOpen(!open)} className="flex items-center gap-2"><HistoryIcon size={16} className="text-slate-400" />{title}
      <ChevronDown size={16} className={cx("text-slate-400 transition", open && "rotate-180")} /></button>} subtitle={subtitle}>
      {!open ? <button onClick={() => setOpen(true)} className="text-sm font-medium text-brand-700 hover:underline">Show changes</button> : !q.data ? <div className="text-sm text-slate-500">Loading...</div> : rows.length === 0 ? <div className="text-sm text-slate-500">No changes recorded yet.</div> : <ol className="relative max-h-[360px] space-y-3 overflow-y-auto border-l border-slate-200 pl-4">
            {rows.map(r => <li key={r.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand-600 ring-2 ring-white" />
                <div className="text-sm font-medium text-slate-900">{label(r.action)}{showTarget && r.target_name && <span className="font-normal text-slate-600"> · {r.target_name}</span>}</div>
                <div className="text-xs text-slate-500">{fmtDateTime(r.created_at)} · {r.actor}</div>
                {detail(r.detail) && <div className="text-xs text-slate-600">{detail(r.detail)}</div>}
              </li>)}
          </ol>}
    </Card>;
}