import { useQuery } from "@tanstack/react-query";
import { api } from "../api";

/** The GHG records of the facility behind a run or installation. */
export function useGhgRecords(doc) {
  const q = useQuery({ queryKey: ["ghg-records", doc.facility_id], queryFn: () => api.get(`/platform/emission-records/${doc.facility_id}`), enabled: !!doc.facility_id });
  return q.data ?? [];
}
