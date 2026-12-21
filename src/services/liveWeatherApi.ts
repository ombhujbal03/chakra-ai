/**
 * Keyless Open-Meteo Atmospheric & Marine Weather Service for CHAKRA-AI
 * Fetches real-time and 72-hour hourly NWP forecasts without API keys.
 */

export type NwpModelId = 'ecmwf' | 'gfs' | 'icon' | 'jma';

export interface NwpModelConfig {
  id: NwpModelId;
  label: string;
  openMeteoParam: string;
  description: string;
}

export const NWP_MODELS: NwpModelConfig[] = [
  { id: 'ecmwf', label: 'ECMWF', openMeteoParam: 'ecmwf_ifs025', description: 'ECMWF IFS 0.25°' },
  { id: 'gfs', label: 'GFS', openMeteoParam: 'gfs_seamless', description: 'NOAA GFS Seamless' },
  { id: 'icon', label: 'ICON', openMeteoParam: 'icon_seamless', description: 'DWD ICON Global' },
  { id: 'jma', label: 'JMA', openMeteoParam: 'jma_seamless', description: 'JMA Global GSM' }
];

export interface HourlyPointWeather {
  timeIso: string;
  temperatureC: number | null;
  humidityPct: number | null;
  precipitationMmH: number;
  rainMmH: number;
  pressureHpa: number | null;
  cloudCoverPct: number | null;
  cloudCoverLowPct: number | null;
  cloudCoverMidPct: number | null;
  cloudCoverHighPct: number | null;
  windSpeedKt: number;
  windDirectionDeg: number;
  windGustsKt: number;
  waveHeightM: number | null;
  waveDirectionDeg: number | null;
  wavePeriodS: number | null;
  swellHeightM: number | null;
  seaSurfaceTempC: number | null;
}

export interface LivePointForecast {
  lat: number;
  lng: number;
  model: NwpModelId;
  modelUsed: string;
  stationLabel: string;
  isMarineAvailable: boolean;
  fetchedAtIso: string;
  hourly: HourlyPointWeather[];
  fromOfflineCache?: boolean;
}

interface CoastalStation {
  name: string;
  lat: number;
  lng: number;
}

const COASTAL_STATIONS: CoastalStation[] = [
  { name: 'Puri, Odisha', lat: 19.81, lng: 85.83 },
  { name: 'Paradip Port, Odisha', lat: 20.32, lng: 86.61 },
  { name: 'Gopalpur, Odisha', lat: 19.26, lng: 84.91 },
  { name: 'Balasore, Odisha', lat: 21.49, lng: 86.93 },
  { name: 'Visakhapatnam, AP', lat: 17.69, lng: 83.22 },
  { name: 'Kakinada, AP', lat: 16.99, lng: 82.25 },
  { name: 'Chennai, TN', lat: 13.08, lng: 80.27 },
  { name: 'Kolkata / Haldia, WB', lat: 22.03, lng: 88.06 },
  { name: 'Chattogram Coast', lat: 22.36, lng: 91.78 },
  { name: 'Mumbai, MH', lat: 19.08, lng: 72.88 },
  { name: 'Kochi, KL', lat: 9.93, lng: 76.27 },
  { name: 'Tampa Bay, FL', lat: 27.95, lng: -82.46 },
  { name: 'Miami, FL', lat: 25.76, lng: -80.19 },
  { name: 'New Orleans, LA', lat: 29.95, lng: -90.07 },
  { name: 'Haiphong Coast', lat: 20.84, lng: 106.68 },
  { name: 'Sanya, Hainan', lat: 18.25, lng: 109.51 },
  { name: 'Manila Bay', lat: 14.6, lng: 120.98 },
  { name: 'Toamasina Coast', lat: -18.15, lng: 49.4 },
  { name: 'Port Hedland, WA', lat: -20.31, lng: 118.6 }
];

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function resolveStationLabel(lat: number, lng: number): string {
  let closest: CoastalStation | null = null;
  let minKm = Infinity;
  for (const st of COASTAL_STATIONS) {
    const d = distanceKm(lat, lng, st.lat, st.lng);
    if (d < minKm) {
      minKm = d;
      closest = st;
    }
  }
  if (closest && minKm <= 160) {
    return minKm <= 18 ? closest.name : `Near ${closest.name} (${minKm} km)`;
  }
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
  const lngStr = `${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`;
  return `Ocean / Grid ${latStr}, ${lngStr}`;
}

const forecastCache = new Map<string, LivePointForecast>();
const WEATHER_STORAGE_KEY = 'chakra_weather_point_cache_v1';

function savePointToStorage(key: string, data: LivePointForecast) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(WEATHER_STORAGE_KEY);
    const map: Record<string, LivePointForecast> = raw ? JSON.parse(raw) : {};
    map[key] = data;
    const keys = Object.keys(map);
    if (keys.length > 20) {
      delete map[keys[0]];
    }
    window.localStorage.setItem(WEATHER_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota/serialization errors
  }
}

