export const ENERGY_SOURCES = [
  { key: 'renewable_electricity', name: 'Renewable electricity', color: '#4C9A78' },
  { key: 'grid_electricity', name: 'Grid electricity', color: '#4DA6E0' },
  { key: 'fuel', name: 'Fuel', color: '#8B3A62' },
  { key: 'heating', name: 'Heating', color: '#F59E0B' },
  { key: 'cooling', name: 'Cooling', color: '#06B6D4' },
  { key: 'steam', name: 'Steam', color: '#94A3B8' },
];

export const sourcesWithData = (rows) => ENERGY_SOURCES.filter((s) => (rows || []).some((r) => Number(r[s.key]) > 0));
