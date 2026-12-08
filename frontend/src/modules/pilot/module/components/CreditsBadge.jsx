import { useQuery } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
const fmtCr = (n) => (n == null ? "-" : Number(n).toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 }));
/** Credits left, shown the same way as on the OCR upload page. */
export function CreditsBadge() {
    const navigate = useNavigate();
    const usage = useQuery({ queryKey: ["usage"], queryFn: () => api.get("/usage") });
    const balance = usage.data?.balance;
    if (balance === undefined)
        return null;
    return (<button type="button" onClick={() => navigate("/credits-usage")} className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2 text-sm shadow-sm" data-testid="pilot-credits-badge">
      <Coins className="h-4 w-4 text-amber-600"/><b>{fmtCr(balance)}</b> credits left
    </button>);
}
