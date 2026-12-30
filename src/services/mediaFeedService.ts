export type MediaHazardType = 'cyclone' | 'landslide' | 'volcano' | 'earthquake' | 'avalanche';
export type MediaSourceType = 'official' | 'news' | 'youtube' | 'social';

export interface MediaFeedItem {
  id: string;
  hazard_type: MediaHazardType;
  source_type: MediaSourceType;
  source_name: string;
  title: string;
  summary: string;
  url: string;
  thumbnail_url?: string | null;
  published_at: string;
  published_display: string;
  region: string;
}

export interface MediaFeedPayload {
  status: string;
  items: MediaFeedItem[];
  last_synced_utc: string;
  counts_by_source: Record<MediaSourceType, number>;
  counts_by_hazard: Record<MediaHazardType, number>;
  source_health?: Record<MediaSourceType, boolean>;
  total_count: number;
}

function getApiBaseUrl(): string {
  const configured = ((import.meta as any).env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return '';
}

const MEDIA_CACHE_KEY = 'chakra_global_media_feed_cache_v1';

export function getCachedMediaFeed(): MediaFeedPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MEDIA_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MediaFeedPayload;
    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export async function fetchMediaFeed(options?: {
  hazard?: string;
  sourceType?: string;
  region?: string;
  limit?: number;
  forceRefresh?: boolean;
}): Promise<MediaFeedPayload> {
  const baseUrl = getApiBaseUrl();
  const params = new URLSearchParams();
  if (options?.hazard && options.hazard !== 'all') params.set('hazard', options.hazard);
  if (options?.sourceType && options.sourceType !== 'all') params.set('source_type', options.sourceType);
  if (options?.region && options.region !== 'all') params.set('region', options.region);
  if (typeof options?.limit === 'number' && options.limit > 0) params.set('limit', String(options.limit));
  if (options?.forceRefresh) params.set('force_refresh', 'true');

  const qs = params.toString();
  const url = `${baseUrl}/api/v1/media/feed${qs ? `?${qs}` : ''}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while fetching ${url}`);
  }
  const data = (await resp.json()) as MediaFeedPayload;

  if (
    typeof window !== 'undefined' &&
    (!options?.hazard || options.hazard === 'all') &&
    (!options?.sourceType || options.sourceType === 'all') &&
    Array.isArray(data?.items) &&
    data.items.length > 0
  ) {
    try {
      window.localStorage.setItem(MEDIA_CACHE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors
    }
  }
  return data;
}
