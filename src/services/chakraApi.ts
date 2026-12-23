/**
 * Typed Self-Hosted FastAPI + SQLite Backend API Client for CHAKRA-AI v3.0
 * Includes PBKDF2-backed Bearer token persistence and RBAC enforcement.
 */

const AUTH_TOKEN_STORAGE_KEY = 'chakra_auth_token';

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
}

export function clearAuthToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
}

export interface BackendHealthStatus {
  connected: boolean;
  storageMode: 'sqlite_persistent' | 'offline_fallback';
  dbEngineLabel: string;
}

export interface BackendWebhookSub {
  id: string;
  org_name: string;
  org_type: 'MUNICIPALITY' | 'NGO_RELIEF' | 'LOGISTICS_FLEET';
  target_url: string;
  events: string[];
  enabled?: boolean;
  last_status?: 'ACTIVE' | 'DELIVERED_200' | 'PAUSED';
  last_latency_ms?: number | null;
}

export interface AuthUserDTO {
  id: string;
  email: string;
  full_name: string;
  role: 'IMD_SCIENTIST' | 'NDRF_COMMANDER';
  created_at_utc?: string;
}

export interface AuthResponseDTO {
  user: AuthUserDTO;
  token: string;
  expires_at_utc: string;
}

export type AuthApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

async function fetchJson<T>(url: string, options?: RequestInit, timeoutMs = 2500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const token = getAuthToken();
  try {
    const resp = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options?.headers || {})
      }
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAuth<T>(url: string, options?: RequestInit): Promise<AuthApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  const token = getAuthToken();
  try {
    const resp = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options?.headers || {})
      }
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: typeof body?.detail === 'string' ? body.detail : `Authentication failed (HTTP ${resp.status})`
      };
    }
    return { ok: true, data: body as T };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Unable to reach self-hosted FastAPI authentication server on port 8000.'
    };
  } finally {
    clearTimeout(timer);
  }
}

