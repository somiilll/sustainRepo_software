import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes } from "react-router-dom";
import { setTokenProvider } from "./api";
import Analysis from "./pages/Analysis";
import Assessments from "./pages/Assessments";
import Workspace from "./pages/Workspace";
import ScopePage from "./pages/ScopePage";
import Library from "./pages/Library";
import Methodology from "./pages/Methodology";
import SurveyPage, { SharedSurveyPage } from "./pages/SurveyPage";
import PanelPage from "./pages/PanelPage";
const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });
export function MaterialityPublicPage({ children }) {
    return (<QueryClientProvider client={qc}>
      <div className="ma-root min-h-screen bg-canvas">{children}</div>
    </QueryClientProvider>);
}
export default function MaterialityModule({ getToken }) {
    useEffect(() => setTokenProvider(getToken ?? null), [getToken]);
    return (<QueryClientProvider client={qc}>
      <div className="ma-root" data-testid="materiality-module">
      <Routes>
        <Route index element={<Analysis />}/>
        <Route path="assessments" element={<Assessments />}/>
        <Route path="a/:id" element={<Workspace />}/>
        <Route path="scope" element={<ScopePage />}/>
        <Route path="library" element={<Library />}/>
        <Route path="method" element={<Methodology />}/>
      </Routes>
      </div>
    </QueryClientProvider>);
}
export { SurveyPage, SharedSurveyPage, PanelPage, qc as materialityQueryClient };
export { useReportingScope } from "./useReportingScope";
