import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Trash2 } from "lucide-react";
import { api, readImage, SUSTAINREPO_LOGO } from "../api";
import { ErrorNote, FormSection, Modal } from "../../ui";
/** Small org-logo hook: the stored logo (data URL) or null. */
export function useOrgLogo() {
    return useQuery({ queryKey: ["org-logo"], queryFn: () => api.get("/org/logo") });
}
export function LogoTile({ logo, size = 44 }) {
    return (<span className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white" style={{ width: size, height: size }}>
      <img src={logo || SUSTAINREPO_LOGO} alt={logo ? "Organisation logo" : "SustainRepo"} className="h-full w-full object-contain p-1"/>
    </span>);
}
export default function LogoModal({ onClose }) {
    const qc = useQueryClient();
    const cur = useOrgLogo();
    const input = useRef(null);
    const [picked, setPicked] = useState(null);
    const [err, setErr] = useState(null);
    const done = () => { qc.invalidateQueries({ queryKey: ["org-logo"] }); qc.invalidateQueries({ queryKey: ["analysis"] }); };
    const save = useMutation({ mutationFn: () => api.put("/org/logo", { data_url: picked }), onSuccess: () => { done(); onClose(); } });
    const remove = useMutation({ mutationFn: () => api.del("/org/logo"), onSuccess: () => { done(); onClose(); } });
    const shown = picked ?? cur.data?.logo ?? null;
    return (<Modal title="Organisation logo" onClose={onClose} wide={false}>
      <FormSection title="Your logo" subtitle="Shown on report covers, stakeholder survey pages and the Analysis page. PNG, JPEG, WebP or SVG up to 1.5 MB (PNG or JPEG appear on the PDF report).">
        <div className="flex flex-col items-center gap-4">
          <div className="flex h-36 w-36 items-center justify-center rounded-2xl border border-line bg-white p-3">
            <img src={shown || SUSTAINREPO_LOGO} alt="Logo preview" className="max-h-full max-w-full object-contain"/>
          </div>
          {!shown && <p className="text-xs text-ink-soft">No logo uploaded yet - the SustainRepo mark is shown meanwhile.</p>}
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={async (e) => { setErr(null); const f = e.target.files?.[0]; if (!f)
        return; try {
        setPicked(await readImage(f));
    }
    catch (x) {
        setErr(x);
    } }}/>
          <button className="btn-outline" onClick={() => input.current?.click()}><ImagePlus size={15}/> Choose an image</button>
        </div>
      </FormSection>
      <ErrorNote error={err ?? save.error ?? remove.error}/>
      <div className="flex justify-between gap-3">
        <div>{cur.data?.logo && !picked && <button className="btn-ghost text-red-600" onClick={() => remove.mutate()}><Trash2 size={14}/> Remove logo</button>}</div>
        <div className="flex gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!picked || save.isPending} onClick={() => save.mutate()}>Save logo</button></div>
      </div>
    </Modal>);
}
