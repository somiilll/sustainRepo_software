import { useQuery } from "@tanstack/react-query";
import { BookOpenText, Coins, FileText, Handshake, MessageSquareText, Plus, Wallet } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ErrorNote, KpiCard, Loading, PageHeader } from "../../ui";
const ICON = {
    "documents.read": <FileText size={15}/>, "repo_pilot.ask": <MessageSquareText size={15}/>, "peers.extract": <Handshake size={15}/>, "peers.briefing": <Handshake size={15}/>,
};
const n = (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
export default function Credits() {
    const usage = useQuery({ queryKey: ["usage"], queryFn: () => api.get("/usage") });
    const u = usage.data;
    return (<div className="h-full overflow-y-auto">
      <PageHeader icon={<Coins size={22}/>} title="Credits" subtitle="What reading documents, asking questions and peer extraction have used. The balance is shared with OCR extraction."/>
      <div className="space-y-5 px-7 py-6">
        <ErrorNote error={usage.error}/>
        {usage.isLoading || !u ? <Loading label="Loading usage"/> : (<>
            <div className="grid gap-4 md:grid-cols-3">
              <KpiCard label="Credits left" value={n(u.balance)} unit="credits" icon={<Wallet size={17}/>} accent={u.balance > 0 ? "green" : "red"} bar={u.granted ? u.balance / u.granted : 0}/>
              <KpiCard label="Used so far" value={n(u.used)} unit="credits" icon={<Coins size={17}/>} accent="blue"/>
              <KpiCard label="Added in total" value={n(u.granted)} unit="credits" icon={<Plus size={17}/>} accent="slate"/>
            </div>
            <div className="card overflow-hidden">
              <div className="border-b border-line px-5 py-3 text-[15px] font-semibold">By feature</div>
              <table className="w-full">
                <thead><tr><th className="th">Feature</th><th className="th text-right">Times used</th><th className="th text-right">Credits</th><th className="th text-right">Average each</th></tr></thead>
                <tbody>
                  {u.by_feature.map((f) => (<tr key={f.feature}>
                      <td className="td"><span className="inline-flex items-center gap-2 font-medium"><span className="text-ink-soft">{ICON[f.feature]}</span>{f.label}</span></td>
                      <td className="td text-right tabular-nums">{f.events}</td>
                      <td className="td text-right font-semibold tabular-nums">{n(f.credits)}</td>
                      <td className="td text-right tabular-nums text-ink-soft">{f.average === null ? "–" : n(f.average)}</td>
                    </tr>))}
                </tbody>
              </table>
            </div>
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-5 py-3 text-[15px] font-semibold"><BookOpenText size={16}/> Activity</div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr><th className="th">When</th><th className="th">What</th><th className="th">Detail</th><th className="th">By</th><th className="th text-right">Credits</th></tr></thead>
                  <tbody>
                    {u.events.map((e) => (<tr key={e.id}>
                        <td className="td text-ink-soft">{fmt.dateTime(e.at)}</td>
                        <td className="td">{e.type === "grant" ? <Badge tone="green">Credits added</Badge> : <span className="font-medium">{u.feature_labels[e.feature ?? ""] ?? e.feature}</span>}</td>
                        <td className="td max-w-[420px] truncate whitespace-nowrap text-ink-soft" title={e.detail ?? e.note}>
                          {e.type === "grant" ? e.note : e.detail}{e.pages ? ` · ${e.pages} pages read` : ""}
                        </td>
                        <td className="td text-ink-soft">{e.user}</td>
                        <td className={`td text-right font-semibold tabular-nums ${e.type === "grant" ? "text-green-700" : ""}`}>
                          {e.type === "grant" ? "+" : "−"}{n(e.credits)}{e.estimated && <span className="ml-1 text-[11px] font-normal text-amber-700" title="Charged at the default rate because the model is not in the price list">est.</span>}
                        </td>
                      </tr>))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-[12.5px] text-ink-soft">
              1 credit = $0.001 of provider cost at list prices. A failed AI call and a file already read cost nothing. The Add credits button is for testing; in the live app credits come from billing.
            </p>
          </>)}
      </div>
    </div>);
}
