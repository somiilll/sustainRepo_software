/**
 * The ONLY export SustainRepo needs to mount:
 *   <Route path="/pilot/*" element={<PilotModule getToken={() => auth.token} />} />
 * It brings its own data layer and talks to /api/pilot.
 */
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";
import { setTokenProvider } from "./api";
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
/** The shared Documents page: open to everyone; uploading is limited per module on the page itself. */
export function DocumentsModule({ getToken }) {
    useEffect(() => setTokenProvider(getToken ?? null), [getToken]);
    return (<QueryClientProvider client={qc}>
      <div className="pilot-root h-full" data-testid="pilot-module">
      <Routes>
        <Route index element={<Documents />}/>
      </Routes>
      </div>
    </QueryClientProvider>);
}
export default function PilotModule({ getToken }) {
    useEffect(() => setTokenProvider(getToken ?? null), [getToken]);
    return (<QueryClientProvider client={qc}>
      <div className="pilot-root h-full" data-testid="pilot-module">
      <Routes>
        <Route index element={<Ask />}/>
        <Route path="a/:answerId" element={<Ask />}/>
        <Route path="documents" element={<Navigate to="/documents" replace/>}/>
        <Route path="history" element={<Navigate to="/pilot" replace/>}/>
      </Routes>
      </div>
    </QueryClientProvider>);
}
