import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  Clock,
  Compass,
  ExternalLink,
  Layers,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck
} from 'lucide-react';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { useLiveHazardPolling } from '../hooks/useLiveHazardPolling';
import { EarthquakeSectionTarget } from '../components/Sidebar';
import {
  QUAKE_REGION_PRESETS,
  QuakeCatalogEvent,
  QuakeForecastGridPayload,
  QuakeGridCell,
  QuakeModelId,
  QuakeRegionPreset,
  QuakeVerificationPayload,
  fetchEarthquakeForecastGrid,
  fetchEarthquakeRegionCell,
  fetchEarthquakeVerification,
  fetchRecentEarthquakes
} from '../services/earthquakeService';

interface EarthquakeRiskViewProps {
  activeSection: EarthquakeSectionTarget;
  onNavigateSection: (section: EarthquakeSectionTarget) => void;
  onElevatedCountChange?: (count: number) => void;
}

const SINGLE_WORLD_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180]
];

const MODEL_OPTIONS: { id: QuakeModelId; label: string }[] = [
  { id: 'ensemble', label: 'Ensemble (All)' },
  { id: 'etas', label: 'ETAS' },
  { id: 'bayesian', label: 'Bayesian' },
  { id: 'poisson', label: 'Poisson' },
  { id: 'xgboost', label: 'XGBoost Hook' },
  { id: 'convlstm', label: 'ConvLSTM Hook' }
];

const MAG_OPTIONS = [
  { val: 4.0, label: 'M ≥ 4.0' },
  { val: 5.0, label: 'M ≥ 5.0' },
  { val: 6.0, label: 'M ≥ 6.0' }
];

