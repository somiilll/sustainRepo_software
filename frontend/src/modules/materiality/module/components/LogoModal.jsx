import { useQuery } from "@tanstack/react-query";
import { api, SUSTAINREPO_LOGO } from "../api";
/** The organisation's logo (taken from the organisation profile) as a data URL, or null. */
export function useOrgLogo() {
    return useQuery({ queryKey: ["org-logo"], queryFn: () => api.get("/org/logo") });
}
export function LogoTile({ logo, size = 44 }) {
    return (<span className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white" style={{ width: size, height: size }}>
      <img src={logo || SUSTAINREPO_LOGO} alt={logo ? "Organisation logo" : "SustainRepo"} className="h-full w-full object-contain p-1"/>
    </span>);
}
