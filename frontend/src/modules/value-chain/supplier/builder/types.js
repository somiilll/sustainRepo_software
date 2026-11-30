export const uid = () => Math.random().toString(36).slice(2, 10);
export const emptyInputs = unitMass => ({
  about: {
    unit_mass_kg: unitMass ?? "",
    site_name: "",
    site_country: "",
    sector: "Manufacturing"
  },
  steps: [],
  materials: [],
  energy: [],
  transport: [],
  packaging: [],
  waste: [],
  electricity_contract: {
    green: false,
    factor_kg_per_kwh: "",
    evidence_file_id: "",
    note: ""
  },
  notes: ""
});

/** Empty strings become null/0 so the server accepts the body. Rows that are still empty are dropped. */
export function toServer(i) {
  const n = v => v === "" ? 0 : Number(v);
  return {
    about: {
      ...i.about,
      unit_mass_kg: i.about.unit_mass_kg === "" || Number(i.about.unit_mass_kg) <= 0 ? null : Number(i.about.unit_mass_kg)
    },
    steps: i.steps.filter(s => s.name.trim()),
    materials: i.materials.filter(m => m.material_key).map(m => ({
      ...m,
      mass_kg: n(m.mass_kg),
      scrap_pct: n(m.scrap_pct)
    })),
    energy: i.energy.filter(e => e.kind === "electricity" || e.fuel_key).map(e => ({
      ...e,
      qty: n(e.qty),
      pieces_in_period: e.basis === "period" && e.pieces_in_period !== "" ? Number(e.pieces_in_period) : null,
      share_pct: e.share_pct === "" ? 100 : Number(e.share_pct)
    })),
    transport: i.transport.filter(t => t.mode).map(t => ({
      ...t,
      distance_km: n(t.distance_km),
      mass_kg: t.mass_kg === "" ? null : Number(t.mass_kg)
    })),
    packaging: i.packaging.filter(p => p.packaging_key).map(p => ({
      ...p,
      mass_kg: n(p.mass_kg)
    })),
    waste: i.waste.filter(w => w.waste_key).map(w => ({
      ...w,
      mass_kg: n(w.mass_kg)
    })),
    electricity_contract: {
      ...i.electricity_contract,
      factor_kg_per_kwh: i.electricity_contract.green && i.electricity_contract.factor_kg_per_kwh !== "" ? Number(i.electricity_contract.factor_kg_per_kwh) : null
    },
    notes: i.notes
  };
}

/** Server data back into form state (nulls become empty strings). */
export function fromServer(s, unitMass) {
  if (!s) return emptyInputs(unitMass);
  const v = x => x == null ? "" : x;
  return {
    about: {
      unit_mass_kg: v(s.about?.unit_mass_kg ?? unitMass),
      site_name: s.about?.site_name ?? "",
      site_country: s.about?.site_country ?? "",
      sector: s.about?.sector ?? "Manufacturing"
    },
    steps: s.steps ?? [],
    materials: (s.materials ?? []).map(m => ({
      ...m,
      step_id: m.step_id ?? "",
      name: m.name ?? ""
    })),
    energy: (s.energy ?? []).map(e => ({
      ...e,
      pieces_in_period: v(e.pieces_in_period),
      fuel_key: e.fuel_key ?? ""
    })),
    transport: (s.transport ?? []).map(t => ({
      ...t,
      mass_kg: v(t.mass_kg)
    })),
    packaging: s.packaging ?? [],
    waste: s.waste ?? [],
    electricity_contract: {
      green: !!s.electricity_contract?.green,
      factor_kg_per_kwh: v(s.electricity_contract?.factor_kg_per_kwh),
      evidence_file_id: s.electricity_contract?.evidence_file_id ?? "",
      note: s.electricity_contract?.note ?? ""
    },
    notes: s.notes ?? ""
  };
}