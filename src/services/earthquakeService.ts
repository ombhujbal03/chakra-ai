export type QuakeModelId =
  | 'ensemble'
  | 'etas'
  | 'bayesian'
  | 'poisson'
  | 'xgboost'
  | 'convlstm';

export type QuakeRiskTier = 'High' | 'Elevated' | 'Moderate' | 'Background';

export interface QuakeGridCell {
  cell_id: string;
  lat_min: number;
  lat_max: number;
  lon_min: number;
  lon_max: number;
  center_lat: number;
  center_lon: number;
  area_scale_cos_lat: number;
  area_approx_km2: number;
  region_label: string;
  probability_any_event: number;
  expected_count: number;
  uncertainty: number;
  risk_tier: QuakeRiskTier;
  etas_cluster_active: boolean;
  etas_trigger_rate: number;
  etas_bg_mu: number;
  models: Record<QuakeModelId, number>;
  counts: {
    c1d: number;
    c3d: number;
    c7d: number;
    c30d: number;
    target_1d: number;
    target_3d: number;
    target_7d: number;
    target_30d: number;
    neighbor_30d: number;
    neighbor_target_7d: number;
  };
  hours_since_last: number;
  max_mag: number;
  mean_mag: number;
  mean_depth_km: number;
  mc: number;
  b_value: number;
  gr_conditional_exceedance: number;
  etas_hook: {
    horizon_days: number;
    estimated_branching_ratio: number;
    overdispersion_factor: number;
    base_mu_daily: number;
    simulation_ready: boolean;
  };
  ml_hooks: {
    xgboost: string;
    convlstm: string;
  };
}

export interface QuakeCatalogEvent {
  event_id: string;
  time_utc: string;
  raw_time_utc: string;
  time_ms: number;
  updated_utc: string;
  lat: number;
  lon: number;
  depth_km: number;
  mag: number;
  mag_type: string;
  place: string;
  status: string;
  net: string;
  location_source: string;
  mag_source: string;
  horizontal_error_km: number | null;
  depth_error_km: number | null;
  mag_error: number | null;
  gap_deg: number | null;
  rms_sec: number | null;
  nst: number | null;
  source_url: string;
}

export interface UsgsFreshnessStatus {
  online: boolean;
  latency_ms?: number;
  raw_30d_m3_count?: number;
  raw_7d_m25_count?: number;
  dedup_count: number;
  m4_30d_count: number;
  m4_7d_count: number;
  latest_event_utc: string;
  reporting_lag_min: number | null;
  reviewed_pct: number;
  fetched_at_utc: string;
  error?: string;
}

export interface QuakeArchiveStats {
  total_rows: number;
  forecast_runs: number;
  first_issued_utc: string | null;
  latest_issued_utc: string | null;
}

export interface QuakeForecastGridPayload {
  status: string;
  forecast_id: string;
  issued_at_utc: string;
  data_cutoff_utc: string;
  valid_from_utc: string;
  valid_to_utc: string;
  geometry_version: string;
  model_version: string;
  model_selected: QuakeModelId;
  magnitude_threshold: number;
  data_sources: string;
  scientific_guardrail: string;
  latitude_scaling_note: string;
  ensemble_weights: {
    w_B: number;
    w_E: number;
    w_X: number;
    w_C: number;
  };
  summary: {
    total_cells: number;
    elevated_cells_count: number;
    moderate_plus_cells_count: number;
    active_etas_clusters: number;
    expected_global_count: number;
  };
  usgs_status: UsgsFreshnessStatus;
  archive_stats: QuakeArchiveStats;
  archived_rows_this_run: number;
  cells: QuakeGridCell[];
}

export interface QuakeVerificationPayload {
  status: string;
  magnitude_threshold: number;
  issued_at_utc: string;
  data_cutoff_utc: string;
  valid_from_utc: string;
  valid_to_utc: string;
  evaluation_protocol: string;
  evaluated_cell_days: number;
  observed_m4_events_in_backtest: number;
  primary_metrics: {
    brier_score: number;
    log_loss: number;
    poisson_log_likelihood: number;
    observed_event_rate: number;
  };
  baseline_metrics: {
    brier_score: number;
    log_loss: number;
    poisson_log_likelihood: number;
    observed_event_rate: number;
  };
  comparison_table: {
    model_id: string;
    model_name: string;
    brier_score: number;
    poisson_log_likelihood: number;
    log_loss: number;
    brier_skill_vs_poisson: number;
  }[];
  calibration_bins: {
    bucket: string;
    count: number;
    predicted_pct: number;
    observed_pct: number;
  }[];
  matured_archive_score: {
    matured_cell_windows: number;
    brier_score: number;
    log_loss: number;
    poisson_log_likelihood: number;
    observed_event_rate: number;
  } | null;
  archive_stats: QuakeArchiveStats;
}