function formatPct(prob: number): string {
  const pct = prob * 100;
  if (pct >= 10) return `${pct.toFixed(1)}%`;
  if (pct >= 1) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(2)}%`;
}

function formatUtcShort(iso?: string | null): string {
  if (!iso) return '—';
  return iso.replace('T', ' ').replace('Z', ' UTC').slice(0, 20);
}

function getCellColor(prob: number): { stroke: string; fill: string; fillOpacity: number; badge: string } {
  if (prob >= 0.35) {
    return {
      stroke: '#be123c',
      fill: '#f43f5e',
      fillOpacity: 0.48,
      badge: 'bg-rose-50 text-rose-700 border-rose-200'
    };
  }
  if (prob >= 0.15) {
    return {
      stroke: '#c2410c',
      fill: '#f97316',
      fillOpacity: 0.4,
      badge: 'bg-orange-50 text-orange-800 border-orange-200'
    };
  }
  if (prob >= 0.05) {
    return {
      stroke: '#b45309',
      fill: '#f59e0b',
      fillOpacity: 0.28,
      badge: 'bg-amber-50 text-amber-800 border-amber-200'
    };
  }
  return {
    stroke: '#0284c7',
    fill: '#38bdf8',
    fillOpacity: 0.16,
    badge: 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
  };
}

type CatalogSortKey = 'time_ms' | 'mag' | 'depth_km' | 'horizontal_error_km';

export const EarthquakeRiskView: React.FC<EarthquakeRiskViewProps> = ({
  activeSection,
  onNavigateSection,
  onElevatedCountChange
}) => {
  const { userSession } = useChakraGlobal();
  const isNdrf = userSession?.role === 'NDRF_COMMANDER';

  const [minMag, setMinMag] = useState<number>(4.0);
  const [selectedModel, setSelectedModel] = useState<QuakeModelId>('ensemble');
  const [gridPayload, setGridPayload] = useState<QuakeForecastGridPayload | null>(null);
  const [recentEvents, setRecentEvents] = useState<QuakeCatalogEvent[]>([]);
  const [verification, setVerification] = useState<QuakeVerificationPayload | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<QuakeGridCell | null>(null);
  const [activePresetId, setActivePresetId] = useState<string>('global');

  // Map overlay toggles
  const [showGridLayer, setShowGridLayer] = useState<boolean>(true);
  const [showEpicenters, setShowEpicenters] = useState<boolean>(true);
  const [showEtasHighlights, setShowEtasHighlights] = useState<boolean>(true);

  // Catalog table filters & sort
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [catalogDays, setCatalogDays] = useState<number>(7);
  const [sortKey, setSortKey] = useState<CatalogSortKey>('time_ms');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [hoveredCalBin, setHoveredCalBin] = useState<{
    bucket: string;
    predicted_pct: number;
    observed_pct: number;
    count: number;
  } | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const gridLayerRef = useRef<L.LayerGroup | null>(null);
  const eventLayerRef = useRef<L.LayerGroup | null>(null);

  const loadAllQuakeCast = async (forceRefresh = false, magOverride = minMag, modelOverride = selectedModel) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [gridRes, evRes, verifRes] = await Promise.all([
        fetchEarthquakeForecastGrid(magOverride, modelOverride, forceRefresh),
        fetchRecentEarthquakes(catalogDays, magOverride, forceRefresh),
        fetchEarthquakeVerification(magOverride, forceRefresh)
      ]);
      setGridPayload(gridRes);
      setRecentEvents(evRes.events);
      setVerification(verifRes);
      onElevatedCountChange?.(gridRes.summary.elevated_cells_count);
      setSelectedCell((prev) => {
        if (prev) {
          const updated = gridRes.cells.find((c) => c.cell_id === prev.cell_id);
          if (updated) return updated;
        }
        return gridRes.cells[0] || null;
      });
      markSynced(gridRes.issued_at_utc);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach QUAKECAST-24 FastAPI service');
    } finally {
      setIsLoading(false);
    }
  };

  const { markSynced, getSyncLabel } = useLiveHazardPolling({
    onPoll: () => loadAllQuakeCast(false),
    deps: [minMag, selectedModel, catalogDays]
  });

  // Initialize Leaflet map with Canvas renderer when live tab is active
  useEffect(() => {
    if (activeSection !== 'earthquake-live') {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        canvasRendererRef.current = null;
        gridLayerRef.current = null;
        eventLayerRef.current = null;
      }
      return;
    }

    const container = mapContainerRef.current;
    if (!container) return;

    if (!mapRef.current) {
      const map = L.map(container, {
        center: [18, 25],
        zoom: 2,
        minZoom: 2,
        maxZoom: 10,
        maxBounds: SINGLE_WORLD_BOUNDS,
        maxBoundsViscosity: 1.0,
        worldCopyJump: false,
        preferCanvas: true
      });
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri Light Gray Canvas | QUAKECAST-24 · USGS FDSN',
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS
        }
      ).addTo(map);

      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          opacity: 0.7
        }
      ).addTo(map);

      canvasRendererRef.current = L.canvas({ padding: 0.35 });
      gridLayerRef.current = L.layerGroup().addTo(map);
      eventLayerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 150);
    }
  }, [activeSection]);

  // Render 1 deg x 1 deg cells, ETAS clusters & M4+ epicenters
  useEffect(() => {
    if (activeSection !== 'earthquake-live') return;
    const gridGroup = gridLayerRef.current;
    const eventGroup = eventLayerRef.current;
    const renderer = canvasRendererRef.current || undefined;
    if (!gridGroup || !eventGroup) return;

    gridGroup.clearLayers();
    eventGroup.clearLayers();

    const cells = gridPayload?.cells ?? [];
    if (showGridLayer) {
      cells.forEach((cell) => {
        const isSelected = selectedCell?.cell_id === cell.cell_id;
        const style = getCellColor(cell.probability_any_event);
        const rect = L.rectangle(
          [
            [cell.lat_min, cell.lon_min],
            [cell.lat_max, cell.lon_max]
          ],
          {
            renderer,
            color: isSelected ? '#0f172a' : cell.etas_cluster_active && showEtasHighlights ? '#9333ea' : style.stroke,
            weight: isSelected ? 2.2 : cell.etas_cluster_active && showEtasHighlights ? 1.5 : 0.8,
            fillColor: style.fill,
            fillOpacity: isSelected ? Math.min(0.68, style.fillOpacity + 0.18) : style.fillOpacity
          }
        );

        rect.bindTooltip(
          `<div class="font-mono text-[11px] leading-snug">
            <strong>${cell.cell_id}</strong> · ${cell.region_label}<br/>
            P(M≥${minMag.toFixed(1)}, 24h): <strong>${formatPct(cell.probability_any_event)}</strong> ± ${(cell.uncertainty * 100).toFixed(1)}%<br/>
            Expected Count: ${cell.expected_count.toFixed(3)} · 30d Events: ${cell.counts.c30d}
            ${cell.etas_cluster_active ? '<br/><span style="color:#9333ea;font-weight:700;">Active ETAS Cluster</span>' : ''}
          </div>`,
          { sticky: true }
        );

        rect.on('click', () => setSelectedCell(cell));
        gridGroup.addLayer(rect);

        if (showEtasHighlights && cell.etas_cluster_active) {
          const halo = L.circleMarker([cell.center_lat, cell.center_lon], {
            renderer,
            radius: 7,
            color: '#9333ea',
            weight: 1.5,
            fillColor: '#c084fc',
            fillOpacity: 0.25,
            interactive: false
          });
          gridGroup.addLayer(halo);
        }
      });
    }

    if (showEpicenters) {
      recentEvents.slice(0, 220).forEach((ev) => {
        const radius = Math.max(3, Math.min(11, (ev.mag - 3.2) * 2.3));
        const marker = L.circleMarker([ev.lat, ev.lon], {
          renderer,
          radius,
          color: ev.mag >= 6.0 ? '#881337' : ev.mag >= 5.0 ? '#c2410c' : '#0f172a',
          weight: 1,
          fillColor: ev.mag >= 6.0 ? '#e11d48' : ev.mag >= 5.0 ? '#f97316' : '#facc15',
          fillOpacity: 0.85
        });
        marker.bindTooltip(
          `<div class="font-mono text-[11px] leading-snug">
            <strong>M ${ev.mag.toFixed(1)} (${ev.mag_type})</strong> · ${ev.place}<br/>
            UTC: ${formatUtcShort(ev.time_utc)} · Depth: ${ev.depth_km.toFixed(1)} km<br/>
            ID: ${ev.event_id} · Status: ${ev.status}
          </div>`,
          { direction: 'top' }
        );
        eventGroup.addLayer(marker);
      });
    }
  }, [
    activeSection,
    gridPayload,
    recentEvents,
    selectedCell,
    showGridLayer,
    showEpicenters,
    showEtasHighlights,
    minMag
  ]);

  const handleSelectRegionPreset = async (preset: QuakeRegionPreset) => {
    setActivePresetId(preset.id);
    if (mapRef.current) {
      mapRef.current.flyTo([preset.lat, preset.lon], preset.zoom, { duration: 0.7 });
    }
    if (preset.id !== 'global') {
      try {
        const res = await fetchEarthquakeRegionCell(preset.lat, preset.lon, minMag);
        setSelectedCell(res.cell);
      } catch {
        // Ignore if cell query fails
      }
    }
  };

  const filteredSortedEvents = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const filtered = recentEvents.filter((ev) => {
      if (!q) return true;
      return (
        ev.place.toLowerCase().includes(q) ||
        ev.event_id.toLowerCase().includes(q) ||
        ev.mag_type.toLowerCase().includes(q) ||
        ev.net.toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      const av = a[sortKey] ?? -1;
      const bv = b[sortKey] ?? -1;
      return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
  }, [recentEvents, catalogSearch, sortKey, sortAsc]);

  const toggleSort = (key: CatalogSortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const renderScientificGuardrailHeader = () => (
    <div className="space-y-4">
      {/* Main Module Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
              <Activity className="w-3.5 h-3.5" />
              <span>QUAKECAST-24 · 1° × 1° Probabilistic Seismic Engine</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>
                USGS FDSN {gridPayload?.usgs_status.online ? 'Online' : 'Standby'} ·{' '}
                <span className="font-mono tabular-nums">{gridPayload?.usgs_status.dedup_count ?? 0}</span> events
              </span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-slate-50 text-slate-600 border border-slate-200">
              <Clock className="w-3 h-3 text-[#0284C7]" />
              <span>{getSyncLabel(gridPayload?.issued_at_utc)}</span>
            </span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Earthquake Risk Intelligence (QUAKECAST-24)
          </h1>

          <p className="text-xs text-slate-500 max-w-3xl">
            24-hour probabilistic seismic risk monitoring over live USGS global catalogs.
          </p>

          {/* Mandatory Forecast Window & Cutoff Audit Strip */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono tabular-nums text-slate-600">
            <span className="px-2 py-0.5 rounded-lg bg-slate-50 border border-slate-200">
              issued_at_utc: <strong className="text-slate-900">{gridPayload?.issued_at_utc || '—'}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-slate-50 border border-slate-200">
              data_cutoff_utc: <strong className="text-slate-900">{gridPayload?.data_cutoff_utc || '—'}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] text-[#0284C7]">
              valid: <strong>{gridPayload?.valid_from_utc || '—'}</strong> →{' '}
              <strong>{gridPayload?.valid_to_utc || '—'}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {MAG_OPTIONS.map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setMinMag(opt.val)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer ${
                  minMag === opt.val
                    ? 'bg-white text-[#0284C7] shadow-2xs border border-[#BAE6FD]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadAllQuakeCast(true)}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Computing...' : 'Refresh Forecast'}</span>
          </button>
        </div>
      </div>

      {/* Scientific & Safety Guardrail Notice */}
      <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-5 py-3 flex items-start gap-3 text-xs text-amber-950">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold">
            Scientific &amp; Operational Guardrail — Probabilistic Forecast Only (Not an Earthquake Prediction)
          </p>
          <p className="text-amber-900/90 leading-relaxed">
            QUAKECAST-24 outputs statistically calibrated <strong>24-hour exceedance probabilities (M ≥ {minMag.toFixed(1)})</strong> across 1° × 1° cells. Individual earthquakes cannot be deterministically predicted; these rates are NOT official public safety warnings and must be interpreted alongside regional seismic networks (NCS / IMD / USGS).
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-xs font-medium">
          Backend notice: {errorMsg}
        </div>
      )}
    </div>
  );

  // =========================================================================
  // TAB 1: LIVE 24H FORECAST
  // =========================================================================
  const renderLiveForecastTab = () => {
    const summary = gridPayload?.summary;
    return (
      <div className="space-y-6">
        {/* Top 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
              Elevated Risk Grid Cells
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-rose-700">
              {(summary?.elevated_cells_count ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              P(M≥{minMag.toFixed(1)}, 24h) ≥ 15% ·{' '}
              <span className="font-mono tabular-nums">{(summary?.moderate_plus_cells_count ?? 0).toLocaleString()}</span> moderate+
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
              Expected Global M{minMag.toFixed(0)}+ Count
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
              {summary ? summary.expected_global_count.toFixed(2) : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Sum of expected 24h arrivals across{' '}
              <span className="font-mono tabular-nums">{(summary?.total_cells ?? 0).toLocaleString()}</span> cells
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
              Active ETAS Clusters
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-purple-700">
              {(summary?.active_etas_clusters ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Omori–Utsu aftershock productivity zones
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
              Forecast Cutoff / Valid Window
            </p>
            <p className="mt-2 text-sm font-extrabold font-mono tabular-nums text-[#0284C7]">
              {formatUtcShort(gridPayload?.data_cutoff_utc)}
            </p>
            <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
              Valid → {formatUtcShort(gridPayload?.valid_to_utc)}
            </p>
          </div>
        </div>

        {/* Map + Cell Inspector Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Map Panel */}
          <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <div className="px-5 py-3.5 border-b border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#0284C7]" />
                  <span className="text-sm font-bold text-slate-900">
                    Global 1° × 1° 24-Hour Exceedance Grid &amp; ETAS Map
                  </span>
                </div>

                {/* Model Layer Dropdown / Pills + Overlay Toggles */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Forecast model selector"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value as QuakeModelId)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white text-slate-700 cursor-pointer"
                  >
                    {MODEL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setShowGridLayer((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                      showGridLayer
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>1° Grid</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEpicenters((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                      showEpicenters
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    <span>M4+ Events</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEtasHighlights((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                      showEtasHighlights
                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <Activity className="w-3 h-3" />
                    <span>ETAS Clusters</span>
                  </button>
                </div>
              </div>

              {/* Quick Region Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {QUAKE_REGION_PRESETS.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectRegionPreset(preset)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full h-[460px] bg-slate-100">
              <div ref={mapContainerRef} className="w-full h-full" />
              {/* Legend Pill */}
              <div className="absolute bottom-3 left-3 z-[400] bg-white/90 backdrop-blur-md border border-slate-200 rounded-xl px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-sans font-medium text-slate-700">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                  <span>High (≥35%)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" />
                  <span>Elevated (15–35%)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                  <span>Moderate (5–15%)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" />
                  <span>Background (&lt;5%)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full border-2 border-purple-600 bg-purple-200" />
                  <span>ETAS Cluster</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right Cell Inspector Drawer */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between space-y-4">
            {selectedCell ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400">
                      1° × 1° Forecast Cell Inspector
                    </span>
                    <h3 className="text-lg font-extrabold font-mono text-slate-900 mt-0.5">
                      {selectedCell.cell_id}
                    </h3>
                    <p className="text-xs text-slate-600">{selectedCell.region_label}</p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-bold border shrink-0 ${
                      getCellColor(selectedCell.probability_any_event).badge
                    }`}
                  >
                    {selectedCell.risk_tier}
                  </span>
                </div>

                {/* Probability, Expected Count & Uncertainty */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      24h P(M≥{minMag.toFixed(1)})
                    </p>
                    <p className="mt-1 text-base font-extrabold font-mono tabular-nums text-slate-900">
                      {formatPct(selectedCell.probability_any_event)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Exp. Count
                    </p>
                    <p className="mt-1 text-base font-extrabold font-mono tabular-nums text-[#0284C7]">
                      {selectedCell.expected_count.toFixed(3)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Uncertainty
                    </p>
                    <p className="mt-1 text-base font-extrabold font-mono tabular-nums text-slate-700">
                      ±{(selectedCell.uncertainty * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>

                {/* Model Breakdown */}
                <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2">
                  <p className="text-[10px] font-sans font-bold uppercase tracking-wider text-slate-500">
                    Model Breakdown (24h Exceedance Probability)
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Poisson Base</span>
                      <span className="font-semibold text-slate-800">{formatPct(selectedCell.models.poisson)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Bayesian GP</span>
                      <span className="font-semibold text-slate-800">{formatPct(selectedCell.models.bayesian)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">ETAS Cluster</span>
                      <span className="font-semibold text-purple-700">{formatPct(selectedCell.models.etas)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">XGBoost Hook</span>
                      <span className="font-semibold text-slate-800">{formatPct(selectedCell.models.xgboost)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">ConvLSTM Hook</span>
                      <span className="font-semibold text-slate-800">{formatPct(selectedCell.models.convlstm)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-900 font-sans font-bold">Ensemble</span>
                      <span className="font-bold text-[#0284C7]">{formatPct(selectedCell.models.ensemble)}</span>
                    </div>
                  </div>
                </div>

                {/* 1 / 3 / 7 / 30-day Counts & GR Stats */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: '1d', val: selectedCell.counts.c1d },
                    { label: '3d', val: selectedCell.counts.c3d },
                    { label: '7d', val: selectedCell.counts.c7d },
                    { label: '30d', val: selectedCell.counts.c30d }
                  ].map((b) => (
                    <div key={b.label} className="rounded-xl bg-slate-50 border border-slate-200/80 py-2">
                      <p className="text-[10px] font-semibold uppercase text-slate-400">{b.label} Cnt</p>
                      <p className="text-sm font-extrabold font-mono tabular-nums text-slate-900">{b.val}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-[11px] font-mono tabular-nums text-slate-600 space-y-1">
                  <div className="flex justify-between">
                    <span>Bounds: [{selectedCell.lat_min}°, {selectedCell.lat_max}°] × [{selectedCell.lon_min}°, {selectedCell.lon_max}°]</span>
                    <span>~{selectedCell.area_approx_km2.toLocaleString()} km²</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Mc: {selectedCell.mc} · b-val: {selectedCell.b_value}</span>
                    <span>Neighbors (30d): {selectedCell.counts.neighbor_30d}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Max Mag: {selectedCell.max_mag > 0 ? `M ${selectedCell.max_mag}` : '—'}</span>
                    <span>Mean Depth: {selectedCell.mean_depth_km} km</span>
                  </div>
                </div>

                {/* Agency-Specific Monitoring Note */}
                <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] p-3 text-xs text-slate-700 space-y-1">
                  <p className="text-[11px] font-bold text-[#0284C7] uppercase tracking-wider">
                    {isNdrf ? 'NDRF / SDMA Preparedness Note' : 'IMD – RSMC Seismological Note'}
                  </p>
                  <p className="leading-relaxed">
                    {isNdrf
                      ? selectedCell.etas_cluster_active
                        ? 'Active ETAS aftershock sequence detected. Keep district search & structural assessment teams briefed for felt M≥4.0 aftershocks; do not issue public evacuation warnings solely on probability.'
                        : 'Baseline tectonic monitoring only. Maintain standard hospital, bridge, and lifeline seismic readiness checks for this grid sector.'
                      : `Gutenberg–Richter conditional exceedance P(M≥${minMag.toFixed(1)}|M≥Mc) = ${selectedCell.gr_conditional_exceedance}. Cosine latitude area scale = ${selectedCell.area_scale_cos_lat}; epistemic model spread ±${(selectedCell.uncertainty * 100).toFixed(1)}%.`}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 py-12 text-center">
                Select any 1° × 1° grid cell on the map or choose a region preset to inspect its forecast breakdown.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // TAB 2: VERIFICATION & BACKTEST (SECTION 7)
  // =========================================================================
  const renderVerificationTab = () => {
    const primary = verification?.primary_metrics;
    const baseline = verification?.baseline_metrics;
    const bins = verification?.calibration_bins ?? [];

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Ensemble Brier Score
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0284C7]">
              {primary ? primary.brier_score.toFixed(5) : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Poisson baseline: <span className="font-mono">{baseline ? baseline.brier_score.toFixed(5) : '—'}</span>
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Poisson Count Log-Likelihood
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
              {primary ? primary.poisson_log_likelihood.toFixed(5) : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Higher (less negative) is better</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Binary Log Loss
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
              {primary ? primary.log_loss.toFixed(5) : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Baseline: <span className="font-mono">{baseline ? baseline.log_loss.toFixed(5) : '—'}</span>
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Backtest Sample Coverage
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-emerald-700">
              {(verification?.evaluated_cell_days ?? 0).toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cell-days · <span className="font-mono">{verification?.observed_m4_events_in_backtest ?? 0}</span> observed arrivals
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Reliability Calibration Curve */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0284C7]" />
                <h2 className="text-base font-bold text-slate-900">
                  Reliability Calibration Curve
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">Predicted vs Observed M≥{minMag.toFixed(1)}</span>
            </div>

            <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 min-h-[18px]">
                {hoveredCalBin ? (
                  <span className="text-[#0284C7] font-semibold">
                    Bin {hoveredCalBin.bucket}: Predicted {hoveredCalBin.predicted_pct.toFixed(1)}% · Observed{' '}
                    {hoveredCalBin.observed_pct.toFixed(1)}% ({hoveredCalBin.count.toLocaleString()} cells)
                  </span>
                ) : (
                  <span className="text-slate-500">Hover any point for bin breakdown · dashed = ideal calibration</span>
                )}
              </div>
              <svg viewBox="0 0 320 200" className="w-full h-52">
                {/* Grid lines */}
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = 175 - (pct / 100) * 150;
                  return (
                    <g key={pct}>
                      <line x1="36" y1={y} x2="300" y2={y} stroke="#e2e8f0" strokeWidth="1" />
                      <text x="6" y={y + 3} fontSize="9" fill="#64748b" fontFamily="monospace">
                        {pct}%
                      </text>
                    </g>
                  );
                })}
                {/* Perfect calibration y=x diagonal */}
                <line x1="36" y1="175" x2="300" y2="25" stroke="#94a3b8" strokeDasharray="4 4" strokeWidth="1.5" />

                {/* Calibration points */}
                {(() => {
                  const populated = bins.filter((b) => b.count > 0);
                  if (populated.length === 0) return null;
                  return (
                    <>
                      <polyline
                        fill="none"
                        stroke="#0284C7"
                        strokeWidth="2.5"
                        points={populated
                          .map((b) => {
                            const x = 36 + (Math.min(100, b.predicted_pct) / 100) * 264;
                            const y = 175 - (Math.min(100, b.observed_pct) / 100) * 150;
                            return `${x},${y}`;
                          })
                          .join(' ')}
                      />
                      {populated.map((b) => {
                        const x = 36 + (Math.min(100, b.predicted_pct) / 100) * 264;
                        const y = 175 - (Math.min(100, b.observed_pct) / 100) * 150;
                        const showInlineEndpoint = b.bucket === '50–100%';
                        const anchorEnd = x > 240;
                        const labelX = anchorEnd ? x - 6 : x + 6;
                        const labelY = Math.max(18, y - 8);
                        return (
                          <g
                            key={b.bucket}
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredCalBin(b)}
                            onMouseLeave={() => setHoveredCalBin(null)}
                          >
                            <title>
                              {`${b.bucket}: Predicted ${b.predicted_pct.toFixed(1)}%, Observed ${b.observed_pct.toFixed(1)}% (${b.count} cells)`}
                            </title>
                            <circle
                              cx={x}
                              cy={y}
                              r={hoveredCalBin?.bucket === b.bucket ? 6 : 4.5}
                              fill="#0284C7"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                            {showInlineEndpoint && (
                              <text
                                x={labelX}
                                y={labelY}
                                textAnchor={anchorEnd ? 'end' : 'start'}
                                fontSize="9"
                                fill="#0f172a"
                                fontFamily="monospace"
                              >
                                {b.bucket}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2 font-semibold">Prob Bin</th>
                    <th className="py-2 font-semibold text-right">Cells</th>
                    <th className="py-2 font-semibold text-right">Predicted</th>
                    <th className="py-2 font-semibold text-right">Observed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {bins.map((b) => (
                    <tr key={b.bucket}>
                      <td className="py-2 text-slate-700 font-sans font-medium">{b.bucket}</td>
                      <td className="py-2 text-right text-slate-600">{b.count.toLocaleString()}</td>
                      <td className="py-2 text-right text-[#0284C7]">{b.predicted_pct.toFixed(1)}%</td>
                      <td className="py-2 text-right text-slate-900 font-semibold">{b.observed_pct.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Baseline Comparison Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0284C7]" />
                <h2 className="text-base font-bold text-slate-900">
                  Chronological Model Comparison Table
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">5-Fold Rolling Origin</span>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              {verification?.evaluation_protocol}
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2.5 font-semibold">Model</th>
                    <th className="py-2.5 font-semibold text-right">Brier Score</th>
                    <th className="py-2.5 font-semibold text-right">Poisson LL</th>
                    <th className="py-2.5 font-semibold text-right">Log Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(verification?.comparison_table ?? []).map((row) => {
                    const isEns = row.model_id === 'ensemble';
                    return (
                      <tr key={row.model_id} className={isEns ? 'bg-[#F0F9FF]/70 font-semibold' : ''}>
                        <td className="py-2.5 text-slate-900">{row.model_name}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-800">
                          {row.brier_score.toFixed(5)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-800">
                          {row.poisson_log_likelihood.toFixed(5)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-800">
                          {row.log_loss.toFixed(5)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 space-y-1">
              <p className="font-bold text-slate-800">Matured Immutable Archive Scoring (Live SQLite)</p>
              {verification?.matured_archive_score ? (
                <p className="font-mono tabular-nums">
                  {verification.matured_archive_score.matured_cell_windows} matured 24h cell windows · Brier:{' '}
                  {verification.matured_archive_score.brier_score} · Log Loss:{' '}
                  {verification.matured_archive_score.log_loss}
                </p>
              ) : (
                <p>
                  <span className="font-mono font-semibold text-slate-800">
                    {verification?.archive_stats.forecast_runs ?? 0}
                  </span>{' '}
                  immutable forecast cycle(s) archived in SQLite; awaiting completion of their first 24-hour validation window (`valid_to_utc ≤ now`) while rolling-origin USGS backtest scores active baselines above.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // TAB 4: RECENT M4+ CATALOG
  // =========================================================================
  const renderCatalogTab = () => (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Recent USGS M{minMag.toFixed(1)}+ Seismic Catalog
          </h2>
          <p className="text-xs text-slate-500">
            Deduplicated USGS FDSN records preserving original magnitude type, uncertainty metadata, and update timestamps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search region, ID, magType..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <select
            aria-label="Catalog day window"
            value={catalogDays}
            onChange={(e) => setCatalogDays(Number(e.target.value))}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
          >
            <option value={1}>Last 24h</option>
            <option value={3}>Last 3 Days</option>
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200">
              <th className="py-2.5 pr-3 font-semibold">Event ID</th>
              <th className="py-2.5 pr-3 font-semibold">
                <button type="button" onClick={() => toggleSort('time_ms')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                  <span>UTC Time</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 pr-3 font-semibold">Region</th>
              <th className="py-2.5 pr-3 font-semibold text-right">Lat / Lon</th>
              <th className="py-2.5 pr-3 font-semibold text-right">
                <button type="button" onClick={() => toggleSort('mag')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                  <span>Mag</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 pr-3 font-semibold">Mag Type</th>
              <th className="py-2.5 pr-3 font-semibold text-right">
                <button type="button" onClick={() => toggleSort('depth_km')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                  <span>Depth</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 pr-3 font-semibold text-right">
                <button type="button" onClick={() => toggleSort('horizontal_error_km')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                  <span>Loc Unc.</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 pr-3 font-semibold">Source</th>
              <th className="py-2.5 font-semibold">Updated UTC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredSortedEvents.slice(0, 120).map((ev) => (
              <tr key={ev.event_id} className="hover:bg-slate-50/70">
                <td className="py-2.5 pr-3 font-mono text-[11px]">
                  <a
                    href={ev.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#0284C7] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{ev.event_id}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </td>
                <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                  {formatUtcShort(ev.time_utc)}
                </td>
                <td className="py-2.5 pr-3 text-slate-900 font-medium max-w-[240px] truncate" title={ev.place}>
                  {ev.place}
                </td>
                <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                  {ev.lat.toFixed(2)}°, {ev.lon.toFixed(2)}°
                </td>
                <td className="py-2.5 pr-3 font-mono tabular-nums text-right font-bold">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] ${
                      ev.mag >= 6.0
                        ? 'bg-rose-50 text-rose-700'
                        : ev.mag >= 5.0
                        ? 'bg-orange-50 text-orange-800'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {ev.mag.toFixed(1)}
                  </span>
                </td>
                <td className="py-2.5 pr-3 font-mono text-slate-600">{ev.mag_type}</td>
                <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                  {ev.depth_km.toFixed(1)} km
                </td>
                <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                  {ev.horizontal_error_km != null ? `±${ev.horizontal_error_km.toFixed(1)} km` : '—'}
                </td>
                <td className="py-2.5 pr-3 font-mono text-slate-600 uppercase">
                  USGS ({ev.location_source})
                </td>
                <td className="py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {formatUtcShort(ev.updated_utc)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filteredSortedEvents.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-8">
            No matching M{minMag.toFixed(1)}+ earthquakes in the selected window.
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {renderScientificGuardrailHeader()}
      {activeSection === 'earthquake-live' && renderLiveForecastTab()}
      {activeSection === 'earthquake-verification' && renderVerificationTab()}
      {activeSection === 'earthquake-catalog' && renderCatalogTab()}
    </div>
  );
};
