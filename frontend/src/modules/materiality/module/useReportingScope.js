/**
 * For the HOST app (SustainRepo KPI / reporting screens): decide which KPIs to show.
 *
 *   const { gated, isInScope, scope } = useReportingScope("FY2026-27");
 *   kpis.filter((k) => isInScope(k.griId))      // e.g. "201-1: 2016"
 *
 * When no assessment is approved for the FY, `gated` is false and isInScope() is always true (show everything).
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
export function useReportingScope(fy) {
    const q = useQuery({ queryKey: ["scope", fy], queryFn: () => api.get(`/scope?fy=${encodeURIComponent(fy)}`) });
    const ids = new Set(q.data?.match_ids ?? []);
    const gated = !!q.data?.approved;
    return { scope: q.data, loading: q.isLoading, gated, isInScope: (kpiId) => !gated || ids.has(kpiId) };
}
