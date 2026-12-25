export type VolcanoAviationCode = 'Green' | 'Yellow' | 'Orange' | 'Red';
export type VolcanoConsensusStatus = 'VERIFIED_ACTIVE' | 'ADVISORY_WATCH';
export type VolcanoRegion =
  | 'Indian Ocean & SE Asia'
  | 'Pacific Ring of Fire'
  | 'Mediterranean & Europe'
  | 'Americas'
  | 'Africa & Atlantic';

export interface LiveVolcanoItem {
  id: string;
  eonetId: string;
  name: string;
  rawTitle: string;
  lat: number;
  lng: number;
  elevationM: number;
  veiEstimate: number;
  aviationCode: VolcanoAviationCode;
  consensusStatus: VolcanoConsensusStatus;
  votes: number;
  totalSourcesChecked: number;
  signals: string[];
  tremorCount50km: number;
  maxQuakeMag: number | null;
  windKt: number;
  gustKt: number;
  windFromDeg: number;
  ashDriftDeg: number;
  ashDriftCompass: string;
  ageHours: number;
  ageDays: number;
  lastFixUtc: string;
  sourceUrl?: string | null;
  nearestAirport: string;
  airportSector: string;
  airportDistanceKm: number;
  corridorStatus: string;
  region: VolcanoRegion;
}

export interface ArchivedVolcanoItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lastFixUtc: string;
  status: 'ARCHIVED_STALE' | 'CLOSED_EONET';
  sourceUrl?: string | null;
  sources: string[];
  veiEstimate: number;
  region?: VolcanoRegion;
}

export interface HistoricalVolcanoBenchmark {
  id: string;
  name: string;
  country: string;
  region: VolcanoRegion;
  year: number;
  eruptionDateLabel: string;
  lat: number;
  lng: number;
  elevationM: number;
  vei: number;
  plumeHeightKm: number;
  peakAviationCode: VolcanoAviationCode;
  summary: string;
  affectedAirspace: string;
  isBenchmark: true;
}

export interface VolcanoSourceHealthEntry {
  online: boolean;
  latency_ms?: number;
  count?: number;
  checked_count?: number;
  error?: string;
}

export interface VolcanoSourceHealthMap {
  nasa_eonet: VolcanoSourceHealthEntry;
  gdacs: VolcanoSourceHealthEntry;
  usgs_seismic: VolcanoSourceHealthEntry;
  open_meteo: VolcanoSourceHealthEntry;
}

export interface VolcanoConsensusPayload {
  status: string;
  activeVolcanoes: LiveVolcanoItem[];
  archivedVolcanoes: ArchivedVolcanoItem[];
  staleArchivedCount: number;
  sourcesHealth: VolcanoSourceHealthMap;
  checkedAtUtc: string;
  checkedAtIso: string;
  isBackendLive: boolean;
}

export type VolcanoCatalogStatus = 'ACTIVE' | 'UNREST' | 'NON_ACTIVE';

export interface CatalogVolcanoItem {
  id: string;
  volcanoNumber: string;
  name: string;
  country: string;
  region: string;
  volcanoType: string;
  tectonicSetting: string;
  lat: number;
  lng: number;
  elevationM: number;
  status: VolcanoCatalogStatus;
  aviationCode: VolcanoAviationCode;
  lastEruption: string;
  lastFixUtc: string;
  tremorCount50km: number;
  maxQuakeMag: number | null;
  windKt: number | null;
  ashDriftDeg: number | null;
  ashDriftCompass: string | null;
  veiEstimate: number | null;
  consensusStatus: VolcanoConsensusStatus | null;
  votes: number | null;
  signals: string[];
  sourceUrl?: string | null;
}

export interface VolcanicHotspotItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  elevationM: number;
  country: string;
  region: string;
  tectonicType: string;
  status: string;
  summary: string;
}

export interface VolcanoCatalogPayload {
  status: string;
  activeCount: number;
  activeNames: string[];
  unrestCount: number;
  nonActiveCount: number;
  totalCount: number;
  volcanoes: CatalogVolcanoItem[];
  hotspots: VolcanicHotspotItem[];
  sourcesHealth: VolcanoSourceHealthMap;
  checkedAtUtc: string;
  checkedAtIso: string;
  catalogCachedUtc?: string;
  isBackendLive: boolean;
}

