import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { api } from "./api";
import { CapDetail, CapList } from "./pages/Caps";
import Certificate from "./pages/Certificate";
import Compare from "./pages/Compare";
import History from "./pages/History";
import TaskBuilder from "./pages/TaskBuilder";
import Tasks from "./pages/Tasks";
import Verify from "./pages/Verify";

const B = "/supplier-assessment/pcf-supplier";
const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

function TaskBuilderFresh() {
  const { id } = useParams();
  return <TaskBuilder key={id} />;
}

function CustomerSwitch() {
  const me = useQuery({ queryKey: ["vc-supplier-me"], queryFn: () => api.get("/supplier/me") });
  const list = me.data?.customers || [];
  if (list.length < 2) return null;
  const current = me.data.customer.id;
  const change = e => {
    sessionStorage.setItem("vc-customer", e.target.value);
    qc.clear();
    window.location.reload();
  };
  return (
    <div className="mb-4 flex items-center gap-2 text-sm text-slate-600" data-testid="vc-customer-switch">
      Requests from
      <select className="rounded-lg border border-slate-200 bg-white px-2 py-1" value={current} onChange={change}>
        {list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
  );
}

export function ValueChainPublicPage() {
  return (
    <QueryClientProvider client={qc}>
      <div className="cbam-root"><Verify /></div>
    </QueryClientProvider>
  );
}

export default function ValueChainSupplierModule() {
  return (
    <QueryClientProvider client={qc}>
      <div className="cbam-root pt-3" data-testid="value-chain-supplier-module">
        <CustomerSwitch />
        <Routes>
          <Route index element={<Tasks />} />
          <Route path="tasks/:id" element={<TaskBuilderFresh />} />
          <Route path="compare" element={<Compare />} />
          <Route path="certificate/:id" element={<Certificate />} />
          <Route path="history" element={<History />} />
          <Route path="caps" element={<CapList />} />
          <Route path="caps/:id" element={<CapDetail />} />
          <Route path="*" element={<Navigate to={B} replace />} />
        </Routes>
      </div>
    </QueryClientProvider>
  );
}
