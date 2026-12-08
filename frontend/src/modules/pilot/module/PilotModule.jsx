/**
 * The ONLY export SustainRepo needs to mount:
 *   <Route path="/pilot/*" element={<PilotModule getToken={() => auth.token} />} />
 * It brings its own data layer and talks to /api/pilot.
 */
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";
import { setTokenProvider } from "./api";
import { useModuleAccess } from "../../../hooks/useModuleAccess";
import { ModuleUnavailableState } from "../../../components/ModuleUnavailableState";
export { clearPilotSession } from "./lib/session";
import Ask from "./pages/Ask";
import Documents from "./pages/Documents";
import Peers from "./pages/Peers";
const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });
/** Second mount point, same data layer: <Route path="/peers/*" element={<PeersModule getToken={...} />} /> */
export function PeersModule({ getToken }) {
    useEffect(() => setTokenProvider(getToken ?? null), [getToken]);
    return (<QueryClientProvider client={qc}>
      <div className="pilot-root h-full" data-testid="pilot-module">
      <Routes>
        <Route index element={<Peers />}/>
      </Routes>
      </div>
    </QueryClientProvider>);
}
function DocumentsGate() {
    const { hasAccess, loading } = useModuleAccess();
    if (loading)
        return null;
    return hasAccess("repo_pilot.data_retrieval") ? <Documents /> : <ModuleUnavailableState moduleName="Repo-Pilot Documents"/>;
}
export default function PilotModule({ getToken }) {
    useEffect(() => setTokenProvider(getToken ?? null), [getToken]);
    return (<QueryClientProvider client={qc}>
      <div className="pilot-root h-full" data-testid="pilot-module">
      <Routes>
        <Route index element={<Ask />}/>
        <Route path="a/:answerId" element={<Ask />}/>
        <Route path="documents" element={<DocumentsGate />}/>
        <Route path="history" element={<Navigate to="/pilot" replace/>}/>
      </Routes>
      </div>
    </QueryClientProvider>);
}
