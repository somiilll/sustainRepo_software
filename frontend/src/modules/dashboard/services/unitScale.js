// Auto-scaled display units. Each ladder lists units by size relative to the base unit.
const JOULE_LADDER = [
  { unit: 'J', divisor: 1 }, { unit: 'kJ', divisor: 1e3 }, { unit: 'MJ', divisor: 1e6 },
  { unit: 'GJ', divisor: 1e9 }, { unit: 'TJ', divisor: 1e12 }, { unit: 'PJ', divisor: 1e15 }, { unit: 'EJ', divisor: 1e18 },
];
// Base unit: kilolitre (KL).
const VOLUME_LADDER = [
  { unit: 'L', divisor: 1e-3 }, { unit: 'KL', divisor: 1 }, { unit: 'ML', divisor: 1e3 }, { unit: 'GL', divisor: 1e6 },
];
// Base unit: metric tonne (MT).
const MASS_LADDER = [
  { unit: 'kg', divisor: 1e-3 }, { unit: 'MT', divisor: 1 }, { unit: 'kt', divisor: 1e3 }, { unit: 'Mt', divisor: 1e6 },
];

const GJ_TO_JOULES = 1e9;

/** Largest unit in which the value is at least 1 (smallest unit when the value is below it). */
function pickUnit(ladder, value) {
  const abs = Math.abs(Number(value) || 0);
  return [...ladder].reverse().find((u) => abs >= u.divisor) || (abs > 0 ? ladder[0] : ladder.find((u) => u.divisor === 1));
}

export const gjToJoules = (gj) => (Number(gj) || 0) * GJ_TO_JOULES;
export const pickJouleUnit = (joules) => pickUnit(JOULE_LADDER, joules);
export const pickVolumeUnit = (kilolitres) => pickUnit(VOLUME_LADDER, kilolitres);
export const pickMassUnit = (tonnes) => pickUnit(MASS_LADDER, tonnes);
export const inUnit = (value, unit) => (Number(value) || 0) / unit.divisor;