export const HISTORICAL_VOLCANO_BENCHMARKS: HistoricalVolcanoBenchmark[] = [
  {
    id: 'hist-barren-island',
    name: 'Barren Island — India',
    country: 'India (Andaman & Nicobar)',
    region: 'Indian Ocean & SE Asia',
    year: 2017,
    eruptionDateLabel: 'Jan–Sep 2017 · Strombolian Phase',
    lat: 12.278,
    lng: 93.858,
    elevationM: 354,
    vei: 2,
    plumeHeightKm: 4.2,
    peakAviationCode: 'Orange',
    summary:
      "South Asia's sole confirmed active volcano produced recurring basaltic ash plumes, lava fountaining, and thermal anomalies monitored by IMD/ISRO & VAAC Darwin.",
    affectedAirspace: 'VOPB Port Blair FIR · Bay of Bengal East Air Corridor',
    isBenchmark: true
  },
  {
    id: 'hist-merapi',
    name: 'Mount Merapi',
    country: 'Indonesia (Central Java)',
    region: 'Indian Ocean & SE Asia',
    year: 2023,
    eruptionDateLabel: 'Mar 2023 · Pyroclastic Flow Cycle',
    lat: -7.541,
    lng: 110.446,
    elevationM: 2910,
    vei: 3,
    plumeHeightKm: 7.5,
    peakAviationCode: 'Red',
    summary:
      'Dome collapse triggered multi-kilometer pyroclastic density currents along the Krasak & Bebeng sectors with thick fine tephra fallout over Magelang & Sleman.',
    affectedAirspace: 'WIII/WAHH Yogyakarta–Solo TMA · VAAC Darwin Advisory',
    isBenchmark: true
  },
  {
    id: 'hist-kilauea',
    name: 'Kilauea',
    country: 'United States (Hawaiʻi)',
    region: 'Pacific Ring of Fire',
    year: 2018,
    eruptionDateLabel: 'May–Aug 2018 · Lower East Rift Zone',
    lat: 19.421,
    lng: -155.287,
    elevationM: 1222,
    vei: 3,
    plumeHeightKm: 9.1,
    peakAviationCode: 'Red',
    summary:
      'Sustained fissure effusions destroyed 700+ structures in Leilani Estates while Halemaʻumaʻu summit collapse triggered explosive ash bursts and SO2 vog advisories.',
    affectedAirspace: 'PHTO Hilo & PHKO Kona Approach Sectors · USGS HVO Red',
    isBenchmark: true
  },
  {
    id: 'hist-etna',
    name: 'Mount Etna',
    country: 'Italy (Sicily)',
    region: 'Mediterranean & Europe',
    year: 2021,
    eruptionDateLabel: 'Feb–Oct 2021 · 50+ Paroxysms',
    lat: 37.748,
    lng: 14.999,
    elevationM: 3357,
    vei: 3,
    plumeHeightKm: 11.0,
    peakAviationCode: 'Red',
    summary:
      'Southeast Crater sequence ejected 10+ km lava fountains and dense lapilli tephra columns across eastern Sicily, forcing repeated Catania Airport runway closures.',
    affectedAirspace: 'LICC Catania Fontanarossa & Toulouse VAAC Sector',
    isBenchmark: true
  },
  {
    id: 'hist-hunga-tonga',
    name: "Hunga Tonga–Hunga Ha'apai",
    country: 'Tonga (South Pacific)',
    region: 'Pacific Ring of Fire',
    year: 2022,
    eruptionDateLabel: '15 Jan 2022 · Ultra-Plinian Submarine Blast',
    lat: -20.536,
    lng: -175.382,
    elevationM: 114,
    vei: 5,
    plumeHeightKm: 57.0,
    peakAviationCode: 'Red',
    summary:
      'Record mesospheric umbrella plume (~57 km), trans-oceanic Lamb pressure wave, and Pacific-wide tsunami surges that severed Tonga submarine communications cables.',
    affectedAirspace: 'NFFF Nadi & Wellington VAAC Trans-Pacific Corridors',
    isBenchmark: true
  },
  {
    id: 'hist-popocatepetl',
    name: 'Popocatépetl',
    country: 'Mexico (Central Volcanic Belt)',
    region: 'Americas',
    year: 2023,
    eruptionDateLabel: 'May 2023 · Phase-3 Yellow/Red Surge',
    lat: 19.023,
    lng: -98.622,
    elevationM: 5393,
    vei: 2,
    plumeHeightKm: 8.8,
    peakAviationCode: 'Orange',
    summary:
      'Persistent Vulcanian explosions and incandescent ballistics showered ash across Puebla and Mexico City basin, halting 400+ commercial flights at AICM & AIFA.',
    affectedAirspace: 'MMMX Mexico City & MMPB Puebla Terminal Control Areas',
    isBenchmark: true
  }
];

