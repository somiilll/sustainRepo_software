import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Library as LibIcon } from "lucide-react";
import { api } from "../api";
import { Badge, Drawer, Loading, PageHeader, Segmented } from "../../ui";
import { EsrsTags, Hint, ThemeDot, usePeriods } from "../shared";
export default function Library() {
    const [theme, setTheme] = useState("All");
    const [open, setOpen] = useState(null);
    const periods = usePeriods();
    const lib = useQuery({ queryKey: ["library"], queryFn: () => api.get("/library") });
    const fam = useQuery({ queryKey: ["family", open, periods.current], queryFn: () => api.get(`/library/${open}?fy=${encodeURIComponent(periods.current)}`), enabled: !!open && periods.ready });
    const rows = (lib.data?.families ?? []).filter((f) => theme === "All" || (theme === "Sector-specific" ? f.kind === "sector" : f.kind === "gri" && f.theme === theme));
    return (<div>
      <PageHeader icon={<LibIcon size={22}/>} title="GRI Topic Library" subtitle="Topic standards and the KPI ids they switch on"/>
      <div className="space-y-4 p-6">
        <Hint>KPI ids follow the form <code>305-1: 2016</code>. Only ids and short titles are stored - GRI's wording is not reproduced. Shows the standards that are active today, generated from your full set of GRI Standards, plus the topics of sector standards GRI 11-14 that have no topic standard of their own.</Hint>
        <Segmented value={theme} onChange={setTheme} options={["All", "Environment", "Social", "Governance", "Economic", "Sector-specific"].map((v) => ({ value: v, label: v }))}/>
        <div className="card overflow-x-auto">
          {lib.isLoading ? <Loading /> : (<table className="w-full">
              <thead><tr>{["Topic", "Standard", "Theme", "Disclosures", "ESRS"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{rows.map((f) => (<tr key={f.family} className="cursor-pointer hover:bg-gray-50/70" onClick={() => setOpen(f.family)}>
                  <td className="td font-medium">{f.title}</td><td className="td">{f.standard}:{f.year}</td>
                  <td className="td"><span className="flex items-center gap-2"><ThemeDot theme={f.theme}/>{f.theme}</span></td>
                  <td className="td tabular-nums">{f.disclosure_count}</td><td className="td"><EsrsTags tags={f.esrs}/></td>
                </tr>))}</tbody>
            </table>)}
        </div>
      </div>
      {open && (<Drawer title={fam.data ? `${fam.data.title} (GRI ${open})` : "Loading…"} onClose={() => setOpen(null)}>
          {fam.data && (<div className="space-y-4">
              {fam.data.versions.map((v) => (<div key={v.standard + v.year}>
                  <div className="mb-2 flex items-center gap-2"><h4 className="font-semibold">{v.standard}:{v.year}</h4><Badge tone="green">Active</Badge></div>
                  {v.disclosures.length ? <ul className="divide-y divide-line/70 rounded-lg border border-line">{v.disclosures.map((d) => <li key={d.id} className="flex gap-3 px-3 py-2 text-sm"><code className="shrink-0 text-xs">{d.id}</code><span>{d.title}</span></li>)}</ul>
                        : <p className="text-sm text-ink-soft">Narrative topic: only the management-approach disclosure (GRI 3-3) applies.</p>}
                </div>))}
            </div>)}
        </Drawer>)}
    </div>);
}
