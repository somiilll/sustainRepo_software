import React, { useState } from 'react';

// Records are stored in tCO2e; the ledger only converts what it shows.
export const EMISSION_UNITS = {
  t: { label: 'tCO₂e', factor: 1 },
  kg: { label: 'kgCO₂e', factor: 1000 },
};

const STORAGE_KEY = 'emission-log-unit';

export const useEmissionUnit = () => {
  const [unit, setUnit] = useState(() => (localStorage.getItem(STORAGE_KEY) === 'kg' ? 'kg' : 't'));
  const choose = (next) => {
    localStorage.setItem(STORAGE_KEY, next);
    setUnit(next);
  };
  return [unit, choose];
};

export const EmissionUnitSwitch = ({ unit, onChange }) => (
  <div role="group" aria-label="Emission unit" className="inline-flex shrink-0 gap-1 rounded-full border border-emerald-950/15 bg-white p-1 shadow-sm" data-testid="emissions-unit-switch">
    {Object.entries(EMISSION_UNITS).map(([key, { label }]) => (
      <button
        key={key}
        type="button"
        aria-pressed={unit === key}
        onClick={() => onChange(key)}
        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${unit === key ? 'bg-emerald-800 text-white' : 'text-stone-600 hover:bg-emerald-50 hover:text-emerald-800'}`}
        data-testid={`emissions-unit-${key}`}
      >
        {label}
      </button>
    ))}
  </div>
);