export function inferVolcanoRegion(lat: number, lng: number): VolcanoRegion {
  if (lng >= 60 && lng <= 145 && lat >= -12 && lat <= 26) {
    return 'Indian Ocean & SE Asia';
  }
  if (lng >= -20 && lng <= 45 && lat >= 25 && lat <= 68) {
    return 'Mediterranean & Europe';
  }
  if (lng >= -165 && lng <= -30) {
    return 'Americas';
  }
  if (lng >= -28 && lng <= 60 && lat < 25) {
    return 'Africa & Atlantic';
  }
  return 'Pacific Ring of Fire';
}

export function compassFromDeg(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 22.5) % 16];
}

export function computeDownwindPlumePolygon(
  lat: number,
  lng: number,
  ashDriftDeg: number,
  windKt: number
): [number, number][] {
  // Reach in km scaled smoothly with summit wind speed (min 220 km so cones remain visible at global zoom)
  const reachKm = Math.max(220, Math.min(460, 175 + windKt * 6.5));
  const halfAngleDeg = 22;
  const kmPerDegLat = 111.0;
  const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));

  const projectPoint = (distKm: number, bearingDeg: number): [number, number] => {
    const rad = (bearingDeg * Math.PI) / 180;
    const dLat = (distKm * Math.cos(rad)) / kmPerDegLat;
    const dLng = (distKm * Math.sin(rad)) / (kmPerDegLat * cosLat);
    return [Number((lat + dLat).toFixed(4)), Number((lng + dLng).toFixed(4))];
  };

  const pts: [number, number][] = [[lat, lng]];
  const arcSteps = 7;
  for (let i = 0; i <= arcSteps; i++) {
    const b = ashDriftDeg - halfAngleDeg + (i * (halfAngleDeg * 2)) / arcSteps;
    pts.push(projectPoint(reachKm, b));
  }
  pts.push([lat, lng]);
  return pts;
}

export function computeDownwindTip(
  lat: number,
  lng: number,
  ashDriftDeg: number,
  windKt: number
): [number, number] {
  const reachKm = Math.max(230, Math.min(480, 185 + windKt * 6.7));
  const kmPerDegLat = 111.0;
  const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const rad = (ashDriftDeg * Math.PI) / 180;
  return [
    Number((lat + (reachKm * Math.cos(rad)) / kmPerDegLat).toFixed(4)),
    Number((lng + (reachKm * Math.sin(rad)) / (kmPerDegLat * cosLat)).toFixed(4))
  ];
}

export function formatSyncedAgoLabel(isoStr?: string | null, nowMs: number = Date.now()): string {
  if (!isoStr) return 'Last synced: --';
  const parsed = Date.parse(isoStr);
  if (!Number.isFinite(parsed)) return 'Last synced: --';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return 'Last synced: Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Last synced: ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `Last synced: ${diffHr}h ago`;
}

