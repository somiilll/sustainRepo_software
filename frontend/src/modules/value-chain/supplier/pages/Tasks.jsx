import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Card, Empty, PageHeader, STATUS_TONE, fmtDate } from "../../shared";
import { api } from "../api";
export default function Tasks() {
  const q = useQuery({
    queryKey: ["tasks"],
    queryFn: () => api.get("/supplier/tasks")
  });
  return <>
      <PageHeader icon={<ClipboardList size={22} />} title="My tasks" subtitle="Items your customer asks you to measure. Open one and answer step by step." />
      {q.data?.length === 0 && <Empty title="No tasks assigned yet">When your customer assigns an item to you, it will appear here.</Empty>}
      <div className="grid gap-4 md:grid-cols-2">
        {q.data?.map(t => <Link key={t.id} to={`/supplier-assessment/pcf-supplier/tasks/${t.id}`}>
            <Card accent={t.status === "Returned" ? "#ef4444" : t.status === "Approved" ? "#10b981" : "#3b82f6"} className="h-full transition hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-semibold text-slate-900">{t.item.name}</div>
                  <div className="text-xs text-slate-500">{t.item.part_number || "no part number"} · per {t.item.declared_unit}</div>
                </div>
                <Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{
              width: `${t.status === "Approved" || t.status === "Submitted" ? 100 : t.progress * 100}%`
            }} /></div>
              <div className="mt-2 flex justify-between text-xs text-slate-500">
                <span>{t.status === "Approved" || t.status === "Submitted" ? "Done" : `${Math.round(t.progress * 100)}% filled`}</span>
                <span className={t.overdue ? "font-medium text-red-600" : ""}>Due {fmtDate(t.due_date)}{t.overdue && " · overdue"}</span>
              </div>
              {t.status === "Approved" && <div className="mt-3 text-xs font-medium text-brand-700">Approved. Your comparison and certificate are under "How you compare".</div>}
              {t.last_comment && t.status === "Returned" && <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-800">Your customer wrote: {t.last_comment.comment}</p>}
            </Card>
          </Link>)}
      </div>
    </>;
}