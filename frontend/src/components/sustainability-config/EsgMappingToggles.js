import React from 'react';
import { Switch } from '../ui/switch';

const MAPPINGS = [
  { framework: 'BRSR', key: 'esg_to_brsr_mapping_enabled' },
  { framework: 'GRI', key: 'esg_to_gri_mapping_enabled' },
];

export default function EsgMappingToggles({ settings, onChange }) {
  return MAPPINGS.map(({ framework, key }) => (
    <div key={key} className="flex items-start justify-between gap-4 border-b border-stone-100 pb-3">
      <div>
        <p className="text-sm font-medium" data-testid={`org-config-${framework.toLowerCase()}-mapping-label`}>ESG KPI to {framework} mapping</p>
        <p className="mt-1 text-xs text-stone-500">Fill {framework} answers from ESG KPI data. When on, admins choose per question whether to use the KPI response or overwrite it.</p>
      </div>
      <Switch checked={settings[key] !== false} onCheckedChange={(enabled) => onChange((current) => ({ ...current, [key]: enabled }))} data-testid={`org-config-${framework.toLowerCase()}-mapping-toggle`} />
    </div>
  ));
}
