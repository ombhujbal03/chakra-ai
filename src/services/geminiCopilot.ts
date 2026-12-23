import { CycloneData } from '../types/cyclone';
import { DynamicStormMetrics, TrackVectorShift } from '../hooks/useRealtimeStormMetrics';
import { ShelterStateItem } from '../context/ChakraGlobalContext';
import { getRegionalPreset } from '../data/regionalPresets';

export const GEMINI_KEY_STORAGE_KEY = 'chakra_gemini_api_key';
const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

export type CopilotActionType =
  | 'NONE'
  | 'SHIFT_TRACK'
  | 'ACCELERATE_LANDFALL'
  | 'REROUTE_SHELTERS'
  | 'GENERATE_CAP_XML';

export type CopilotKeySource =
  | 'backend_gemini'
  | 'browser_key'
  | 'vite_env'
  | 'offline_fallback';

export interface CopilotStructuredResponse {
  reply: string;
  action: CopilotActionType;
  parameters: {
    lat_delta_deg?: number;
    lng_delta_deg?: number;
    intensity_delta_kt?: number;
    timeline_offset_hours?: number;
    shelter_id?: string;
  };
  source: CopilotKeySource;
  model: string;
  errorNote?: string;
}

export function getStoredGeminiKey(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  return (window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY) || '').trim();
}

export function setStoredGeminiKey(key: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const cleaned = key.trim();
  if (!cleaned) {
    window.localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
  } else {
    window.localStorage.setItem(GEMINI_KEY_STORAGE_KEY, cleaned);
  }
}

export function clearStoredGeminiKey(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
}