export interface QuakeModelStatusPayload {
  status: string;
  model_version: string;
  geometry_version: string;
  issued_at_utc: string;
  data_cutoff_utc: string;
  valid_from_utc: string;
  valid_to_utc: string;
  ensemble_weights: {
    w_B: number;
    w_E: number;
    w_X: number;
    w_C: number;
  };
  etas_parameters: {
    K: number;
    alpha: number;
    c_days: number;
    p: number;
    global_mc_est: number;
    global_b_value_est: number;
  };
  catalog_freshness: UsgsFreshnessStatus;
  archive_stats: QuakeArchiveStats;
  ml_readiness: {
    id: string;
    name: string;
    weight: number;
    status: string;
    notes: string;
  }[];
}

export interface QuakeRegionPreset {
  id: string;
  label: string;
  lat: number;
  lon: number;
  zoom: number;
}

export const QUAKE_REGION_PRESETS: QuakeRegionPreset[] = [
  { id: 'global', label: 'Global', lat: 18, lon: 25, zoom: 2 },
  { id: 'india-himalaya', label: 'India / Himalayan Belt', lat: 29.0, lon: 81.5, zoom: 5 },
  { id: 'japan', label: 'Japan', lat: 36.2, lon: 139.5, zoom: 5 },
  { id: 'nepal', label: 'Nepal', lat: 28.1, lon: 84.5, zoom: 6 },
  { id: 'chile', label: 'Chile', lat: -31.5, lon: -71.0, zoom: 5 },
  { id: 'indonesia', label: 'Indonesia', lat: -2.5, lon: 118.0, zoom: 4 },
  { id: 'california', label: 'California', lat: 36.5, lon: -120.5, zoom: 6 }
];

const QUAKECAST_TIMEOUT_MS = 25000;
const CLIENT_CACHE_TTL_MS = 300_000; // 5 minutes
const _responseCache = new Map<string, { ts: number; data: unknown }>();
const _inflightRequests = new Map<string, Promise<unknown>>();

async function fetchCachedQuakeJson<T>(
  cacheKey: string,
  url: string,
  label: string,
  forceRefresh = false
): Promise<T> {
  const now = Date.now();
  if (!forceRefresh) {
    const cached = _responseCache.get(cacheKey);
    if (cached && now - cached.ts < CLIENT_CACHE_TTL_MS) {
      return cached.data as T;
    }
    const inflight = _inflightRequests.get(cacheKey);
    if (inflight) {
      return inflight as Promise<T>;
    }
  }

  const reqPromise = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(QUAKECAST_TIMEOUT_MS) });
    if (!res.ok) {
      throw new Error(`${label} HTTP ${res.status}`);
    }
    const data = (await res.json()) as T;
    _responseCache.set(cacheKey, { ts: Date.now(), data });
    return data;
  })().finally(() => {
    _inflightRequests.delete(cacheKey);
  });

  _inflightRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

export async function fetchEarthquakeForecastGrid(
  minMag = 4.0,
  model: QuakeModelId = 'ensemble',
  refresh = false
): Promise<QuakeForecastGridPayload> {
  const key = `grid:${minMag.toFixed(1)}:${model}`;
  return fetchCachedQuakeJson<QuakeForecastGridPayload>(
    key,
    `https://chakra-ai-61h6.onrender.com/api/earthquake/forecast-grid?min_mag=${minMag.toFixed(1)}&model=${encodeURIComponent(model)}&refresh=${refresh}`,
    'Forecast grid',
    refresh
  );
}

export async function fetchEarthquakeRegionCell(
  lat: number,
  lon: number,
  minMag = 4.0
): Promise<{ cell: QuakeGridCell; issued_at_utc: string; data_cutoff_utc: string; valid_from_utc: string; valid_to_utc: string }> {
  const key = `region:${lat.toFixed(2)}:${lon.toFixed(2)}:${minMag.toFixed(1)}`;
  return fetchCachedQuakeJson(
    key,
    `https://chakra-ai-61h6.onrender.com/api/earthquake/region-query?lat=${lat}&lon=${lon}&min_mag=${minMag.toFixed(1)}`,
    'Region query'
  );
}

export async function fetchRecentEarthquakes(
  days = 7,
  minMag = 4.0,
  refresh = false
): Promise<{ events: QuakeCatalogEvent[]; total_matching: number; usgs_status: UsgsFreshnessStatus; data_cutoff_utc: string }> {
  const key = `events:${days}:${minMag.toFixed(1)}`;
  return fetchCachedQuakeJson(
    key,
    `https://chakra-ai-61h6.onrender.com/api/earthquake/recent-events?days=${days}&min_mag=${minMag.toFixed(1)}&limit=350`,
    'Recent events',
    refresh
  );
}

export async function fetchEarthquakeVerification(
  minMag = 4.0,
  refresh = false
): Promise<QuakeVerificationPayload> {
  const key = `verif:${minMag.toFixed(1)}`;
  return fetchCachedQuakeJson<QuakeVerificationPayload>(
    key,
    `https://chakra-ai-61h6.onrender.com/api/earthquake/verification?min_mag=${minMag.toFixed(1)}`,
    'Verification',
    refresh
  );
}

export async function fetchEarthquakeModelStatus(
  refresh = false
): Promise<QuakeModelStatusPayload> {
  return fetchCachedQuakeJson<QuakeModelStatusPayload>(
    'model-status',
    'https://chakra-ai-61h6.onrender.com/api/earthquake/model-status',
    'Model status',
    refresh
  );
}
