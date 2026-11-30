import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";
import { ReadOnlyContext } from "../shared/ui";
import { useAuth } from "../../../contexts/AuthContext";
import Assignments from "./pages/Assignments";
import Dashboard from "./pages/Dashboard";
import Engagement from "./pages/Engagement";
import Factors from "./pages/Factors";
import ProductDetail from "./pages/ProductDetail";
import Products from "./pages/Products";
import Report from "./pages/Report";
import Review from "./pages/Review";
import Simulator from "./pages/Simulator";
import { CapDetail } from "./pages/Caps";

const B = "/supplier-assessment/pcf";
export const vcQueryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

export default function ValueChainCustomerModule() {
  const { user } = useAuth();
  const readOnly = !["admin", "super_admin"].includes(user?.role);
  return (
    <QueryClientProvider client={vcQueryClient}>
      <ReadOnlyContext.Provider value={readOnly}>
        <div className="cbam-root pt-3" data-testid="value-chain-module">
          {readOnly && <div className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800" data-testid="vc-read-only-banner">Read-only: only organization admins can change PCF data.</div>}
          <Routes>
            <Route index element={<Navigate to={`${B}/analysis`} replace />} />
            <Route path="analysis" element={<Dashboard />} />
            <Route path="products" element={<Products />} />
            <Route path="products/:id" element={<ProductDetail />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="review/:id" element={<Review />} />
            <Route path="caps" element={<Navigate to={`${B}/suppliers?tab=caps`} replace />} />
            <Route path="caps/:id" element={<CapDetail />} />
            <Route path="simulator" element={<Simulator />} />
            <Route path="report" element={<Report />} />
            <Route path="workflow" element={<Navigate to={`${B}/suppliers?tab=workflow`} replace />} />
            <Route path="suppliers" element={<Engagement />} />
            <Route path="factors" element={<Factors />} />
            <Route path="outbox" element={<Navigate to={`${B}/suppliers?tab=outbox`} replace />} />
            <Route path="*" element={<Navigate to={`${B}/analysis`} replace />} />
          </Routes>
        </div>
      </ReadOnlyContext.Provider>
    </QueryClientProvider>
  );
}