export function getViteEnvGeminiKey(): string {
  return String((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GEMINI_API_KEY || '').trim();
}

export async function checkBackendGeminiStatus(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const resp = await fetch('https://chakra-ai-61h6.onrender.com/api/copilot/status', { signal: controller.signal });
    if (!resp.ok) return false;
    const data = (await resp.json()) as { backend_gemini_configured?: boolean };
    return Boolean(data?.backend_gemini_configured);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function buildStormContextPayload(
  storm: CycloneData,
  metrics: DynamicStormMetrics,
  vectorShift: TrackVectorShift,
  shelters: ShelterStateItem[]
) {
  const preset = getRegionalPreset(storm.basinId);
  const curLat = Number((storm.centreCoords.lat + (vectorShift.latDeltaDeg || 0)).toFixed(2));
  const curLng = Number((storm.centreCoords.lng + (vectorShift.lngDeltaDeg || 0)).toFixed(2));
  return {
    storm_id: storm.id,
    name: storm.name,
    basin_id: storm.basinId,
    basin_name: storm.basinName,
    rsmc_name: storm.rsmcName,
    category_code: storm.categoryCode,
    category_full: storm.categoryFull,
    live_coords: { lat: curLat, lng: curLng },
    sustained_wind_kt: metrics.peakSustainedWindKt,
    peak_gusts_kt: metrics.peakGustsKt,
    central_pressure_hpa: metrics.centralPressureHpa,
    projected_surge_m: metrics.projectedSurgeMeters,
    eta_landfall_hours: metrics.estimatedTimeToLandfallHours,
    population_at_risk: metrics.totalPopulationAtRisk,
    active_vector_shift: vectorShift,
    regional_sectors: (storm.districtImpacts || []).map((d) => ({
      district: d.district,
      state: d.state,
      alert_level: d.alertLevel,
      peak_gusts_kmh: d.peakGustsKmh,
      storm_surge: d.stormSurgeM,
      population_millions: d.populationM
    })),
    evacuation_corridors: preset.corridors.map((c) => ({
      id: c.id,
      corridor: c.corridorName,
      origin: c.originSector,
      destination: c.destinationHub,
      throughput_pax_hr: c.baseThroughput
    })),
    shelters: shelters.map((s) => ({
      id: s.id,
      name: s.name,
      occupied: s.occupied,
      capacity: s.capacity,
      occupancy_pct: Math.round((s.occupied / Math.max(1, s.capacity)) * 100),
      is_rerouted: s.isRerouted
    }))
  };
}

function buildSystemInstruction(contextObj: ReturnType<typeof buildStormContextPayload>): string {
  return [
    'You are CHAKRA-AI Agentic Command Co-Pilot for tropical cyclone meteorology, HURREVAC evacuation clearance, and NDMA/WMO emergency broadcasting.',
    `Ground every answer strictly in the currently active cyclone telemetry below (never invent unrelated Odisha or other-basin coordinates):\n${JSON.stringify(contextObj)}`,
    'Respond ONLY with valid JSON matching this exact schema:',
    '{',
    '  "reply": "Clear, concise operational response grounded in the active cyclone telemetry and sectors.",',
    '  "action": "NONE" | "SHIFT_TRACK" | "ACCELERATE_LANDFALL" | "REROUTE_SHELTERS" | "GENERATE_CAP_XML",',
    '  "parameters": {',
    '    "lat_delta_deg": number (optional, for SHIFT_TRACK, default 0.4),',
    '    "lng_delta_deg": number (optional, for SHIFT_TRACK, default 0.25),',
    '    "intensity_delta_kt": number (optional, for SHIFT_TRACK/ACCELERATE_LANDFALL),',
    '    "timeline_offset_hours": number (optional, for ACCELERATE_LANDFALL, e.g. -6),',
    '    "shelter_id": string (optional, e.g. "MCS-101" for REROUTE_SHELTERS)',
    '  }',
    '}',
    'Rules:',
    '- For casual greetings (hi, hello, help, status), summarize the active cyclone and return action="NONE" with parameters={}.',
    '- Only set action to SHIFT_TRACK, ACCELERATE_LANDFALL, REROUTE_SHELTERS, or GENERATE_CAP_XML when the user requests or clearly implies that operational simulation/command.'
  ].join('\n');
}

function normalizeParsedGeminiJson(
  rawText: string,
  source: CopilotKeySource
): CopilotStructuredResponse {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<CopilotStructuredResponse>;
  const validActions: CopilotActionType[] = [
    'NONE',
    'SHIFT_TRACK',
    'ACCELERATE_LANDFALL',
    'REROUTE_SHELTERS',
    'GENERATE_CAP_XML'
  ];
  const action = validActions.includes(parsed.action as CopilotActionType)
    ? (parsed.action as CopilotActionType)
    : 'NONE';

  return {
    reply: typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : cleaned,
    action,
    parameters: parsed.parameters && typeof parsed.parameters === 'object' ? parsed.parameters : {},
    source,
    model: 'gemini-2.5-flash'
  };
}

async function callDirectGeminiApi(
  apiKey: string,
  query: string,
  contextObj: ReturnType<typeof buildStormContextPayload>,
  source: 'browser_key' | 'vite_env'
): Promise<{ result?: CopilotStructuredResponse; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const resp = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(contextObj) }]
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: query }]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2
        }
      })
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = data?.error?.message || `Gemini API returned HTTP ${resp.status}`;
      return { error: msg };
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text || typeof text !== 'string') {
      return { error: 'Gemini API returned an empty response payload.' };
    }

    return { result: normalizeParsedGeminiJson(text, source) };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Network failure contacting Gemini 2.5 Flash.'
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function queryGeminiCopilot(params: {
  query: string;
  storm: CycloneData;
  metrics: DynamicStormMetrics;
  vectorShift: TrackVectorShift;
  shelters: ShelterStateItem[];
}): Promise<CopilotStructuredResponse> {
  const { query, storm, metrics, vectorShift, shelters } = params;
  const contextObj = buildStormContextPayload(storm, metrics, vectorShift, shelters);

  // 1. Check FastAPI backend POST /api/copilot/chat first
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch('https://chakra-ai-61h6.onrender.com/api/copilot/chat', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        storm_context: contextObj
      })
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as {
        configured?: boolean;
        reply?: string;
        action?: CopilotActionType;
        parameters?: CopilotStructuredResponse['parameters'];
        model?: string;
      };
      if (data?.configured && data.reply) {
        return {
          reply: data.reply,
          action: data.action || 'NONE',
          parameters: data.parameters || {},
          source: 'backend_gemini',
          model: data.model || 'gemini-2.5-flash'
        };
      }
    }
  } catch {
    // Backend unavailable or unconfigured -> check localStorage key next
  }

  // 2. Check browser localStorage key -> 3. Check VITE_GEMINI_API_KEY
  const localKey = getStoredGeminiKey();
  const envKey = getViteEnvGeminiKey();
  const activeClientKey = localKey || envKey;
  const keySource: 'browser_key' | 'vite_env' = localKey ? 'browser_key' : 'vite_env';

  let apiErrorNote: string | undefined;
  if (activeClientKey) {
    const liveCall = await callDirectGeminiApi(activeClientKey, query, contextObj, keySource);
    if (liveCall.result) {
      return liveCall.result;
    }
    apiErrorNote = liveCall.error;
  }

  // 4. Deterministic context-aware offline fallback
  return buildOfflineFallback(query, contextObj, apiErrorNote);
}