function mapRawVolcano(raw: any): LiveVolcanoItem {
  const lat = Number(raw.lat ?? 0);
  const lng = Number(raw.lng ?? 0);
  const avCode = String(raw.aviation_code || 'Yellow');
  const aviationCode: VolcanoAviationCode =
    avCode === 'Red' || avCode === 'Orange' || avCode === 'Green' ? avCode : 'Yellow';

  return {
    id: String(raw.id || `vo-${lat}-${lng}`),
    eonetId: String(raw.eonet_id || raw.id || ''),
    name: String(raw.name || 'Unnamed Volcanic Center'),
    rawTitle: String(raw.raw_title || raw.name || ''),
    lat,
    lng,
    elevationM: Number(raw.elevation_m ?? 1400),
    veiEstimate: Number(raw.vei_estimate ?? 1),
    aviationCode,
    consensusStatus:
      raw.consensus_status === 'VERIFIED_ACTIVE' ? 'VERIFIED_ACTIVE' : 'ADVISORY_WATCH',
    votes: Number(raw.votes ?? 1),
    totalSourcesChecked: Number(raw.total_sources_checked ?? 3),
    signals: Array.isArray(raw.signals) ? raw.signals.map(String) : ['EONET'],
    tremorCount50km: Number(raw.tremor_count_50km ?? 0),
    maxQuakeMag: raw.max_quake_mag != null ? Number(raw.max_quake_mag) : null,
    windKt: Number(raw.wind_kt ?? 14),
    gustKt: Number(raw.gust_kt ?? 20),
    windFromDeg: Number(raw.wind_from_deg ?? 250),
    ashDriftDeg: Number(raw.ash_drift_deg ?? 70),
    ashDriftCompass: String(raw.ash_drift_compass || compassFromDeg(Number(raw.ash_drift_deg ?? 70))),
    ageHours: Number(raw.age_hours ?? 0),
    ageDays: Number(raw.age_days ?? 0),
    lastFixUtc: String(raw.last_fix_utc || new Date().toISOString()),
    sourceUrl: raw.source_url || null,
    nearestAirport: String(raw.nearest_airport || 'Regional FIR Corridor'),
    airportSector: String(raw.airport_sector || 'Regional Airspace'),
    airportDistanceKm: Number(raw.airport_distance_km ?? 95),
    corridorStatus: String(
      raw.corridor_status || (aviationCode === 'Red' ? 'Reroute Recommended' : 'SIGMET Advisory')
    ),
    region: inferVolcanoRegion(lat, lng)
  };
}

function mapRawArchivedVolcano(raw: any): ArchivedVolcanoItem {
  const lat = Number(raw.lat ?? 0);
  const lng = Number(raw.lng ?? 0);
  return {
    id: String(raw.id || `arch-vo-${lat}-${lng}`),
    name: String(raw.name || 'Archived Volcano Event'),
    lat,
    lng,
    lastFixUtc: String(raw.last_fix_utc || ''),
    status: raw.status === 'CLOSED_EONET' ? 'CLOSED_EONET' : 'ARCHIVED_STALE',
    sourceUrl: raw.source_url || null,
    sources: Array.isArray(raw.sources) ? raw.sources.map(String) : ['EONET'],
    veiEstimate: Number(raw.vei_estimate ?? 1),
    region: inferVolcanoRegion(lat, lng)
  };
}

