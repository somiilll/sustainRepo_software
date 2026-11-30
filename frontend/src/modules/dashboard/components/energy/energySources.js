export const ENERGY_SOURCES = [
  { key: 'renewable_electricity', name: 'Renewable electricity', color: '#489672' },
  { key: 'grid_electricity', name: 'Grid electricity', color: '#E4B448' },
  { key: 'fuel', name: 'Fuel', color: '#7E3036' },
  { key: 'heating', name: 'Heating', color: '#D8668A' },
  { key: 'cooling', name: 'Cooling', color: '#54B4D8' },
  { key: 'steam', name: 'Steam', color: '#94A3B8' },
];

export const sourcesWithData = (rows) => ENERGY_SOURCES.filter((s) => (rows || []).some((r) => Number(r[s.key]) > 0));