export const chakraApi = {
  async getHealth(): Promise<BackendHealthStatus> {
    const data = await fetchJson<{
      status: string;
      storage_mode: 'sqlite_persistent';
      database?: { engine: string; db_file: string };
    }>('https://chakra-ai-61h6.onrender.com/api/v1/health');
    if (!data) {
      return {
        connected: false,
        storageMode: 'offline_fallback',
        dbEngineLabel: 'Offline'
      };
    }
    return {
      connected: data.status === 'operational',
      storageMode: data.storage_mode || 'sqlite_persistent',
      dbEngineLabel: 'FastAPI + SQLite'
    };
  },

  async login(payload: {
    email: string;
    password: string;
    role: 'IMD_SCIENTIST' | 'NDRF_COMMANDER';
  }): Promise<AuthApiResult<AuthResponseDTO>> {
    const res = await fetchAuth<AuthResponseDTO>('https://chakra-ai-61h6.onrender.com/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      setAuthToken(res.data.token);
    }
    return res;
  },

  async register(payload: {
    email: string;
    full_name: string;
    password: string;
    role: 'IMD_SCIENTIST' | 'NDRF_COMMANDER';
  }): Promise<AuthApiResult<AuthResponseDTO>> {
    const res = await fetchAuth<AuthResponseDTO>('https://chakra-ai-61h6.onrender.com/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      setAuthToken(res.data.token);
    }
    return res;
  },

  async getMe(): Promise<{ user: AuthUserDTO; expires_at_utc?: string } | null> {
    const token = getAuthToken();
    if (!token) return null;
    const res = await fetchJson<{ user: AuthUserDTO; expires_at_utc?: string }>('https://chakra-ai-61h6.onrender.com/api/v1/auth/me');
    if (!res) {
      clearAuthToken();
      return null;
    }
    return res;
  },

  async logout(): Promise<void> {
    if (getAuthToken()) {
      await fetchJson('https://chakra-ai-61h6.onrender.com/api/v1/auth/logout', { method: 'POST' });
    }
    clearAuthToken();
  },

  async pushTrackShift(payload: {
    storm_id: string;
    lat_delta_deg: number;
    lng_delta_deg: number;
    timeline_offset_hours: number;
    intensity_delta_kt: number;
    reason: string;
  }) {
    return fetchJson('https://chakra-ai-61h6.onrender.com/api/v1/telemetry/track-shift', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async executeAgentCommand(payload: {
    storm_id: string;
    query: string;
    current_shift: {
      storm_id: string;
      lat_delta_deg: number;
      lng_delta_deg: number;
      timeline_offset_hours: number;
      intensity_delta_kt: number;
      reason: string;
    };
  }) {
    return fetchJson<{
      reply: string;
      action_executed: string;
      cap_xml_broadcast?: string | null;
      rag_citations: string[];
      updated_metrics: {
        total_population_at_risk: number;
        peak_gusts_kt: number;
        peak_gusts_kmh: number;
        projected_surge_meters: number;
      };
    }>('https://chakra-ai-61h6.onrender.com/api/v1/agent/command', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async getShelterReroutes(stormId: string) {
    return fetchJson<{ reroutes: Record<string, number> }>(`https://chakra-ai-61h6.onrender.com/api/v1/shelters/${stormId}`);
  },

  async persistShelterReroute(stormId: string, shelterId: string, transferredCount: number, undo = false) {
    return fetchJson('https://chakra-ai-61h6.onrender.com/api/v1/shelters/reroute', {
      method: 'POST',
      body: JSON.stringify({
        storm_id: stormId,
        shelter_id: shelterId,
        transferred_count: transferredCount,
        undo
      })
    });
  },

  async getDistrictDeployments(stormId: string) {
    return fetchJson<{ deployments: Record<string, boolean> }>(`https://chakra-ai-61h6.onrender.com/api/v1/districts/deployments/${stormId}`);
  },

  async persistDistrictDeployment(stormId: string, districtName: string, deployed: boolean) {
    return fetchJson('https://chakra-ai-61h6.onrender.com/api/v1/districts/deploy', {
      method: 'POST',
      body: JSON.stringify({
        storm_id: stormId,
        district_name: districtName,
        deployed
      })
    });
  },

  async getSarDispatches(stormId: string) {
    return fetchJson<{
      dispatches: { grid_id: string; dispatched_at_utc: string }[];
    }>(`https://chakra-ai-61h6.onrender.com/api/v1/sar/dispatches/${stormId}`);
  },

  async runSarAnalysis(stormId: string) {
    return fetchJson('https://chakra-ai-61h6.onrender.com/api/v1/sar/analyze-damage', {
      method: 'POST',
      body: JSON.stringify({ storm_id: stormId })
    });
  },

  async persistSarDispatch(
    stormId: string,
    gridId: string,
    damageClass: string,
    strandedEstimate: number,
    active: boolean
  ) {
    return fetchJson('https://chakra-ai-61h6.onrender.com/api/v1/sar/dispatch', {
      method: 'POST',
      body: JSON.stringify({
        storm_id: stormId,
        grid_id: gridId,
        damage_class: damageClass,
        stranded_estimate: strandedEstimate,
        active
      })
    });
  },

  async listWebhooks() {
    return fetchJson<{ storage_mode: string; subscriptions: BackendWebhookSub[] }>('https://chakra-ai-61h6.onrender.com/api/v1/webhooks');
  },

  async subscribeWebhook(
    apiKey: string,
    payload: {
      org_name: string;
      org_type: 'MUNICIPALITY' | 'NGO_RELIEF' | 'LOGISTICS_FLEET';
      target_url: string;
      subscribed_events: string[];
    }
  ) {
    return fetchJson<{ subscription: BackendWebhookSub }>('https://chakra-ai-61h6.onrender.com/api/v1/webhooks/subscribe', {
      method: 'POST',
      headers: { 'X-CHAKRA-API-KEY': apiKey },
      body: JSON.stringify(payload)
    });
  },

  async toggleWebhook(webhookId: string, enabled: boolean) {
    return fetchJson(`https://chakra-ai-61h6.onrender.com/api/v1/webhooks/${webhookId}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled })
    });
  },

  async deleteWebhook(webhookId: string) {
    return fetchJson(`https://chakra-ai-61h6.onrender.com/api/v1/webhooks/${webhookId}`, {
      method: 'DELETE'
    });
  },

  async fanoutWebhook(apiKey: string, stormId: string, payload: Record<string, unknown>) {
    return fetchJson<{
      hmac_sha256_signature: string;
      dispatched_at_utc: string;
      deliveries: { id: string; status: string; latency_ms: number | null }[];
    }>('https://chakra-ai-61h6.onrender.com/api/v1/webhooks/fanout', {
      method: 'POST',
      headers: { 'X-CHAKRA-API-KEY': apiKey },
      body: JSON.stringify({
        storm_id: stormId,
        event_name: 'evacuation.directive.updated',
        payload
      })
    });
  }
};