async function fetchBrowserVolcanoFallback(): Promise<VolcanoConsensusPayload> {
  const checkedAtIso = new Date().toISOString();
  const checkedAtUtc = `${checkedAtIso.slice(0, 10)} ${checkedAtIso.slice(11, 16)} UTC`;

  const active: LiveVolcanoItem[] = [];
  const archived: ArchivedVolcanoItem[] = [];
  let eonetOnline = false;
  let eonetLatency = 0;
  let usgsOnline = false;
  let usgsCount = 0;
  let usgsLatency = 0;
  let omOnline = false;
  let omLatency = 0;

  const startIso = new Date(Date.now() - 72 * 3600000).toISOString().slice(0, 19) + 'Z';
  const t0 = performance.now();

  await Promise.all([
    (async () => {
      const s0 = performance.now();
      try {
        const res = await fetch(
          'https://eonet.gsfc.nasa.gov/api/v3/categories/volcanoes?status=open&limit=100',
          { signal: AbortSignal.timeout(9000) }
        );
        eonetLatency = Math.round(performance.now() - s0);
        if (res.ok) {
          eonetOnline = true;
          const json = await res.json();
          const events: any[] = Array.isArray(json?.events) ? json.events : [];
          const nowMs = Date.now();
          events.forEach((ev) => {
            const geoms: any[] = Array.isArray(ev?.geometry) ? ev.geometry : [];
            const latest = geoms[geoms.length - 1];
            const coords = latest?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return;
            const lng = Number(coords[0]);
            const lat = Number(coords[1]);
            const dateStr = String(latest?.date || checkedAtIso);
            const parsedMs = Date.parse(dateStr);
            const ageHours = Number.isFinite(parsedMs)
              ? Math.max(0, (nowMs - parsedMs) / 3600000)
              : 0;
            const rawTitle = String(ev?.title || 'Volcano Event');
            const cleanName = rawTitle.replace(/\s*Volcano$/i, '').trim() || rawTitle;
            const isClosed = Boolean(ev?.closed);
            // Any EONET status=open event without a closed timestamp is an active/ongoing eruption.
            if (isClosed) {
              archived.push({
                id: String(ev?.id || cleanName),
                name: cleanName,
                lat,
                lng,
                lastFixUtc: dateStr,
                status: 'CLOSED_EONET',
                sourceUrl: ev?.sources?.[0]?.url || ev?.link || null,
                sources: ['EONET'],
                veiEstimate: 2,
                region: inferVolcanoRegion(lat, lng)
              });
            } else {
              active.push(
                mapRawVolcano({
                  id: String(ev?.id || cleanName),
                  eonet_id: String(ev?.id || ''),
                  name: cleanName,
                  raw_title: rawTitle,
                  lat,
                  lng,
                  age_hours: Number(ageHours.toFixed(1)),
                  age_days: Number((ageHours / 24).toFixed(1)),
                  last_fix_utc: dateStr,
                  source_url: ev?.sources?.[0]?.url || ev?.link || null,
                  aviation_code: 'Yellow',
                  consensus_status: 'ADVISORY_WATCH',
                  votes: 1,
                  signals: ['EONET']
                })
              );
            }
          });
        }
      } catch {
        eonetLatency = Math.round(performance.now() - t0);
      }
    })(),
    (async () => {
      const s0 = performance.now();
      try {
        const res = await fetch(
          `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=2.5&starttime=${startIso}`,
          { signal: AbortSignal.timeout(9000) }
        );
        usgsLatency = Math.round(performance.now() - s0);
        if (res.ok) {
          usgsOnline = true;
          const j = await res.json();
          usgsCount = Array.isArray(j?.features) ? j.features.length : 0;
        }
      } catch {
        usgsLatency = Math.round(performance.now() - s0);
      }
    })(),
    (async () => {
      const s0 = performance.now();
      try {
        const res = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=12.28&longitude=93.86&current=wind_speed_10m',
          { signal: AbortSignal.timeout(9000) }
        );
        omLatency = Math.round(performance.now() - s0);
        if (res.ok) omOnline = true;
      } catch {
        omLatency = Math.round(performance.now() - s0);
      }
    })()
  ]);

  return {
    status: 'fallback',
    activeVolcanoes: active,
    archivedVolcanoes: archived,
    staleArchivedCount: archived.length,
    sourcesHealth: {
      nasa_eonet: { online: eonetOnline, latency_ms: eonetLatency, count: active.length },
      gdacs: { online: false, count: 0 },
      usgs_seismic: { online: usgsOnline, latency_ms: usgsLatency, count: usgsCount },
      open_meteo: { online: omOnline, latency_ms: omLatency, checked_count: active.length }
    },
    checkedAtUtc,
    checkedAtIso,
    isBackendLive: false
  };
}

const VOLCANO_API_BASE =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? ''
    : 'https://chakra-ai-61h6.onrender.com';

const VOLCANO_CONSENSUS_STORAGE_KEY = 'chakra_volcano_consensus_cache_v2';
let _memoryVolcanoConsensusCache: VolcanoConsensusPayload | null = null;

