export type AvalancheDangerLevel = 1 | 2 | 3 | 4 | 5;
export type AvalancheRegion =
  | 'Himalayas'
  | 'Alps'
  | 'North America'
  | 'Japan'
  | 'Andes'
  | 'Oceania';

export const AVALANCHE_REGION_OPTIONS: ('All Regions' | AvalancheRegion)[] = [
  'All Regions',
  'Himalayas',
  'Alps',
  'North America',
  'Japan',
  'Andes',
  'Oceania'
];

export interface AvalancheForecastDay {
  date: string;
  date_label: string;
  snowfall_cm: number;
  snow_depth_m: number;
  wind_speed_max_kmh: number;
  temp_max_c: number;
  danger_level: AvalancheDangerLevel;
  rating_label: string;
  color_hex: string;
  freeze_thaw_risk: boolean;
}

export interface AvalancheCurrentMetrics {
  snowfall_24h_cm: number;
  snow_depth_m: number;
  wind_speed_max_kmh: number;
  temp_max_c: number;
  freeze_thaw_risk: boolean;
  wind_slab_risk: boolean;
}

export interface AvalancheZone {
  id: string;
  name: string;
  region: AvalancheRegion;
  state_ut: string;
  highway_corridor: string;
  lat: number;
  lng: number;
  elevation_m: number;
  aspect: string;
  slope_deg: number;
  danger_level: AvalancheDangerLevel;
  rating_label: string;
  color_hex: string;
  drivers: string[];
  tactical_note: string;
  current_metrics: AvalancheCurrentMetrics;
  forecast_6d: AvalancheForecastDay[];
}

export interface AvalancheZonesPayload {
  status: string;
  source: string;
  active_region?: string;
  regions?: string[];
  source_health: {
    online: boolean;
    latency_ms: number;
    error?: string | null;
  };
  checked_at_utc: string;
  checked_at_iso: string;
  summary: {
    total_zones: number;
    high_or_extreme_count: number;
    considerable_plus_count: number;
    peak_danger_level: number;
    peak_snowfall_24h_cm: number;
    peak_snow_depth_m: number;
  };
  zones: AvalancheZone[];
}

export interface AvalancheHistoricalEvent {
  id: string;
  title: string;
  location: string;
  region: AvalancheRegion;
  lat: number;
  lon: number;
  date: string;
  avalanche_type: 'Slab' | 'Wet-Snow' | 'Powder' | 'Ice/Rock-Snow' | string;
  estimated_size: number;
  danger_level_at_event: AvalancheDangerLevel;
  fatalities: number;
  casualties_note: string;
  trigger: string;
  summary: string;
  source: string;
  is_live?: boolean;
  article_url?: string | null;
}

export interface AvalancheHistoryPayload {
  status: string;
  is_historical_archive: boolean;
  active_region: string;
  regions: string[];
  last_synced_utc: string;
  live_count_7d: number;
  total_count: number;
  events: AvalancheHistoricalEvent[];
}

export const AVALANCHE_DANGER_META: Record<
  AvalancheDangerLevel,
  { label: string; hex: string; badgeCls: string; ringCls: string }
> = {
  1: {
    label: 'Low',
    hex: '#10b981',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    ringCls: 'bg-emerald-400/35'
  },
  2: {
    label: 'Moderate',
    hex: '#eab308',
    badgeCls: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    ringCls: 'bg-yellow-400/35'
  },
  3: {
    label: 'Considerable',
    hex: '#f97316',
    badgeCls: 'bg-orange-50 text-orange-800 border-orange-200',
    ringCls: 'bg-orange-400/40'
  },
  4: {
    label: 'High',
    hex: '#ef4444',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    ringCls: 'bg-rose-500/40'
  },
  5: {
    label: 'Extreme',
    hex: '#9333ea',
    badgeCls: 'bg-purple-50 text-purple-800 border-purple-200',
    ringCls: 'bg-purple-500/45'
  }
};

function getApiBaseUrl(): string {
  const configured = ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return '';
}

const AVALANCHE_CACHE_KEY = 'chakra_avalanche_zones_cache_v2';

export function getCachedAvalancheZones(): AvalancheZonesPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AVALANCHE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AvalancheZonesPayload;
    if (parsed && Array.isArray(parsed.zones) && parsed.zones.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export async function fetchAvalancheZones(
  forceRefresh = false,
  region?: string
): Promise<AvalancheZonesPayload> {
  const baseUrl = getApiBaseUrl();
  const params = new URLSearchParams();
  if (forceRefresh) params.set('force_refresh', 'true');
  if (region && region !== 'All Regions') params.set('region', region);
  const qs = params.toString();
  const url = `${baseUrl}/api/v1/avalanche/zones${qs ? `?${qs}` : ''}`;

  const resp = await fetch(url, {
    signal: AbortSignal.timeout(22000)
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while fetching ${url}`);
  }
  const data = (await resp.json()) as AvalancheZonesPayload;
  if (
    typeof window !== 'undefined' &&
    (!region || region === 'All Regions') &&
    Array.isArray(data?.zones) &&
    data.zones.length > 0
  ) {
    try {
      window.localStorage.setItem(AVALANCHE_CACHE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors
    }
  }
  return data;
}

export async function fetchAvalancheHistory(
  region?: string,
  limit?: number,
  forceRefresh = false
): Promise<AvalancheHistoryPayload> {
  const baseUrl = getApiBaseUrl();
  const params = new URLSearchParams();
  if (region && region !== 'All Regions') params.set('region', region);
  if (typeof limit === 'number' && limit > 0) params.set('limit', String(limit));
  if (forceRefresh) params.set('force_refresh', 'true');
  const qs = params.toString();
  const url = `${baseUrl}/api/v1/avalanche/history${qs ? `?${qs}` : ''}`;

  const resp = await fetch(url, {
    signal: AbortSignal.timeout(15000)
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while fetching ${url}`);
  }
  return (await resp.json()) as AvalancheHistoryPayload;
}
