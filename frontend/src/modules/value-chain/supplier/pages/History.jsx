import { useQuery } from "@tanstack/react-query";
import { History as HistoryIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, Empty, PageHeader, fmtDateTime } from "../../shared";
import { api } from "../api";
export default function History() {
  const q = useQuery({
    queryKey: ["history"],
    queryFn: () => api.get("/supplier/history")
  });
  return <>
      <PageHeader icon={<HistoryIcon size={22} />} title="History" subtitle="Everything that happened on your tasks, with your customer's comments" />
      {q.data?.length === 0 && <Empty title="Nothing yet" />}
      {!!q.data?.length && <Card>
          <ul className="divide-y divide-slate-100">
            {q.data.map((h, i) => <li key={i} className="py-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span><Link className="font-medium text-brand-700 underline" to={`/supplier-assessment/pcf-supplier/tasks/${h.task_id}`}>{h.item}</Link> · {h.event}</span>
                  <span className="text-xs text-slate-500">{fmtDateTime(h.at)}</span>
                </div>
                {h.comment && <p className="mt-1 rounded-lg bg-slate-50 p-2 text-slate-700">{h.comment}</p>}
              </li>)}
          </ul>
        </Card>}
    </>;
}