function buildOfflineFallback(
  query: string,
  ctx: ReturnType<typeof buildStormContextPayload>,
  errorNote?: string
): CopilotStructuredResponse {
  const q = query.trim().toLowerCase();
  const topSector =
    ctx.regional_sectors.find((s) => s.alert_level === 'Red')?.district ||
    ctx.regional_sectors[0]?.district ||
    'Primary Coastal Sector';
  const topCorridor = ctx.evacuation_corridors[0]?.corridor || 'Primary Evacuation Corridor';
  const coordStr = `${Math.abs(ctx.live_coords.lat).toFixed(2)}°${
    ctx.live_coords.lat >= 0 ? 'N' : 'S'
  }, ${Math.abs(ctx.live_coords.lng).toFixed(2)}°${ctx.live_coords.lng >= 0 ? 'E' : 'W'}`;

  const isGreeting =
    /^(hi|hello|hey|greetings|help|good\s*(morning|afternoon|evening)|status|summary)[\s!?.]*$/i.test(
      query.trim()
    ) ||
    (q.includes('help') && !q.includes('shift') && !q.includes('cap') && !q.includes('accelerate'));

  if (isGreeting) {
    return {
      reply: `Hello! Currently tracking ${ctx.name} (${ctx.category_full}) in ${ctx.basin_name} near ${coordStr} (${ctx.sustained_wind_kt} kt sustained / ${ctx.peak_gusts_kt} kt gusts). Top Red-Alert sector is ${topSector} along ${topCorridor}.`,
      action: 'NONE',
      parameters: {},
      source: 'offline_fallback',
      model: 'local-physics-fallback',
      errorNote
    };
  }

  if (q.includes('reroute') || q.includes('shelter') || q.includes('overflow')) {
    const highOccShelter = ctx.shelters.find((s) => !s.is_rerouted && s.occupancy_pct >= 85) || ctx.shelters[0];
    return {
      reply: `Triggering overflow convoy reroute from ${highOccShelter?.name || 'Primary Coastal Shelter'} toward inland nodal relief hub for ${ctx.name} (${topSector}).`,
      action: 'REROUTE_SHELTERS',
      parameters: { shelter_id: highOccShelter?.id || 'MCS-101' },
      source: 'offline_fallback',
      model: 'local-physics-fallback',
      errorNote
    };
  }

  if (q.includes('north') || q.includes('south') || q.includes('shift') || q.includes('track')) {
    const latDelta = q.includes('south') ? -0.35 : 0.4;
    return {
      reply: `Executed spatial swath intersection for ${ctx.name} near ${coordStr}: shifted vector by ${latDelta > 0 ? '+0.40°N' : '-0.35°S'}, +0.25°E and +10 kt core surge across ${topSector}.`,
      action: 'SHIFT_TRACK',
      parameters: { lat_delta_deg: latDelta, lng_delta_deg: 0.25, intensity_delta_kt: 10 },
      source: 'offline_fallback',
      model: 'local-physics-fallback',
      errorNote
    };
  }

  if (q.includes('accelerate') || q.includes('early') || q.includes('6h') || q.includes('timeline')) {
    return {
      reply: `Compressed ${ctx.name} landfall horizon by -6 hours with +15 kt intensification. Recommend immediate contraflow activation on ${topCorridor} for ${topSector}.`,
      action: 'ACCELERATE_LANDFALL',
      parameters: { timeline_offset_hours: -6, intensity_delta_kt: 15 },
      source: 'offline_fallback',
      model: 'local-physics-fallback',
      errorNote
    };
  }

  if (q.includes('cap') || q.includes('xml') || q.includes('broadcast') || q.includes('alert')) {
    return {
      reply: `Synthesized ITU-T X.1303 OASIS CAP v1.2 emergency broadcast packet for ${ctx.name} targeting ${topSector} (${coordStr}).`,
      action: 'GENERATE_CAP_XML',
      parameters: {},
      source: 'offline_fallback',
      model: 'local-physics-fallback',
      errorNote
    };
  }

  return {
    reply: `${ctx.name} (${ctx.category_full}) in ${ctx.basin_name} is at ${coordStr} with ${ctx.sustained_wind_kt} kt sustained winds (gusts ${ctx.peak_gusts_kt} kt, ${ctx.central_pressure_hpa} hPa). Top monitored sector ${topSector} faces +${ctx.projected_surge_m}m surge across ${ctx.population_at_risk.toLocaleString()} exposed residents.`,
    action: 'NONE',
    parameters: {},
    source: 'offline_fallback',
    model: 'local-physics-fallback',
    errorNote
  };
}
