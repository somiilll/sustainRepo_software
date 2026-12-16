import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { api } from "../api";
import { ErrorNote, Field, FormSection, Modal } from "../../ui";
import { CnSelect } from "./CnSelect";

export function InstallationForm({ title, submitLabel, initial, onClose, onSave }) {
  const fac = useQuery({ queryKey: ["facilities"], queryFn: () => api.get("/platform/facilities") });
  const [f, setF] = useState({ facility_id: initial?.facility_id ?? "", cn_codes: initial?.cn_codes ?? [] });
  const m = useMutation({ mutationFn: () => onSave(f) });
  return (
    <Modal title={title} onClose={onClose} wide={false}>
      <FormSection title="Installation details" subtitle="Link a SustainRepo facility and choose the CBAM goods it makes.">
        <div className="space-y-4">
          <Field label="Facility" required icon={<Building2 size={15} />}>
            <select className="input" value={f.facility_id} onChange={(e) => setF({ ...f, facility_id: e.target.value })} data-testid="installation-facility-select">
              <option value="">Select facility</option>
              {fac.data?.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.country})</option>)}
            </select>
          </Field>
          <Field label="CN codes" required hint="You can choose more than one. Search by code or by description.">
            <CnSelect multiple value={f.cn_codes} onChange={(cn_codes) => setF({ ...f, cn_codes })} testid="installation-cn-select" />
          </Field>
        </div>
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3">
        <button className="btn-outline rounded-full" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!f.facility_id || !f.cn_codes.length || m.isPending} onClick={() => m.mutate()} data-testid="installation-form-submit">{submitLabel}</button>
      </div>
    </Modal>
  );
}
