/**
 * Dynamic Storm-Specific Thermodynamic Boundary State Engine
 * Combines Open-Meteo Marine live SST with tropical latitude/season climatology
 * and storm intensity / RI metrics to compute SST anomaly, 200-850 hPa shear,
 * 200 hPa upper-level divergence, and Ocean Heat Content (OHC).
 */

export interface StormThermodynamicState {
  sstCelsius: number;
  sstAnomalyCelsius: number;
  shearKt: number;
  divergence: number;
  oceanHeatContentKj: number;
  sstSource: 'open-meteo-marine' | 'climatology-physics';
}

const sstCache = new Map<string, number>();

export function computeLatitudeClimatologySst(lat: number, monthZeroIdx = new Date().getUTCMonth()): number {
  const absLat = Math.abs(lat);
  // Warmest near equatorial belt (0-10°), tapering smoothly toward subtropics
  const latTerm = Math.max(0, 1 - absLat / 34);
  // Hemispheric seasonal oscillation (peaks Sep NH / Mar SH)
  const peakMonth = lat >= 0 ? 8 : 2;
  const phase = Math.cos(((monthZeroIdx - peakMonth) * Math.PI) / 6);
  const seasonalTerm = 0.75 * phase;
  const sst = 26.0 + latTerm * 3.45 + seasonalTerm;
  return Number(Math.min(30.2, Math.max(26.0, sst)).toFixed(1));
}

export async function fetchMarineSst(lat: number, lng: number, timeoutMs = 4500): Promise<number | null> {
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  if (sstCache.has(key)) return sstCache.get(key)!;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}&current=sea_surface_temperature`;
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const data = await resp.json();
    const raw = data?.current?.sea_surface_temperature;
    if (raw === null || raw === undefined || Number.isNaN(Number(raw))) return null;
    const val = Number(Number(raw).toFixed(1));
    if (val < 18 || val > 35) return null;
    sstCache.set(key, val);
    return val;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function deriveThermodynamicMetrics(params: {
  lat: number;
  sstCelsius: number;
  windKt: number;
  riProbabilityPercent: number;
  sstSource: 'open-meteo-marine' | 'climatology-physics';
}): StormThermodynamicState {
  const { lat, sstCelsius, windKt, riProbabilityPercent, sstSource } = params;

  // Baseline tropical threshold ~27.8°C in deep tropics, ~27.0°C higher latitudes
  const baselineClimo = 27.9 - Math.min(1.4, Math.abs(lat) * 0.05);
  const sstAnomalyCelsius = Number((sstCelsius - baselineClimo).toFixed(1));

  // Vertical Shear (200-850 hPa): 6–28 kt inversely correlated with RI probability
  const riNormalized = Math.max(0, Math.min(100, riProbabilityPercent));
  const rawShear = 28 - (riNormalized / 100) * 20 - (windKt >= 85 ? 2 : 0);
  const shearKt = Math.round(Math.max(6, Math.min(28, rawShear)));

  // Upper Divergence (200 hPa): +1.1 to +3.4 × 10⁻⁵ s⁻¹ Outflow
  const rawDiv = 1.1 + (Math.min(140, windKt) / 140) * 1.65 + Math.max(0, 20 - shearKt) * 0.045;
  const divergence = Number(Math.max(1.1, Math.min(3.4, rawDiv)).toFixed(1));

  // Ocean Heat Content (OHC): 45 to 135 kJ/cm²
  const thermalSurplus = Math.max(0, sstCelsius - 25.6);
  const rawOhc = 45 + thermalSurplus * 18.5 + (Math.min(140, windKt) / 140) * 14;
  const oceanHeatContentKj = Math.round(Math.max(45, Math.min(135, rawOhc)));

  return {
    sstCelsius,
    sstAnomalyCelsius,
    shearKt,
    divergence,
    oceanHeatContentKj,
    sstSource
  };
}

export async function computeStormThermodynamics(params: {
  lat: number;
  lng: number;
  windKt: number;
  riProbabilityPercent: number;
}): Promise<StormThermodynamicState> {
  const liveSst = await fetchMarineSst(params.lat, params.lng);
  const sstCelsius = liveSst ?? computeLatitudeClimatologySst(params.lat);
  return deriveThermodynamicMetrics({
    lat: params.lat,
    sstCelsius,
    windKt: params.windKt,
    riProbabilityPercent: params.riProbabilityPercent,
    sstSource: liveSst !== null ? 'open-meteo-marine' : 'climatology-physics'
  });
}
