/**
 * Automatic Archiving Store for Ended Live Cyclones
 * - Continuously tracks peak wind, min MSLP, basin & track for active storms ('chakra_seen_live_storms_v1')
 * - Promotes any disappeared or closed EONET tropical cyclone into 'chakra_auto_archived_cyclones_v1'
 * - Syncs best-effort with FastAPI /api/archive when available
 */

import { BASINS_CONFIG, HISTORICAL_CYCLONES, SCALE_BRACKETS } from '../data/globalBasins';
import { buildDynamicRegionalDistricts } from '../data/regionalPresets';
import { CycloneData, GlobalBasinId, IntensityDataPoint, TrackMilestone } from '../types/cyclone';
import { computeLatitudeClimatologySst, deriveThermodynamicMetrics } from './thermodynamics';

const SEEN_STORMS_KEY = 'chakra_seen_live_storms_v1';
const AUTO_ARCHIVED_KEY = 'chakra_auto_archived_cyclones_v1';
const TROPICAL_ARCHIVE_REGEX = /cyclone|hurricane|typhoon|tropical storm|depression|06B/i;

function safeReadMap(key: string): Record<string, CycloneData> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function safeWriteMap(key: string, map: Record<string, CycloneData>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function normalizeArchiveStormName(nameOrTitle: string): string {
  return (nameOrTitle || '')
    .replace(
      /^(extremely\s+severe\s+|very\s+severe\s+|severe\s+|super\s+)?(tropical\s+)?(cyclone|hurricane|typhoon|storm|depression)\s+/i,
      ''
    )
    .replace(/[·•|()]/g, ' ')
    .replace(/\b\d{2}[PSWBAE]\b/gi, '')
    .replace(/-\d+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getArchiveDedupeKey(storm: CycloneData): string {
  const normalizedName = normalizeArchiveStormName(storm.name || '');
  const year =
    storm.archiveMetadata?.year ||
    Number((storm.track?.[storm.track.length - 1]?.timestamp || '').slice(0, 4)) ||
    new Date().getUTCFullYear();
  return `${normalizedName}-${year}`;
}

function pickStrongerArchivedStorm(a: CycloneData, b: CycloneData): CycloneData {
  if (b.maxSustainedWindKt !== a.maxSustainedWindKt) {
    return b.maxSustainedWindKt > a.maxSustainedWindKt ? b : a;
  }
  const aTrackLen = a.track?.length || 0;
  const bTrackLen = b.track?.length || 0;
  if (bTrackLen !== aTrackLen) {
    return bTrackLen > aTrackLen ? b : a;
  }
  return a;
}

export function deduplicateArchivedMap(map: Record<string, CycloneData>): Record<string, CycloneData> {
  const byNameYear = new Map<string, { id: string; storm: CycloneData }>();
  for (const [id, storm] of Object.entries(map)) {
    if (!storm || !storm.name) continue;
    const key = getArchiveDedupeKey(storm);
    const existing = byNameYear.get(key);
    if (!existing) {
      byNameYear.set(key, { id, storm });
    } else {
      const winner = pickStrongerArchivedStorm(existing.storm, storm);
      const winnerId = winner === storm ? id : existing.id;
      byNameYear.set(key, { id: winnerId, storm: winner });
    }
  }
  const result: Record<string, CycloneData> = {};
  for (const { id, storm } of byNameYear.values()) {
    result[id] = storm;
  }
  return result;
}

function inferBasin(lat: number, lng: number): GlobalBasinId {
  if (lat >= 0) {
    if (lng >= 40 && lng <= 100) return 'nio';
    if (lng > 100 && lng <= 180) return 'wnp';
    return 'natl';
  }
  if (lat < 0 && (lng >= 135 || lng <= -120)) return 'aus';
  if (lng >= 25 && lng < 95) return 'swio';
  return 'aus';
}

function getCategory(basinId: GlobalBasinId, windKt: number) {
  const brackets =
    basinId === 'nio'
      ? SCALE_BRACKETS.imd
      : basinId === 'natl'
      ? SCALE_BRACKETS.saffirSimpson
      : basinId === 'wnp'
      ? SCALE_BRACKETS.jma
      : basinId === 'swio'
      ? SCALE_BRACKETS.swio
      : SCALE_BRACKETS.australian;
  return brackets.find((b) => windKt >= b.minKt && windKt <= b.maxKt) || brackets[0];
}

/**
 * Updates seen live storm records with highest wind, lowest MSLP, and full track.
 */
export function recordSeenLiveStorms(liveCyclones: CycloneData[]): void {
  if (!liveCyclones.length) return;
  const seen = safeReadMap(SEEN_STORMS_KEY);

  for (const storm of liveCyclones) {
    const prev = seen[storm.id];
    if (!prev) {
      seen[storm.id] = storm;
      continue;
    }

    const bestWind = Math.max(prev.maxSustainedWindKt, storm.maxSustainedWindKt);
    const bestGust = Math.max(prev.gustWindKt, storm.gustWindKt);
    const bestPressure = Math.min(prev.centralPressureHpa, storm.centralPressureHpa);
    const mergedTrackMap = new Map<string, TrackMilestone>();
    [...(prev.track || []), ...(storm.track || [])].forEach((m) => {
      mergedTrackMap.set(`${m.timestamp}-${m.lat}-${m.lng}`, { ...m, type: 'past' });
    });
    const mergedTrack = Array.from(mergedTrackMap.values()).slice(-24);
    if (mergedTrack.length) {
      mergedTrack[mergedTrack.length - 1].type = 'current';
    }

    const peakCat = getCategory(storm.basinId, bestWind);
    seen[storm.id] = {
      ...storm,
      maxSustainedWindKt: bestWind,
      gustWindKt: bestGust,
      centralPressureHpa: bestPressure,
      categoryCode: peakCat.code,
      categoryFull: peakCat.label,
      track: mergedTrack
    };
  }

  safeWriteMap(SEEN_STORMS_KEY, seen);
}

function toAutoArchivedCyclone(storm: CycloneData, closedDateIso?: string): CycloneData {
  const finalDate = (closedDateIso || storm.track[storm.track.length - 1]?.timestamp || new Date().toISOString()).slice(0, 10);
  const year = Number(finalDate.slice(0, 4)) || new Date().getUTCFullYear();
  const track = storm.track.map((pt, idx) => ({
    ...pt,
    type: idx === storm.track.length - 1 ? ('forecast' as const) : ('past' as const),
    isLandfall: idx === storm.track.length - 1
  }));

  return {
    ...storm,
    isLive: false,
    isHistorical: true,
    status: 'Auto-Archived · Live Feed',
    archiveMetadata: {
      year,
      peakIntensityLabel: `${storm.categoryFull} (${storm.maxSustainedWindKt} kt)`,
      landfallDate: finalDate,
      affectedPopulation: `${storm.districtImpacts.reduce((acc, d) => acc + d.populationM, 0).toFixed(2)}M Sector Exposure`,
      sarPostMortem: `Automatically promoted from live NASA EONET / Open-Meteo telemetry after storm closure on ${finalDate}. Peak tracked wind ${storm.maxSustainedWindKt} kt (${storm.centralPressureHpa} hPa).`,
      keyLessons: 'Preserved full 9-point sea-ring track and thermodynamic history for post-event SAR and evacuation replay.',
      autoArchived: true,
      archivedAtIso: new Date().toISOString()
    },
    track
  };
}

function buildArchivedFromClosedEonet(ev: any): CycloneData | null {
  const title = String(ev?.title || '').trim();
  if (!TROPICAL_ARCHIVE_REGEX.test(title)) return null;
  const geom: any[] = Array.isArray(ev?.geometry) ? ev.geometry : [];
  if (!geom.length) return null;

  const last = geom[geom.length - 1];
  const lng = Number(Number(last?.coordinates?.[0]).toFixed(2));
  const lat = Number(Number(last?.coordinates?.[1]).toFixed(2));
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;

  let peakKt = 40;
  geom.forEach((pt) => {
    const val = Number(pt?.magnitudeValue ?? 0);
    if (!Number.isNaN(val) && val > peakKt) peakKt = Math.round(val);
  });

  const basinId = inferBasin(lat, lng);
  const basinCfg = BASINS_CONFIG[basinId];
  const cat = getCategory(basinId, peakKt);
  const pressure = peakKt >= 110 ? 938 : peakKt >= 85 ? 956 : peakKt >= 64 ? 975 : 992;
  const cleanName = title.replace(/^Tropical Cyclone\s+/i, '').trim();
  const closedIso = String(ev?.closed || last?.date || new Date().toISOString());

  const track: TrackMilestone[] = geom.slice(-14).map((pt, idx, arr) => {
    const pLng = Number(Number(pt?.coordinates?.[0] ?? lng).toFixed(2));
    const pLat = Number(Number(pt?.coordinates?.[1] ?? lat).toFixed(2));
    const w = pt?.magnitudeValue ? Math.round(Number(pt.magnitudeValue)) : peakKt;
    const iso = String(pt?.date || closedIso);
    return {
      id: `${ev.id}-arch-${idx}`,
      time: `${iso.slice(5, 10)} ${iso.slice(11, 16)}Z`,
      timestamp: iso,
      type: idx === arr.length - 1 ? 'forecast' : 'past',
      isLandfall: idx === arr.length - 1,
      lat: pLat,
      lng: pLng,
      windSpeedKt: w,
      centralPressureHpa: pressure,
      category: getCategory(basinId, w).code
    };
  });

  const intensityEvolution: IntensityDataPoint[] = track.map((m) => ({
    time: m.time,
    fullDate: m.timestamp,
    observed: m.windSpeedKt,
    thresholdRI: 30,
    category: m.category
  }));

  const sst = computeLatitudeClimatologySst(lat);
  const thermo = deriveThermodynamicMetrics({
    lat,
    sstCelsius: sst,
    windKt: peakKt,
    riProbabilityPercent: peakKt >= 64 ? 48 : 28,
    sstSource: 'climatology-physics'
  });

  const storm: CycloneData = {
    id: String(ev.id).toLowerCase(),
    name: cleanName,
    basinId,
    basinName: basinCfg.name,
    continent: basinCfg.continent,
    agencyName: basinCfg.agency,
    rsmcName: basinCfg.rsmc,
    hemisphere: lat >= 0 ? 'NH' : 'SH',
    status: 'Auto-Archived · Live Feed',
    isLive: false,
    isHistorical: true,
    eonetId: String(ev.id),
    eonetSourceUrl: ev?.sources?.[0]?.url || ev?.link,
    categoryCode: cat.code,
    categoryFull: cat.label,
    patternBadge: `NASA EONET ${ev.id} · Closed`,
    riAlertText: 'Ended System · Auto-Archived',
    riDeltaKt: 0,
    confidenceScore: 91,
    bulletinNo: track.length,
    regionTypeLabel: basinId === 'nio' ? 'District / Coast' : 'Coastal Sector / Province',
    civilAgencyLabel: basinCfg.rsmc,
    classificationScaleName: basinCfg.scaleName,
    classificationBrackets: [cat],
    maxSustainedWindKt: peakKt,
    gustWindKt: Math.round(peakKt * 1.2),
    centralPressureHpa: pressure,
    dvorakRating: peakKt >= 80 ? 'T4.8' : 'T3.5',
    centreCoords: { lat, lng },
    movementText: `Closed ${closedIso.slice(0, 10)}`,
    riProbabilityPercent: peakKt >= 64 ? 48 : 28,
    riLeadTimeHours: 0,
    landfallWindowText: `Closed ${closedIso.slice(0, 10)}`,
    landfallLocationText: `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`,
    track,
    coneOfUncertainty: [],
    intensityEvolution,
    sensors: [
      {
        id: 'eonet-closed',
        name: 'NASA EONET Archive Registry',
        sensorType: 'Closed Tropical Cyclone Track',
        status: 'NOMINAL',
        badgeColor: 'green',
        description: `Promoted automatically upon NASA EONET closure (${track.length} historical fixes).`,
        channel: 'EONET status=closed',
        resolution: 'Best Track Fixes',
        confidence: 94
      }
    ],
    thermodynamics: {
      sstCelsius: thermo.sstCelsius,
      shearKt: thermo.shearKt,
      divergence: thermo.divergence,
      sstAnomalyCelsius: thermo.sstAnomalyCelsius,
      oceanHeatContentKj: thermo.oceanHeatContentKj
    },
    attentionHeads: [
      {
        id: 'vortex-lock',
        name: '9-Point Surface Vortex Lock',
        label: 'Peak Intensity Core',
        description: `Peak archived system core at ${lat.toFixed(2)}°, ${lng.toFixed(2)}° (${peakKt} kt).`,
        focalFeature: 'Eyewall Ring Maximum',
        temperaturePeak: peakKt >= 85 ? '-85°C' : '-76°C',
        weight: 0.91
      }
    ],
    districtImpacts: [],
    officialAdvisory: {
      bulletinHeader: `AUTO-ARCHIVED FINAL REPORT · ${title}`,
      cycloneDesignation: `${cat.label} (${cat.code})`,
      locationSummary: `Final fix at ${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}.`,
      intensitySummary: `Peak tracked wind ${peakKt} kt, min pressure ~${pressure} hPa.`,
      projectedLandfall: `Archived automatically after closure on ${closedIso.slice(0, 10)}.`,
      warningsSummary: 'Post-event archive replay mode.',
      portWarnings: ['All coastal port signals lowered after system dissipation.'],
      fishermenAdvisory: 'Historical storm archive record.'
    },
    archiveMetadata: {
      year: Number(closedIso.slice(0, 4)) || new Date().getUTCFullYear(),
      peakIntensityLabel: `${cat.label} (${peakKt} kt)`,
      landfallDate: closedIso.slice(0, 10),
      affectedPopulation: 'Regional Coastal Watch',
      sarPostMortem: `Automatically promoted from NASA EONET status=closed (${ev.id}). Recorded ${track.length} track positions with peak wind ${peakKt} kt.`,
      keyLessons: 'Included automatically in Past Cyclones Archive for evacuation & SAR post-mortem drills.',
      autoArchived: true,
      archivedAtIso: new Date().toISOString()
    }
  };

  storm.districtImpacts = buildDynamicRegionalDistricts(storm);
  return storm;
}

/**
 * Promotes any ended storm (disappeared from open OR returned in EONET status=closed)
 * into 'chakra_auto_archived_cyclones_v1' and syncs best-effort with /api/archive.
 */
export function promoteEndedLiveCyclones(
  currentOpenIds: Set<string>,
  closedEonetEvents: any[] = [],
  activeCyclones: CycloneData[] = []
): CycloneData[] {
  const seen = safeReadMap(SEEN_STORMS_KEY);
  const archived = safeReadMap(AUTO_ARCHIVED_KEY);
  const newlyPromoted: CycloneData[] = [];

  const activeNormNames = new Set(
    activeCyclones.map((c) => normalizeArchiveStormName(c.name)).filter(Boolean)
  );
  const isCurrentlyActive = (id: string, name: string) =>
    currentOpenIds.has(id.toLowerCase()) || activeNormNames.has(normalizeArchiveStormName(name));

  // Purge any active cyclone that might have lingered in auto-archive before dissipation
  for (const [id, storm] of Object.entries(archived)) {
    if (isCurrentlyActive(id, storm.name)) {
      delete archived[id];
    }
  }

  // 1. Disappeared previously active storms -> promote to archive
  for (const [id, storm] of Object.entries(seen)) {
    if (!isCurrentlyActive(id, storm.name)) {
      if (!archived[id] && !HISTORICAL_CYCLONES[id]) {
        const closedEv = closedEonetEvents.find((ev) => String(ev?.id || '').toLowerCase() === id);
        const promoted = toAutoArchivedCyclone(storm, closedEv?.closed);
        archived[id] = promoted;
        newlyPromoted.push(promoted);
      }
      delete seen[id];
    }
  }

  // 2. Recent NASA EONET closed severe storms (skip duplicates, active storms & static benchmarks)
  for (const ev of closedEonetEvents.slice(0, 10)) {
    const id = String(ev?.id || '').toLowerCase();
    if (!id || archived[id] || HISTORICAL_CYCLONES[id]) continue;
    const rawTitle = String(ev?.title || '');
    if (isCurrentlyActive(id, rawTitle)) continue;

    const cleanTitle = normalizeArchiveStormName(rawTitle);
    const matchesStatic = Object.values(HISTORICAL_CYCLONES).some((h) =>
      cleanTitle.includes(h.name.toLowerCase())
    );
    if (matchesStatic) continue;

    const promoted = buildArchivedFromClosedEonet(ev);
    if (promoted) {
      archived[id] = promoted;
      newlyPromoted.push(promoted);
    }
  }

  const dedupedArchived = deduplicateArchivedMap(archived);
  safeWriteMap(SEEN_STORMS_KEY, seen);
  safeWriteMap(AUTO_ARCHIVED_KEY, dedupedArchived);

  // Best-effort non-blocking backend sync
  if (newlyPromoted.length > 0 && typeof fetch !== 'undefined') {
    newlyPromoted.forEach((item) => {
      fetch('https://chakra-ai-61h6.onrender.com/api/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storm_id: item.id, payload: item })
      }).catch(() => null);
    });
  }

  return Object.values(dedupedArchived);
}

export function getAllAutoArchivedCyclones(): Record<string, CycloneData> {
  const raw = safeReadMap(AUTO_ARCHIVED_KEY);
  const deduped = deduplicateArchivedMap(raw);
  if (Object.keys(deduped).length !== Object.keys(raw).length) {
    safeWriteMap(AUTO_ARCHIVED_KEY, deduped);
  }
  return deduped;
}

export function getMergedHistoricalCyclones(activeCyclones: CycloneData[] = []): Record<string, CycloneData> {
  const merged = deduplicateArchivedMap({
    ...HISTORICAL_CYCLONES,
    ...getAllAutoArchivedCyclones()
  });

  if (!activeCyclones.length) return merged;

  const activeIds = new Set(activeCyclones.map((c) => c.id.toLowerCase()));
  const activeNames = new Set(
    activeCyclones.map((c) => normalizeArchiveStormName(c.name)).filter(Boolean)
  );

  const filtered: Record<string, CycloneData> = {};
  for (const [id, storm] of Object.entries(merged)) {
    const normName = normalizeArchiveStormName(storm.name);
    if (activeIds.has(id.toLowerCase()) || (normName && activeNames.has(normName))) {
      continue;
    }
    filtered[id] = storm;
  }
  return filtered;
}
