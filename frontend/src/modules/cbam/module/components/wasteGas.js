const filled = (v) => v !== "" && v != null;

/** MJ in one unit of the net calorific value. */
export const NCV_UNITS = { "MJ/Nm3": 1, "GJ/Nm3": 1e3, "TJ/Nm3": 1e6, "kWh/Nm3": 3.6, "kcal/Nm3": 0.0041868 };
export const NCV_LABELS = { "MJ/Nm3": "MJ/Nm³", "GJ/Nm3": "GJ/Nm³", "TJ/Nm3": "TJ/Nm³", "kWh/Nm3": "kWh/Nm³", "kcal/Nm3": "kcal/Nm³" };

export const ncvOf = (io) => io.ncv ?? io.ncv_mj_nm3;

/** Energy in TJ of a waste gas volume (Nm³) at its net calorific value. Empty until both are known. */
export function tjFromVolume(io, patch = {}) {
  const n = { ...io, ...patch };
  const ncv = ncvOf(n);
  return filled(n.volume_nm3) && filled(ncv) ? (n.volume_nm3 * ncv * (NCV_UNITS[n.ncv_unit] ?? 1)) / 1e6 : "";
}