export function getCachedVolcanoConsensusFallback(): VolcanoConsensusPayload | null {
  if (_memoryVolcanoConsensusCache) {
    return _memoryVolcanoConsensusCache;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(VOLCANO_CONSENSUS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VolcanoConsensusPayload;
    if (parsed && Array.isArray(parsed.activeVolcanoes)) {
      _memoryVolcanoConsensusCache = { ...parsed, isBackendLive: false };
      return _memoryVolcanoConsensusCache;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function persistVolcanoConsensusCache(payload: VolcanoConsensusPayload): void {
  if (!payload) return;
  _memoryVolcanoConsensusCache = payload;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOLCANO_CONSENSUS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export async function fetchVolcanoConsensus(
  forceRefresh = false
): Promise<VolcanoConsensusPayload> {
  try {
    const query = forceRefresh ? '?force_refresh=true' : '';
    const res = await fetch(`${VOLCANO_API_BASE}/api/volcano/live-consensus${query}`, {
      signal: AbortSignal.timeout(28000)
    });
    if (res.ok) {
      const data = await res.json();
      const parsed: VolcanoConsensusPayload = {
        status: String(data.status || 'ok'),
        activeVolcanoes: Array.isArray(data.active_volcanoes)
          ? data.active_volcanoes.map(mapRawVolcano)
          : [],
        archivedVolcanoes: Array.isArray(data.archived_volcanoes)
          ? data.archived_volcanoes.map(mapRawArchivedVolcano)
          : [],
        staleArchivedCount: Number(data.stale_archived_count ?? 0),
        sourcesHealth: {
          nasa_eonet: data.sources_health?.nasa_eonet ?? { online: false, count: 0 },
          gdacs: data.sources_health?.gdacs ?? { online: false, count: 0 },
          usgs_seismic: data.sources_health?.usgs_seismic ?? { online: false, count: 0 },
          open_meteo: data.sources_health?.open_meteo ?? { online: false, checked_count: 0 }
        },
        checkedAtUtc: String(data.checked_at_utc || ''),
        checkedAtIso: String(data.checked_at_iso || new Date().toISOString()),
        isBackendLive: true
      };
      persistVolcanoConsensusCache(parsed);
      return parsed;
    }
  } catch {
    // Fall back to cached consensus or direct EONET read below if FastAPI backend is offline
  }
  return getCachedVolcanoConsensusFallback() || fetchBrowserVolcanoFallback();
}

export async function fetchVolcanoArchive(): Promise<{
  archivedVolcanoes: ArchivedVolcanoItem[];
  staleArchivedCount: number;
  checkedAtIso: string;
}> {
  try {
    const res = await fetch(`${VOLCANO_API_BASE}/api/volcano/archive`, {
      signal: AbortSignal.timeout(12000)
    });
    if (res.ok) {
      const data = await res.json();
      return {
        archivedVolcanoes: Array.isArray(data.archived_volcanoes)
          ? data.archived_volcanoes.map(mapRawArchivedVolcano)
          : [],
        staleArchivedCount: Number(data.stale_archived_count ?? 0),
        checkedAtIso: String(data.checked_at_iso || new Date().toISOString())
      };
    }
  } catch {
    // Ignore and return empty backend list; benchmarks still render
  }
  return {
    archivedVolcanoes: [],
    staleArchivedCount: 0,
    checkedAtIso: new Date().toISOString()
  };
}

function mapRawCatalogVolcano(raw: any): CatalogVolcanoItem {
  const avCode = String(raw.aviation_code || 'Green');
  const aviationCode: VolcanoAviationCode =
    avCode === 'Red' || avCode === 'Orange' || avCode === 'Yellow' ? avCode : 'Green';
  const rawStatus = String(raw.status || 'NON_ACTIVE');
  const status: VolcanoCatalogStatus =
    rawStatus === 'ACTIVE' || rawStatus === 'UNREST' ? rawStatus : 'NON_ACTIVE';

  return {
    id: String(raw.id || `cat-${raw.lat}-${raw.lng}`),
    volcanoNumber: String(raw.volcano_number || ''),
    name: String(raw.name || 'Unnamed Volcano'),
    country: String(raw.country || 'International'),
    region: String(raw.region || 'Global Volcanic Arc'),
    volcanoType: String(raw.volcano_type || 'Stratovolcano'),
    tectonicSetting: String(raw.tectonic_setting || 'Subduction / Arc'),
    lat: Number(raw.lat ?? 0),
    lng: Number(raw.lng ?? 0),
    elevationM: Number(raw.elevation_m ?? 0),
    status,
    aviationCode,
    lastEruption: String(raw.last_eruption || 'Holocene'),
    lastFixUtc: String(raw.last_fix_utc || raw.last_eruption || 'Holocene'),
    tremorCount50km: Number(raw.tremor_count_50km ?? 0),
    maxQuakeMag: raw.max_quake_mag != null ? Number(raw.max_quake_mag) : null,
    windKt: raw.wind_kt != null ? Number(raw.wind_kt) : null,
    ashDriftDeg: raw.ash_drift_deg != null ? Number(raw.ash_drift_deg) : null,
    ashDriftCompass: raw.ash_drift_compass ? String(raw.ash_drift_compass) : null,
    veiEstimate: raw.vei_estimate != null ? Number(raw.vei_estimate) : null,
    consensusStatus:
      raw.consensus_status === 'VERIFIED_ACTIVE'
        ? 'VERIFIED_ACTIVE'
        : raw.consensus_status === 'ADVISORY_WATCH'
        ? 'ADVISORY_WATCH'
        : null,
    votes: raw.votes != null ? Number(raw.votes) : null,
    signals: Array.isArray(raw.signals) ? raw.signals.map(String) : [],
    sourceUrl: raw.source_url || null
  };
}

function mapRawHotspot(raw: any): VolcanicHotspotItem {
  return {
    id: String(raw.id || raw.name),
    name: String(raw.name || 'Volcanic Hotspot'),
    lat: Number(raw.lat ?? 0),
    lng: Number(raw.lng ?? 0),
    elevationM: Number(raw.elevation_m ?? 0),
    country: String(raw.country || ''),
    region: String(raw.region || ''),
    tectonicType: String(raw.tectonic_type || 'Mantle Plume'),
    status: String(raw.status || 'HOTSPOT'),
    summary: String(raw.summary || '')
  };
}

const VOLCANO_CATALOG_STORAGE_KEY = 'chakra_volcano_catalog_cache_v2';
let _memoryVolcanoCatalogCache: VolcanoCatalogPayload | null = null;

export function getCachedVolcanoCatalogFallback(): VolcanoCatalogPayload | null {
  if (_memoryVolcanoCatalogCache && _memoryVolcanoCatalogCache.totalCount > 0) {
    return _memoryVolcanoCatalogCache;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(VOLCANO_CATALOG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VolcanoCatalogPayload;
    if (parsed && Array.isArray(parsed.volcanoes) && parsed.volcanoes.length > 0) {
      _memoryVolcanoCatalogCache = { ...parsed, isBackendLive: false };
      return _memoryVolcanoCatalogCache;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function persistVolcanoCatalogCache(payload: VolcanoCatalogPayload): void {
  if (!payload || payload.volcanoes.length === 0) return;
  _memoryVolcanoCatalogCache = payload;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOLCANO_CATALOG_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota exceeded
  }
}

export async function fetchVolcanoCatalog(forceRefresh = false): Promise<VolcanoCatalogPayload | null> {
  try {
    const query = forceRefresh ? '?force_refresh=true' : '';
    const res = await fetch(`${VOLCANO_API_BASE}/api/volcano/catalog${query}`, {
      signal: AbortSignal.timeout(28000)
    });
    if (res.ok) {
      const data = await res.json();
      const parsed: VolcanoCatalogPayload = {
        status: String(data.status || 'ok'),
        activeCount: Number(data.active_count ?? 0),
        activeNames: Array.isArray(data.active_names) ? data.active_names.map(String) : [],
        unrestCount: Number(data.unrest_count ?? 0),
        nonActiveCount: Number(data.non_active_count ?? 0),
        totalCount: Number(data.total_count ?? 0),
        volcanoes: Array.isArray(data.volcanoes) ? data.volcanoes.map(mapRawCatalogVolcano) : [],
        hotspots: Array.isArray(data.hotspots) ? data.hotspots.map(mapRawHotspot) : [],
        sourcesHealth: {
          nasa_eonet: data.sources_health?.nasa_eonet ?? { online: false, count: 0 },
          gdacs: data.sources_health?.gdacs ?? { online: false, count: 0 },
          usgs_seismic: data.sources_health?.usgs_seismic ?? { online: false, count: 0 },
          open_meteo: data.sources_health?.open_meteo ?? { online: false, checked_count: 0 }
        },
        checkedAtUtc: String(data.checked_at_utc || ''),
        checkedAtIso: String(data.checked_at_iso || new Date().toISOString()),
        catalogCachedUtc: data.catalog_cached_utc ? String(data.catalog_cached_utc) : undefined,
        isBackendLive: true
      };
      if (parsed.volcanoes.length > 0) {
        persistVolcanoCatalogCache(parsed);
        return parsed;
      }
    }
  } catch {
    // Graceful fallback below to preserve last successfully loaded catalog
  }
  return getCachedVolcanoCatalogFallback();
}
