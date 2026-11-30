import { Handshake } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { PageHeader, cx } from "../../shared";
import { CapList } from "./Caps";
import Outbox from "./Outbox";
import { Embedded } from "./Section";
import Suppliers from "./Suppliers";
import Workflow from "./Workflow";
export const TABS = [{
  id: "suppliers",
  label: "Suppliers & access",
  hint: "Sign-in uses the platform login",
  el: <Suppliers />
}, {
  id: "caps",
  label: "CAPs",
  hint: "Corrective action plans",
  el: <CapList />
}, {
  id: "outbox",
  label: "Outbox",
  hint: "Every e-mail sent",
  el: <Outbox />
}, {
  id: "workflow",
  label: "Workflow",
  hint: "Due dates, reminders, rules",
  el: <Workflow />
}];
/** Everything about working with suppliers in one place: access, CAPs, messages and the workflow rules. */
export default function Engagement() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(t => t.id === params.get("tab")) || TABS[0];
  return <>
      <PageHeader icon={<Handshake size={22} />} title="Supplier engagement" subtitle="Access, corrective action plans, messages and workflow rules" />
      <div className="-mt-2 mb-5 flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map(t => <button key={t.id} onClick={() => setParams(t.id === "suppliers" ? {} : {
        tab: t.id
      }, {
        replace: true
      })} className={cx("-mb-px border-b-2 px-4 py-2 text-sm font-medium", tab.id === t.id ? "border-brand-800 text-brand-800" : "border-transparent text-slate-500 hover:text-slate-800")}>{t.label}</button>)}
        <span className="ml-auto self-center pb-1 text-xs text-slate-400">{tab.hint}</span>
      </div>
      <Embedded.Provider value={true}><div key={tab.id}>{tab.el}</div></Embedded.Provider>
    </>;
}