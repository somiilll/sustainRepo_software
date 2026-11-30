import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes } from "react-router-dom";
import { useAuth } from "../../../contexts/AuthContext";
import { ReadOnlyContext } from "../ui";
import Analytics from "./pages/Analytics";
import Products from "./pages/Products";
import ProductDetail from "./pages/ProductDetail";
import Factors from "./pages/Factors";
import Methodology from "./pages/Methodology";

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});
export default function PcfModule() {
  const { user } = useAuth();
  const readOnly = !["admin", "super_admin"].includes(user?.role);
  return (
    <QueryClientProvider client={qc}>
      <ReadOnlyContext.Provider value={readOnly}>
        <div className="cbam-root" data-testid="pcf-module">
          <Routes>
            <Route index element={<Analytics />} />
            <Route path="products" element={<Products />} />
            <Route path="products/:id" element={<ProductDetail />} />
            <Route path="factors" element={<Factors />} />
            <Route path="settings" element={<Methodology />} />
          </Routes>
        </div>
      </ReadOnlyContext.Provider>
    </QueryClientProvider>
  );
}

export { qc as pcfQueryClient };