function loadPointFromStorage(key: string): LivePointForecast | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(WEATHER_STORAGE_KEY);
    if (!raw) return null;
    const map: Record<string, LivePointForecast> = JSON.parse(raw);
    const entry = map[key] || Object.values(map)[0] || null;
    if (!entry || !Array.isArray(entry.hourly) || entry.hourly.length === 0) return null;
    return { ...entry, fromOfflineCache: true };
  } catch {
    return null;
  }
}

async function fetchJsonSafe(url: string, timeoutMs = 6000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLivePointWeather(
  lat: number,
  lng: number,
  model: NwpModelId
): Promise<LivePointForecast> {
  const rLat = Number(lat.toFixed(2));
  const rLng = Number(lng.toFixed(2));
  const cacheKey = `${rLat.toFixed(2)},${rLng.toFixed(2)},${model}`;
  const cached = forecastCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const modelCfg = NWP_MODELS.find((m) => m.id === model) || NWP_MODELS[0];
  const hourlyParams = [
    'temperature_2m',
    'relative_humidity_2m',
    'precipitation',
    'rain',
    'pressure_msl',
    'cloud_cover',
    'cloud_cover_low',
    'cloud_cover_mid',
    'cloud_cover_high',
    'wind_speed_10m',
    'wind_direction_10m',
    'wind_gusts_10m'
  ].join(',');

  const buildForecastUrl = (modelName: string) =>
    `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLng}&hourly=${hourlyParams}&wind_speed_unit=kn&forecast_hours=73&timezone=UTC&models=${modelName}`;

  const marineParams = [
    'wave_height',
    'wave_direction',
    'wave_period',
    'swell_wave_height',
    'sea_surface_temperature'
  ].join(',');

  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${rLat}&longitude=${rLng}&hourly=${marineParams}&forecast_hours=73&timezone=UTC`;

  const [primaryForecast, marineJson] = await Promise.all([
    fetchJsonSafe(buildForecastUrl(modelCfg.openMeteoParam)),
    fetchJsonSafe(marineUrl)
  ]);

  let forecastJson = primaryForecast;
  let modelUsed = modelCfg.label;

  if (!forecastJson?.hourly?.time?.length) {
    forecastJson = await fetchJsonSafe(buildForecastUrl('best_match'));
    modelUsed = `${modelCfg.label} (Best Match)`;
  }

  const times: string[] = forecastJson?.hourly?.time || [];
  const marineHourly = marineJson?.hourly || null;

  const numAt = (arr: any[] | undefined, i: number): number | null => {
    if (!arr || arr[i] === undefined || arr[i] === null || Number.isNaN(Number(arr[i]))) {
      return null;
    }
    return Number(arr[i]);
  };

  let hasMarineData = false;
  const hourly: HourlyPointWeather[] = times.slice(0, 73).map((t, i) => {
    const waveH = numAt(marineHourly?.wave_height, i);
    const sst = numAt(marineHourly?.sea_surface_temperature, i);
    if (waveH !== null || sst !== null) {
      hasMarineData = true;
    }
    return {
      timeIso: t,
      temperatureC: numAt(forecastJson?.hourly?.temperature_2m, i),
      humidityPct: numAt(forecastJson?.hourly?.relative_humidity_2m, i),
      precipitationMmH: numAt(forecastJson?.hourly?.precipitation, i) ?? 0,
      rainMmH: numAt(forecastJson?.hourly?.rain, i) ?? 0,
      pressureHpa: numAt(forecastJson?.hourly?.pressure_msl, i),
      cloudCoverPct: numAt(forecastJson?.hourly?.cloud_cover, i),
      cloudCoverLowPct: numAt(forecastJson?.hourly?.cloud_cover_low, i),
      cloudCoverMidPct: numAt(forecastJson?.hourly?.cloud_cover_mid, i),
      cloudCoverHighPct: numAt(forecastJson?.hourly?.cloud_cover_high, i),
      windSpeedKt: Math.round(numAt(forecastJson?.hourly?.wind_speed_10m, i) ?? 0),
      windDirectionDeg: Math.round(numAt(forecastJson?.hourly?.wind_direction_10m, i) ?? 0),
      windGustsKt: Math.round(numAt(forecastJson?.hourly?.wind_gusts_10m, i) ?? 0),
      waveHeightM: waveH !== null ? Number(waveH.toFixed(1)) : null,
      waveDirectionDeg: numAt(marineHourly?.wave_direction, i),
      wavePeriodS: numAt(marineHourly?.wave_period, i),
      swellHeightM:
        numAt(marineHourly?.swell_wave_height, i) !== null
          ? Number(numAt(marineHourly?.swell_wave_height, i)!.toFixed(1))
          : null,
      seaSurfaceTempC: sst !== null ? Number(sst.toFixed(1)) : null
    };
  });

  const result: LivePointForecast = {
    lat: rLat,
    lng: rLng,
    model,
    modelUsed,
    stationLabel: resolveStationLabel(rLat, rLng),
    isMarineAvailable: hasMarineData,
    fetchedAtIso: new Date().toISOString(),
    hourly,
    fromOfflineCache: false
  };

  if (hourly.length > 0) {
    forecastCache.set(cacheKey, result);
    savePointToStorage(cacheKey, result);
    return result;
  }

  const offlineFallback = loadPointFromStorage(cacheKey);
  if (offlineFallback) {
    return offlineFallback;
  }
  return result;
}
