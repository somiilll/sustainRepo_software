export const sentenceCase = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : text);
const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] || 0), 0);
const share = (part, whole) => (whole > 0 ? Math.min((part / whole) * 100, 100) : 0);

/** Period totals for the Environment overview, derived from the esg-analytics response. */
export function summarizeEnvironment(analytics, detail) {
  const emissions = analytics?.emissions || [];
  const energy = analytics?.energy || [];
  const water = analytics?.water || [];
  const haz = detail?.hazardous_waste || {};
  const nonHaz = detail?.non_hazardous_waste || {};
  const wasteTotal = (key) => (haz[key] || 0) + (nonHaz[key] || 0);
  const [s1, s2, s3] = ['scope1', 'scope2', 'scope3'].map((key) => sum(emissions, key));
  const energyTotal = sum(energy, 'renewable') + sum(energy, 'nonRenewable');
  const withdrawn = sum(water, 'withdrawn');
  const recycled = sum(water, 'recycled');
  const generated = wasteTotal('generated');
  const recovered = wasteTotal('recovered');
  return {
    emissions: { s1, s2, s3, total: s1 + s2 + s3 },
    energy: { total: energyTotal, renewable: sum(energy, 'renewable'), renewablePct: share(sum(energy, 'renewable'), energyTotal) },
    water: { withdrawn, consumed: sum(water, 'consumed'), discharged: sum(water, 'discharged'), recycled, recycledPct: share(recycled, withdrawn) },
    waste: { generated, recovered, disposed: wasteTotal('disposed'), recoveredPct: share(recovered, generated) },
  };
}
