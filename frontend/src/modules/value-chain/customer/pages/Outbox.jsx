import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useState } from "react";
import { Badge, Card, Empty, fmtDateTime } from "../../shared";
import { api } from "../api";
import { Header } from "./Section";
export default function Outbox() {
  const q = useQuery({
    queryKey: ["outbox"],
    queryFn: () => api.get("/customer/outbox")
  });
  const [open, setOpen] = useState("");
  return <>
      <Header icon={<Mail size={22} />} title="Outbox" subtitle="No SMTP is set up yet. Every e-mail the system would send is kept here, with its link." />
      {q.data?.length === 0 && <Empty title="No messages yet">Invite a supplier user to see the first one.</Empty>}
      <div className="space-y-3">
        {q.data?.map(m => <Card key={m.id}>
            <button className="flex w-full items-start justify-between gap-4 text-left" onClick={() => setOpen(open === m.id ? "" : m.id)}>
              <div>
                <div className="font-medium text-slate-900">{m.subject}</div>
                <div className="text-xs text-slate-500">To {m.to} · {fmtDateTime(m.created_at)}</div>
              </div>
              <Badge tone={m.kind === "invite" ? "blue" : "slate"}>{m.kind}</Badge>
            </button>
            {open === m.id && <div className="mt-3 space-y-2 border-t pt-3">
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700">{m.body}</pre>
                {m.link && <a className="text-sm font-medium text-brand-700 underline" href={m.link} target="_blank" rel="noreferrer">Open link</a>}
              </div>}
          </Card>)}
      </div>
    </>;
}