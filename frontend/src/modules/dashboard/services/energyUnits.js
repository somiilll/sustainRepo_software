// Energy is stored in GJ; dashboards show Joules with an auto-scaled prefix.
const JOULES_PER_GJ = 1e9;
const UNITS = [
  { unit: 'J', divisor: 1 },
  { unit: 'kJ', divisor: 1e3 },
  { unit: 'MJ', divisor: 1e6 },
  { unit: 'GJ', divisor: 1e9 },
  { unit: 'TJ', divisor: 1e12 },
  { unit: 'PJ', divisor: 1e15 },
  { unit: 'EJ', divisor: 1e18 },
];

export const gjToJoules = (gj) => (Number(gj) || 0) * JOULES_PER_GJ;

/** Largest unit in which `joules` is at least 1 (plain J for values below 1 kJ). */
export function pickJouleUnit(joules) {
  const abs = Math.abs(Number(joules) || 0);
  return [...UNITS].reverse().find((u) => abs >= u.divisor) || UNITS[0];
}

export const inUnit = (joules, unit) => (Number(joules) || 0) / unit.divisor;
