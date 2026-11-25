/** One rounding rule for every dashboard: 2 decimals, intensity metrics (per unit) 4 decimals. */
const VALUE_DECIMALS = 2;
const INTENSITY_DECIMALS = 4;

const isIntensityUnit = (unit) => String(unit || '').includes('/');

export const decimalsForUnit = (unit) => (isIntensityUnit(unit) ? INTENSITY_DECIMALS : VALUE_DECIMALS);

export const formatNumber = (value, decimals = VALUE_DECIMALS) => {
  const number = Number(value);
  return (Number.isFinite(number) ? number : 0).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

export const formatIntensity = (value) => formatNumber(value, INTENSITY_DECIMALS);
