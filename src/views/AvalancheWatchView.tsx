import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend
} from 'recharts';
import {
  AlertTriangle,
  Archive,
  ArrowUpDown,
  Clock,
  Compass,
  ExternalLink,
  Globe,
  Layers,
  MapPin,
  Mountain,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Wind
} from 'lucide-react';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { useLiveHazardPolling } from '../hooks/useLiveHazardPolling';
import { SlideOverDrawer } from '../components/SlideOverDrawer';
import { AvalancheSectionTarget } from '../components/Sidebar';
import {
  AVALANCHE_DANGER_META,
  AVALANCHE_REGION_OPTIONS,
  AvalancheDangerLevel,
  AvalancheHistoricalEvent,
  AvalancheHistoryPayload,
  AvalancheRegion,
  AvalancheZone,
  AvalancheZonesPayload,
  fetchAvalancheHistory,
  fetchAvalancheZones,
  getCachedAvalancheZones
} from '../services/avalancheService';

interface AvalancheWatchViewProps {
  activeSection?: AvalancheSectionTarget;
  onElevatedCountChange?: (count: number) => void;
  onHistoryCountChange?: (count: number) => void;
}

const SINGLE_WORLD_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180]
];

const REGION_PRESET_VIEWS: Record<AvalancheRegion, { center: [number, number]; zoom: number }> = {
  Himalayas: { center: [31.5, 79.8], zoom: 5.5 },
  Alps: { center: [46.4, 9.5], zoom: 6.5 },
  'North America': { center: [44.8, -116.8], zoom: 4.3 },
  Japan: { center: [39.7, 139.2], zoom: 5.5 },
  Andes: { center: [-32.8, -70.1], zoom: 6.5 },
  Oceania: { center: [-45.0, 168.8], zoom: 6.5 }
};

type HistorySortKey = 'date' | 'title' | 'region' | 'avalanche_type' | 'estimated_size' | 'danger_level_at_event';

export const AvalancheWatchView: React.FC<AvalancheWatchViewProps> = ({
  activeSection = 'avalanche-live',
  onElevatedCountChange,
  onHistoryCountChange
}) => {
  const { userSession } = useChakraGlobal();
  const userRole = userSession?.role || 'IMD_SCIENTIST';
  const isNdrf = userRole === 'NDRF_COMMANDER';

  const viewMode: 'live' | 'history' = activeSection === 'avalanche-history' ? 'history' : 'live';
  const [payload, setPayload] = useState<AvalancheZonesPayload | null>(() =>
    getCachedAvalancheZones()
  );
  const [allGlobalZones, setAllGlobalZones] = useState<AvalancheZone[]>(
    () => getCachedAvalancheZones()?.zones ?? []
  );
  const [historyPayload, setHistoryPayload] = useState<AvalancheHistoryPayload | null>(null);
  const [allHistoryEvents, setAllHistoryEvents] = useState<AvalancheHistoricalEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string>('gulmarg');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>('');
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [selectedRegion, setSelectedRegion] = useState<'All Regions' | AvalancheRegion>(
    'All Regions'
  );
  const [dangerFilter, setDangerFilter] = useState<'all' | AvalancheDangerLevel>('all');
  const [showRadiusHalos, setShowRadiusHalos] = useState<boolean>(true);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<string>('All');
  const [historySortKey, setHistorySortKey] = useState<HistorySortKey>('date');
  const [historySortAsc, setHistorySortAsc] = useState<boolean>(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedInitialWorldRef = useRef<boolean>(false);

  const focusMapOnRegion = (
    region: 'All Regions' | AvalancheRegion,
    points: Array<{ lat: number; lng: number }>
  ) => {
    const map = mapRef.current;
    if (!map) return;

    if (region === 'All Regions') {
      if (points.length > 1) {
        const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 2.25, animate: false });
      } else {
        map.setView([10, 22], 1.25, { animate: false });
      }
      return;
    }

    if (points.length > 1) {
      const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 6.5, animate: true });
      return;
    }

    if (points.length === 1) {
      map.flyTo([points[0].lat, points[0].lng], 6.5, { duration: 0.7 });
      return;
    }

    const preset = REGION_PRESET_VIEWS[region];
    if (preset) {
      map.flyTo(preset.center, preset.zoom, { duration: 0.7 });
    }
  };

  const loadHistory = async (
    regionArg: 'All Regions' | AvalancheRegion = selectedRegion,
    forceRefresh = false
  ) => {
    setIsHistoryLoading(true);
    try {
      const hData = await fetchAvalancheHistory(
        regionArg === 'All Regions' ? undefined : regionArg,
        undefined,
        forceRefresh
      );
      setHistoryPayload(hData);
      if (regionArg === 'All Regions') {
        setAllHistoryEvents(hData.events);
        onHistoryCountChange?.(hData.total_count ?? hData.events.length);
      }
      return hData;
    } catch {
      return null;
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const loadZones = async (
    forceRefresh = false,
    regionArg: 'All Regions' | AvalancheRegion = selectedRegion
  ) => {
    setIsLoading(true);
    try {
      const [data, hData] = await Promise.all([
        fetchAvalancheZones(
          forceRefresh,
          regionArg === 'All Regions' ? undefined : regionArg
        ),
        fetchAvalancheHistory(regionArg === 'All Regions' ? undefined : regionArg).catch(() => null)
      ]);
      setPayload(data);
      if (regionArg === 'All Regions') {
        setAllGlobalZones(data.zones);
        onElevatedCountChange?.(data.summary?.considerable_plus_count ?? 0);
      }
      if (hData) {
        setHistoryPayload(hData);
        if (regionArg === 'All Regions') {
          setAllHistoryEvents(hData.events);
          onHistoryCountChange?.(hData.total_count ?? hData.events.length);
        }
      }
      setErrorNotice(
        data.source_health?.online
          ? null
          : 'Open-Meteo returned degraded data — showing latest available snowpack estimates.'
      );
      if (data.zones.length > 0) {
        setSelectedZoneId((prev) =>
          prev && data.zones.some((z) => z.id === prev) ? prev : data.zones[0].id
        );
      }
      markSynced(data.checked_at_iso);
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach /api/v1/avalanche/zones';
      setErrorNotice(
        payload
          ? `Live avalanche sync failed (${msg}) — displaying cached global zone telemetry.`
          : `Unable to load avalanche zones (${msg}). Check backend server & VITE_API_BASE_URL.`
      );
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const { markSynced, getSyncLabel } = useLiveHazardPolling({
    onPoll: async () => {
      await loadZones(false, selectedRegion);
    }
  });

  // Ensure initial mount keeps full global summary for sidebar & region pill counts
  useEffect(() => {
    if (allGlobalZones.length === 0 && payload?.zones?.length) {
      setAllGlobalZones(payload.zones);
    }
  }, [payload, allGlobalZones.length]);

  const zones = payload?.zones ?? [];
  const countSourceZones = allGlobalZones.length > 0 ? allGlobalZones : zones;
  const historyEvents = historyPayload?.events ?? allHistoryEvents;
  const countSourceHistory = allHistoryEvents.length > 0 ? allHistoryEvents : historyEvents;

  const regionCounts = useMemo(() => {
    const source = viewMode === 'history' ? countSourceHistory : countSourceZones;
    const map: Record<string, number> = { 'All Regions': source.length };
    AVALANCHE_REGION_OPTIONS.slice(1).forEach((reg) => {
      map[reg] = source.filter((item) => item.region === reg).length;
    });
    return map;
  }, [viewMode, countSourceZones, countSourceHistory]);

  const filteredZones = useMemo(() => {
    const regionScoped =
      selectedRegion === 'All Regions'
        ? zones
        : zones.filter((z) => z.region === selectedRegion);
    if (dangerFilter === 'all') return regionScoped;
    return regionScoped.filter((z) => z.danger_level === dangerFilter);
  }, [zones, selectedRegion, dangerFilter]);

  const filteredHistoryEvents = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = historyEvents.filter((ev) => {
      if (selectedRegion !== 'All Regions' && ev.region !== selectedRegion) return false;
      if (historyTypeFilter !== 'All' && ev.avalanche_type !== historyTypeFilter) return false;
      if (!q) return true;
      return `${ev.title} ${ev.location} ${ev.region} ${ev.avalanche_type} ${ev.trigger} ${ev.summary}`
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      const av = a[historySortKey];
      const bv = b[historySortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return historySortAsc ? av - bv : bv - av;
      }
      return historySortAsc
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [historyEvents, selectedRegion, historyTypeFilter, historySearch, historySortKey, historySortAsc]);

  const selectedZone: AvalancheZone | null = useMemo(() => {
    return (
      filteredZones.find((z) => z.id === selectedZoneId) ||
      zones.find((z) => z.id === selectedZoneId) ||
      filteredZones[0] ||
      zones[0] ||
      null
    );
  }, [filteredZones, zones, selectedZoneId]);

  const selectedHistoryEvent: AvalancheHistoricalEvent | null = useMemo(() => {
    if (!selectedHistoryId) return null;
    return (
      filteredHistoryEvents.find((e) => e.id === selectedHistoryId) ||
      historyEvents.find((e) => e.id === selectedHistoryId) ||
      null
    );
  }, [filteredHistoryEvents, historyEvents, selectedHistoryId]);

  const dangerCounts = useMemo(() => {
    const counts: Record<AvalancheDangerLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    zones.forEach((z) => {
      if (z.danger_level >= 1 && z.danger_level <= 5) {
        counts[z.danger_level] += 1;
      }
    });
    return counts;
  }, [zones]);

  const handleToggleHistorySort = (key: HistorySortKey) => {
    if (historySortKey === key) {
      setHistorySortAsc((prev) => !prev);
    } else {
      setHistorySortKey(key);
      setHistorySortAsc(key !== 'date' && key !== 'estimated_size' && key !== 'danger_level_at_event');
    }
  };

  useEffect(() => {
    setIsDrawerOpen(false);
    if (viewMode === 'history') {
      if (historyEvents.length === 0) {
        loadHistory(selectedRegion).then((h) => {
          if (h?.events?.length) {
            focusMapOnRegion(
              selectedRegion,
              h.events.map((e) => ({ lat: e.lat, lng: e.lon }))
            );
          }
        });
      } else {
        focusMapOnRegion(
          selectedRegion,
          historyEvents.map((e) => ({ lat: e.lat, lng: e.lon }))
        );
      }
    } else if (filteredZones.length > 0) {
      focusMapOnRegion(selectedRegion, filteredZones);
    }
  }, [activeSection]);

  const handleSelectRegion = async (nextRegion: 'All Regions' | AvalancheRegion) => {
    setSelectedRegion(nextRegion);
    setDangerFilter('all');
    if (viewMode === 'history') {
      const localHist =
        nextRegion === 'All Regions'
          ? countSourceHistory
          : countSourceHistory.filter((e) => e.region === nextRegion);
      focusMapOnRegion(
        nextRegion,
        localHist.map((e) => ({ lat: e.lat, lng: e.lon }))
      );
      const fetchedHist = await loadHistory(nextRegion);
      if (fetchedHist?.events?.length) {
        focusMapOnRegion(
          nextRegion,
          fetchedHist.events.map((e) => ({ lat: e.lat, lng: e.lon }))
        );
      }
      return;
    }

    const localSubset =
      nextRegion === 'All Regions'
        ? countSourceZones
        : countSourceZones.filter((z) => z.region === nextRegion);
    focusMapOnRegion(nextRegion, localSubset);
    const fetched = await loadZones(false, nextRegion);
    if (fetched?.zones?.length) {
      focusMapOnRegion(nextRegion, fetched.zones);
    }
  };

  // Initialize Leaflet map in global world view (minZoom 1 + fitBounds prevents clipping Americas/Oceania)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [10, 22],
      zoom: 1.25,
      minZoom: 1,
      maxZoom: 12,
      zoomSnap: 0.25,
      worldCopyJump: false,
      maxBounds: SINGLE_WORLD_BOUNDS,
      maxBoundsViscosity: 1.0,
      zoomControl: true
    });

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '&copy; Esri Light Gray Canvas',
        noWrap: true,
        bounds: SINGLE_WORLD_BOUNDS
      }
    ).addTo(map);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        opacity: 0.72,
        noWrap: true,
        bounds: SINGLE_WORLD_BOUNDS
      }
    ).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const handleResize = () => map.invalidateSize();
    window.addEventListener('resize', handleResize);
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(() => map.invalidateSize());
      resizeObs.observe(container);
    }
    const t = window.setTimeout(() => map.invalidateSize(), 160);

    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', handleResize);
      if (resizeObs) resizeObs.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Auto-fit initial world bounds after Leaflet container size settles
  useEffect(() => {
    if (hasFittedInitialWorldRef.current || selectedRegion !== 'All Regions') return;
    if (zones.length > 1 && mapRef.current) {
      hasFittedInitialWorldRef.current = true;
      const map = mapRef.current;
      const timer = window.setTimeout(() => {
        map.invalidateSize();
        focusMapOnRegion('All Regions', zones);
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [zones, selectedRegion]);

  // Render markers on Leaflet map (Live Danger 1-5 pins OR Archived Amber Diamond pins)
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (viewMode === 'history') {
      filteredHistoryEvents.forEach((ev) => {
        const isSel = selectedHistoryEvent?.id === ev.id;
        const isLive = Boolean(ev.is_live);
        const bgHex = isSel ? (isLive ? '#be123c' : '#b45309') : isLive ? '#ffe4e6' : '#fef3c7';
        const borderHex = isSel ? '#0f172a' : isLive ? '#e11d48' : '#b45309';
        const txtHex = isSel ? '#ffffff' : isLive ? '#be123c' : '#92400e';
        const marker = L.marker([ev.lat, ev.lon], {
          icon: L.divIcon({
            className: 'chakra-avalanche-history-pin',
            html: `<div class="relative flex items-center justify-center w-8 h-8">
              <span style="background:${bgHex};border:${
              isSel ? '2.5px solid #0f172a' : `2px solid ${borderHex}`
            };color:${txtHex};" class="w-5 h-5 rotate-45 rounded-[3px] shadow-sm flex items-center justify-center">
                <span class="-rotate-45 text-[9px] font-mono font-extrabold leading-none">D${ev.estimated_size}</span>
              </span>
            </div>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16]
          })
        });

        const liveBadgeHtml = isLive
          ? `<span style="display:inline-block;padding:1px 5px;border-radius:999px;background:#ffe4e6;color:#be123c;font-weight:800;font-size:9px;margin-right:4px;">LIVE INCIDENT</span>`
          : `<span style="color:#b45309;font-weight:800;">ARCHIVED · </span>`;
        const tooltipHtml = `<div class="font-mono text-[11px] leading-snug max-w-[260px] whitespace-normal">
          ${liveBadgeHtml}<span style="font-weight:700;">${ev.date}</span><br/>
          <strong>${ev.title}</strong><br/>
          ${ev.location} (${ev.region})<br/>
          Type: ${ev.avalanche_type} · Size D${ev.estimated_size} · Danger ${ev.danger_level_at_event}/5
        </div>`;

        marker.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -8] });
        if (isLive && ev.article_url) {
          marker.bindPopup(
            `<div class="font-sans text-xs space-y-1 max-w-[240px]">
              <div style="color:#be123c;font-weight:800;font-size:10px;">LIVE INCIDENT · ${ev.date}</div>
              <div style="font-weight:700;color:#0f172a;">${ev.title}</div>
              <div style="color:#475569;font-size:11px;">${ev.source}</div>
              <a href="${ev.article_url}" target="_blank" rel="noopener noreferrer" style="color:#0284C7;font-weight:600;font-size:11px;text-decoration:underline;">Open News Report ↗</a>
            </div>`
          );
        }
        marker.on('click', () => {
          setSelectedHistoryId(ev.id);
          setIsDrawerOpen(true);
          if (mapRef.current) {
            mapRef.current.flyTo([ev.lat, ev.lon], 7, { duration: 0.65 });
          }
        });

        group.addLayer(marker);
      });
      return;
    }

    filteredZones.forEach((zone) => {
      const meta = AVALANCHE_DANGER_META[zone.danger_level] || AVALANCHE_DANGER_META[1];
      const isSelected = selectedZone?.id === zone.id;
      const shouldPulse = zone.danger_level >= 3;

      if (showRadiusHalos) {
        const halo = L.circle([zone.lat, zone.lng], {
          radius: 95000,
          color: meta.hex,
          weight: isSelected ? 2 : 1.2,
          dashArray: '5 4',
          fillColor: meta.hex,
          fillOpacity: isSelected ? 0.22 : 0.1
        });
        halo.on('click', () => {
          setSelectedZoneId(zone.id);
          setIsDrawerOpen(true);
        });
        group.addLayer(halo);
      }

      const marker = L.marker([zone.lat, zone.lng], {
        icon: L.divIcon({
          className: 'chakra-avalanche-pin',
          html: `<div class="relative flex items-center justify-center w-9 h-9">
            ${
              shouldPulse
                ? `<span class="absolute w-8 h-8 rounded-full ${meta.ringCls} animate-ping"></span>`
                : ''
            }
            <span style="background:${meta.hex};border:${
            isSelected ? '3px solid #0f172a' : '2px solid #ffffff'
          };" class="relative w-6 h-6 rounded-full shadow-md flex items-center justify-center text-[11px] font-mono font-extrabold text-white">
              ${zone.danger_level}
            </span>
          </div>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18]
        })
      });

      const tooltipHtml = `<div class="font-mono text-[11px] leading-snug">
        <strong>${zone.name}</strong> · ${zone.region}<br/>
        ${zone.state_ut}<br/>
        Danger: <span style="color:${meta.hex};font-weight:800;">Level ${zone.danger_level} · ${zone.rating_label.toUpperCase()}</span><br/>
        Snowfall 24h: ${zone.current_metrics.snowfall_24h_cm} cm · Depth: ${zone.current_metrics.snow_depth_m} m<br/>
        Max Wind: ${zone.current_metrics.wind_speed_max_kmh} km/h · Max Temp: ${zone.current_metrics.temp_max_c}°C
      </div>`;

      marker.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -10] });
      marker.on('click', () => {
        setSelectedZoneId(zone.id);
        setIsDrawerOpen(true);
        if (mapRef.current) {
          mapRef.current.flyTo([zone.lat, zone.lng], 6.8, { duration: 0.65 });
        }
      });

      group.addLayer(marker);
    });
  }, [
    viewMode,
    filteredZones,
    filteredHistoryEvents,
    selectedZone?.id,
    selectedHistoryEvent?.id,
    showRadiusHalos
  ]);

  const handleSelectZoneCard = (zone: AvalancheZone, openDrawer = true) => {
    setSelectedZoneId(zone.id);
    if (openDrawer) {
      setIsDrawerOpen(true);
    }
    if (mapRef.current) {
      mapRef.current.flyTo([zone.lat, zone.lng], 6.8, { duration: 0.65 });
    }
  };

  const handleSelectHistoryEvent = (ev: AvalancheHistoricalEvent) => {
    setSelectedHistoryId(ev.id);
    setIsDrawerOpen(true);
    if (mapRef.current) {
      mapRef.current.flyTo([ev.lat, ev.lon], 7, { duration: 0.65 });
    }
  };

  const renderForecastChart = (zone: AvalancheZone, heightPx = 310) => (
    <div style={{ height: `${heightPx}px` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={zone.forecast_6d}
          margin={{ top: 14, right: 20, left: 6, bottom: 18 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="date_label"
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickMargin={8}
            height={30}
          />
          <YAxis
            yAxisId="left"
            width={48}
            tick={{ fontSize: 11, fill: '#0284C7' }}
            label={{
              value: 'Snow (cm)',
              angle: -90,
              position: 'insideLeft',
              style: { fontSize: 11, fill: '#0284C7', textAnchor: 'middle' }
            }}
          />
          <YAxis
            yAxisId="temp"
            orientation="right"
            width={52}
            domain={[
              (dataMin: number) => Math.min(-15, Math.floor(dataMin - 2)),
              (dataMax: number) => Math.max(10, Math.ceil(dataMax + 2))
            ]}
            tick={{ fontSize: 11, fill: '#ea580c' }}
            label={{
              value: 'Temp (°C)',
              angle: 90,
              position: 'insideRight',
              dx: 10,
              style: { fontSize: 10, fill: '#ea580c', textAnchor: 'middle' }
            }}
          />
          <YAxis
            yAxisId="depth"
            orientation="right"
            width={52}
            domain={[
              0,
              (dataMax: number) => Number(Math.max(1.0, dataMax * 1.15).toFixed(1))
            ]}
            tick={{ fontSize: 11, fill: '#0f766e' }}
            label={{
              value: 'Depth (m)',
              angle: 90,
              position: 'insideRight',
              dx: 10,
              style: { fontSize: 10, fill: '#0f766e', textAnchor: 'middle' }
            }}
          />
          <Tooltip
            formatter={(value: any, name: string) => {
              if (name === 'Snow Depth (m)') return [`${Number(value).toFixed(2)} m`, name];
              if (name === '24h Snowfall (cm)') return [`${Number(value).toFixed(1)} cm`, name];
              if (name === 'Max Temp (°C)') return [`${Number(value).toFixed(1)} °C`, name];
              return [value, name];
            }}
          />
          <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
          <Bar
            yAxisId="left"
            dataKey="snowfall_cm"
            name="24h Snowfall (cm)"
            fill="#38bdf8"
            radius={[4, 4, 0, 0]}
          />
          <Line
            yAxisId="depth"
            type="monotone"
            dataKey="snow_depth_m"
            name="Snow Depth (m)"
            stroke="#0f766e"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="temp_max_c"
            name="Max Temp (°C)"
            stroke="#ea580c"
            strokeWidth={2.4}
            dot={{ r: 3.5 }}
          />
          <ReferenceLine
            yAxisId="temp"
            y={2}
            stroke="#e11d48"
            strokeDasharray="5 4"
            label={{
              value: 'Freeze-Thaw (+2°C)',
              fill: '#e11d48',
              fontSize: 10,
              position: 'top'
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );

  const renderForecastTable = (zone: AvalancheZone) => (
    <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-sans font-bold uppercase tracking-wider text-slate-500">
            <th className="px-3.5 py-2.5">Date</th>
            <th className="px-3 py-2.5">Danger Rating</th>
            <th className="px-3 py-2.5 text-right">Snowfall</th>
            <th className="px-3 py-2.5 text-right">Snow Depth</th>
            <th className="px-3 py-2.5 text-right">Max Wind</th>
            <th className="px-3.5 py-2.5 text-right">Max Temp</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {zone.forecast_6d.map((day) => {
            const meta = AVALANCHE_DANGER_META[day.danger_level] || AVALANCHE_DANGER_META[1];
            return (
              <tr key={day.date} className="hover:bg-slate-50/70">
                <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                  {day.date_label}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeCls}`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: meta.hex }}
                    />
                    <span>
                      {day.danger_level} · {day.rating_label}
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                  {day.snowfall_cm.toFixed(1)} cm
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                  {day.snow_depth_m.toFixed(2)} m
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                  {day.wind_speed_max_kmh.toFixed(1)} km/h
                </td>
                <td
                  className={`px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold ${
                    day.freeze_thaw_risk ? 'text-rose-700' : 'text-slate-700'
                  }`}
                >
                  {day.temp_max_c.toFixed(1)}°C
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const showSkeleton = isLoading && !payload;
  const archiveStats = useMemo(() => {
    const total = historyEvents.length;
    const live7d = historyPayload?.live_count_7d ?? historyEvents.filter((e) => e.is_live).length;
    const him2026 = historyEvents.filter(
      (e) => e.region === 'Himalayas' && String(e.date).startsWith('2026-')
    ).length;
    const fatalities = historyEvents.reduce((acc, e) => acc + Number(e.fatalities || 0), 0);
    return { total, live7d, him2026, fatalities };
  }, [historyEvents, historyPayload?.live_count_7d]);

  return (
    <div className="space-y-6">
      {viewMode === 'history' ? (
        <>
          {/* Dedicated Archive Header Card (Separate from Live Danger Watch) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                    <Archive className="w-3.5 h-3.5" />
                    <span>Historical Archive + Live 7d News RSS</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-emerald-50/80 text-emerald-800 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Google News RSS ({archiveStats.live7d} live)</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-slate-50 text-slate-600 border border-slate-200">
                    <Clock className="w-3 h-3 text-[#0284C7]" />
                    <span>
                      Last synced: {historyPayload?.last_synced_utc || payload?.checked_at_utc || '--'}
                    </span>
                  </span>
                </div>

                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  Previous Avalanche Archive &amp; Incident Log
                </h1>
                <p className="text-xs text-slate-500 max-w-3xl">
                  Combines curated global historical records, major 2026 Himalayan incidents, and
                  automatically ingested live 7-day Google News RSS avalanche reports.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => loadHistory(selectedRegion, true)}
                  disabled={isHistoryLoading}
                  className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isHistoryLoading ? 'animate-spin' : ''}`} />
                  <span>{isHistoryLoading ? 'Refreshing...' : 'Refresh Archive'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 4 Archive-Specific KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Total Recorded Events
              </p>
              <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                {archiveStats.total}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {selectedRegion === 'All Regions'
                  ? 'Merged live + historical archive'
                  : `Region filter: ${selectedRegion}`}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Live Incidents (Last 7d)
              </p>
              <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-rose-700">
                {archiveStats.live7d}
              </p>
              <p className="mt-1 text-xs text-slate-500">Google News RSS 7-day ingestion</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                2026 Himalayan Incidents
              </p>
              <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0284C7]">
                {archiveStats.him2026}
              </p>
              <p className="mt-1 text-xs text-slate-500">J&amp;K · Uttarakhand · Nepal · Karakoram</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Total Fatalities Reported
              </p>
              <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-amber-700">
                {archiveStats.fatalities.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-slate-500">Cumulative reported in archive view</p>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Live Danger Watch Header Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                    <Snowflake className="w-3.5 h-3.5" />
                    <span>Global 1–5 Alpine Snowpack Danger Engine</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium border ${
                      payload?.source_health?.online !== false
                        ? 'bg-emerald-50/80 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        payload?.source_health?.online !== false ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    <span>Open-Meteo NWP Snowpack</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-slate-50 text-slate-600 border border-slate-200">
                    <Clock className="w-3 h-3 text-[#0284C7]" />
                    <span>{getSyncLabel(payload?.checked_at_iso)}</span>
                  </span>
                </div>

                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  Global Avalanche Watch &amp; Early Warning
                </h1>
                <p className="text-xs text-slate-500 max-w-3xl">
                  {isNdrf
                    ? 'Alpine corridor highway clearance, mountain pass stability, and 6-day snowpack trigger monitoring across the Himalayas, European Alps, North America, Japan, Andes, and Oceania.'
                    : 'Real-time 6-day global alpine assessment combining 24h snowfall loading, hourly snow depth, wind-slab drift, and >2°C freeze-thaw destabilization across 18 mountain corridors.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => loadZones(true, selectedRegion)}
                  disabled={isLoading}
                  className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>{isLoading ? 'Syncing...' : 'Refresh Feed'}</span>
                </button>
              </div>
            </div>
          </div>

          {errorNotice && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{errorNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => loadZones(true, selectedRegion)}
                className="px-3 py-1 rounded-lg bg-white border border-amber-300 font-semibold text-amber-900 hover:bg-amber-100/60 cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* 4 Live Watch KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Global Zones Monitored
              </p>
              {showSkeleton ? (
                <div className="mt-2.5 h-8 w-20 rounded-lg bg-slate-200/80 animate-pulse" />
              ) : (
                <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                  {payload?.summary?.total_zones ?? filteredZones.length}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">
                {selectedRegion === 'All Regions'
                  ? 'Himalayas · Alps · N. America · Japan · Andes · Oceania'
                  : `Filtered region: ${selectedRegion}`}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Considerable+ Watch (Lvl 3–5)
              </p>
              {showSkeleton ? (
                <div className="mt-2.5 h-8 w-20 rounded-lg bg-slate-200/80 animate-pulse" />
              ) : (
                <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-orange-600">
                  {payload?.summary?.considerable_plus_count ?? 0}
                  <span className="text-xs font-semibold text-rose-700 ml-2">
                    ({payload?.summary?.high_or_extreme_count ?? 0} High+)
                  </span>
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">Corridors above Level 2 Moderate</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Peak 24h Snowfall
              </p>
              {showSkeleton ? (
                <div className="mt-2.5 h-8 w-24 rounded-lg bg-slate-200/80 animate-pulse" />
              ) : (
                <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0284C7]">
                  {(payload?.summary?.peak_snowfall_24h_cm ?? 0).toFixed(1)}{' '}
                  <span className="text-base font-semibold text-slate-500">cm</span>
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">Open-Meteo daily fresh storm snow</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
              <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                Peak Snowpack Depth
              </p>
              {showSkeleton ? (
                <div className="mt-2.5 h-8 w-24 rounded-lg bg-slate-200/80 animate-pulse" />
              ) : (
                <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                  {(payload?.summary?.peak_snow_depth_m ?? 0).toFixed(2)}{' '}
                  <span className="text-base font-semibold text-slate-500">m</span>
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">Hourly base snow depth peak</p>
            </div>
          </div>
        </>
      )}

      {/* Map + Zone Cards Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#0284C7]" />
                <span className="text-sm font-bold text-slate-900">
                  {viewMode === 'history'
                    ? 'Previous / Historical Avalanche Archive Map'
                    : 'Global Avalanche Danger Map (1–5 Scale)'}
                </span>
              </div>
              {viewMode === 'live' ? (
                <button
                  type="button"
                  onClick={() => setShowRadiusHalos((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                    showRadiusHalos
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Corridor Halos</span>
                </button>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  Archived Incident Dataset · Historical Mode
                </span>
              )}
            </div>

            {/* Region Filter Pills (Auto-zoom/pan map on click) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                <Globe className="w-3 h-3 text-[#0284C7]" />
                <span>Region:</span>
              </span>
              {AVALANCHE_REGION_OPTIONS.map((reg) => {
                const isSel = selectedRegion === reg;
                return (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => handleSelectRegion(reg)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      isSel
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{reg}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums leading-none ${
                        isSel ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {regionCounts[reg] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 1-5 Danger Filter Pills (Live Mode) or Type Filter Pills (History Mode) */}
            {viewMode === 'live' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDangerFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    dangerFilter === 'all'
                      ? 'bg-slate-100 text-slate-800 border-slate-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>All Danger Levels</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-slate-100 text-slate-700 leading-none">
                    {zones.length}
                  </span>
                </button>

                {([1, 2, 3, 4, 5] as AvalancheDangerLevel[]).map((lvl) => {
                  const meta = AVALANCHE_DANGER_META[lvl];
                  const isActive = dangerFilter === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDangerFilter(lvl)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        isActive
                          ? meta.badgeCls
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span>
                        {lvl} · {meta.label}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-slate-100 text-slate-700 leading-none">
                        {dangerCounts[lvl]}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {['All', 'Slab', 'Powder', 'Wet-Snow', 'Ice/Rock-Snow'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setHistoryTypeFilter(t)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      historyTypeFilter === t
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {t === 'All' ? 'All Types' : t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Map container fills full remaining height of card cleanly with zero bottom gap */}
          <div className="relative flex-1 min-h-[480px] w-full bg-slate-100">
            <div ref={mapContainerRef} className="w-full h-full min-h-[480px]" />
            <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-sans font-medium text-slate-700">
              {viewMode === 'live' ? (
                ([1, 2, 3, 4, 5] as AvalancheDangerLevel[]).map((lvl) => (
                  <span key={lvl} className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: AVALANCHE_DANGER_META[lvl].hex }}
                    />
                    <span>
                      {lvl} {AVALANCHE_DANGER_META[lvl].label}
                    </span>
                  </span>
                ))
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rotate-45 bg-rose-100 border-2 border-rose-600 inline-block" />
                    <span>Live Incident (7d News RSS)</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rotate-45 bg-amber-100 border-2 border-amber-700 inline-block" />
                    <span>Archived Incident (D1–D5)</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Zone / History Selector List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between space-y-4">
          <div className="space-y-3 flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <h2 className="text-sm font-bold text-slate-900">
                {viewMode === 'history' ? 'Previous Avalanche Events' : 'Global Avalanche Corridors'}
              </h2>
              <span className="text-[11px] font-mono text-slate-400">
                {viewMode === 'history' ? filteredHistoryEvents.length : filteredZones.length} shown · Click to inspect
              </span>
            </div>

            <div className="space-y-2.5 overflow-y-auto max-h-[540px] pr-1">
              {viewMode === 'live'
                ? filteredZones.map((zone) => {
                    const meta = AVALANCHE_DANGER_META[zone.danger_level] || AVALANCHE_DANGER_META[1];
                    const isSel = selectedZone?.id === zone.id;
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => handleSelectZoneCard(zone, true)}
                        className={`w-full text-left rounded-xl p-3.5 border transition-all cursor-pointer space-y-2 ${
                          isSel
                            ? 'bg-[#F0F9FF]/70 border-[#BAE6FD] shadow-2xs'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              {zone.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {zone.region} · {zone.state_ut} · {zone.elevation_m.toLocaleString()} m
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border shrink-0 ${meta.badgeCls}`}
                          >
                            Lvl {zone.danger_level} · {zone.rating_label}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums text-slate-600">
                          <span className="bg-slate-50 rounded px-2 py-1 border border-slate-100">
                            Snow {zone.current_metrics.snowfall_24h_cm} cm
                          </span>
                          <span className="bg-slate-50 rounded px-2 py-1 border border-slate-100">
                            Depth {zone.current_metrics.snow_depth_m} m
                          </span>
                          <span className="bg-slate-50 rounded px-2 py-1 border border-slate-100">
                            Wind {zone.current_metrics.wind_speed_max_kmh} km/h
                          </span>
                          <span className="bg-slate-50 rounded px-2 py-1 border border-slate-100">
                            Temp {zone.current_metrics.temp_max_c}°C
                          </span>
                        </div>
                      </button>
                    );
                  })
                : filteredHistoryEvents.map((ev) => {
                    const isSel = selectedHistoryEvent?.id === ev.id;
                    const isLive = Boolean(ev.is_live);
                    return (
                      <div
                        key={ev.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectHistoryEvent(ev)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleSelectHistoryEvent(ev);
                        }}
                        className={`w-full text-left rounded-xl p-3.5 border transition-all cursor-pointer space-y-2 ${
                          isSel
                            ? isLive
                              ? 'bg-rose-50/70 border-rose-300 shadow-2xs'
                              : 'bg-amber-50/70 border-amber-300 shadow-2xs'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                              {isLive && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                  LIVE INCIDENT
                                </span>
                              )}
                              <span className="text-[10px] font-mono text-slate-400">{ev.date}</span>
                            </div>
                            {isLive && ev.article_url ? (
                              <a
                                href={ev.article_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-xs font-extrabold text-[#0284C7] hover:underline inline-flex items-center gap-1"
                              >
                                <span className="line-clamp-2">{ev.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <p className="text-xs font-extrabold text-slate-900 truncate">
                                {ev.title}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {ev.region} · {ev.location}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border bg-amber-50 text-amber-800 border-amber-200 shrink-0">
                            Size D{ev.estimated_size}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-600">
                          <span className="bg-slate-50 rounded px-2 py-0.5 border border-slate-100">
                            {ev.avalanche_type}
                          </span>
                          <span className="bg-slate-50 rounded px-2 py-0.5 border border-slate-100">
                            Danger {ev.danger_level_at_event}/5
                          </span>
                          <span className="bg-slate-50 rounded px-2 py-0.5 border border-slate-100">
                            Fatalities: {ev.fatalities}
                          </span>
                        </div>
                      </div>
                    );
                  })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-start gap-1.5 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0284C7] shrink-0 mt-0.5" />
            <span>
              Advisory screening only; consult regional avalanche centers (DGRE/BRO, EAWS,
              Avalanche.org, Avalanche Canada, JMA, and local alpine bulletins) before transit.
            </span>
          </div>
        </div>
      </div>

      {/* Inline 6-Day Forecast Overview (Live Mode) OR Searchable/Sortable Previous Avalanche Archive Table (History Mode) */}
      {viewMode === 'live' && selectedZone ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                6-Day Snowfall, Snow Depth &amp; Freeze-Thaw Forecast — {selectedZone.name} (
                {selectedZone.region})
              </h2>
              <p className="text-xs text-slate-500">
                {selectedZone.highway_corridor} · Elevation{' '}
                {selectedZone.elevation_m.toLocaleString()} m · Aspect {selectedZone.aspect} (
                {selectedZone.slope_deg}° slope)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] text-xs font-semibold cursor-pointer"
            >
              Open Full Zone Drawer →
            </button>
          </div>
          {renderForecastChart(selectedZone, 310)}
        </div>
      ) : viewMode === 'history' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Previous Avalanche Archive ({filteredHistoryEvents.length} Recorded Events)
              </h2>
              <p className="text-xs text-slate-500">
                Curated historical alpine incidents across global mountain ranges · Click any row
                to zoom map and inspect forensic report
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search title, location, or trigger..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0284C7]"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-sans font-bold uppercase tracking-wider text-slate-500">
                  {(
                    [
                      { key: 'date', label: 'Date' },
                      { key: 'title', label: 'Corridor / Event' },
                      { key: 'region', label: 'Region' },
                      { key: 'avalanche_type', label: 'Type' },
                      { key: 'estimated_size', label: 'Size' },
                      { key: 'danger_level_at_event', label: 'Danger' }
                    ] as const
                  ).map((col) => (
                    <th key={col.key} className="px-3.5 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleHistorySort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer uppercase font-bold"
                      >
                        <span>{col.label}</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </button>
                    </th>
                  ))}
                  <th className="px-3.5 py-3">Trigger &amp; Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistoryEvents.map((ev) => {
                  const dangerMeta =
                    AVALANCHE_DANGER_META[ev.danger_level_at_event] || AVALANCHE_DANGER_META[3];
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => handleSelectHistoryEvent(ev)}
                      className="hover:bg-amber-50/50 transition-colors cursor-pointer"
                    >
                      <td className="px-3.5 py-3 font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                        {ev.date}
                      </td>
                      <td className="px-3.5 py-3 min-w-[220px]">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          {ev.is_live && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              LIVE INCIDENT
                            </span>
                          )}
                        </div>
                        {ev.is_live && ev.article_url ? (
                          <a
                            href={ev.article_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="font-bold text-[#0284C7] hover:underline inline-flex items-center gap-1"
                          >
                            <span>{ev.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <p className="font-bold text-slate-900">{ev.title}</p>
                        )}
                        <p className="text-[11px] text-slate-500">{ev.location}</p>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {ev.region}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap font-medium text-slate-700">
                        {ev.avalanche_type}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap font-mono font-bold text-amber-800">
                        D{ev.estimated_size} / 5
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${dangerMeta.badgeCls}`}
                        >
                          Lvl {ev.danger_level_at_event} · {dangerMeta.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 max-w-md">
                        <p className="text-[11px] font-semibold text-slate-800">{ev.trigger}</p>
                        <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                          {ev.summary}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Slide-Over Detail Drawer (Live Zone Telemetry OR Archived Historical Incident Report) */}
      {viewMode === 'history' && selectedHistoryEvent ? (
        <SlideOverDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          title={selectedHistoryEvent.title}
          subtitle={`${selectedHistoryEvent.region} · ${selectedHistoryEvent.location}`}
          badge={
            selectedHistoryEvent.is_live
              ? `LIVE INCIDENT · ${selectedHistoryEvent.date}`
              : `Archived · ${selectedHistoryEvent.date}`
          }
          widthClass="max-w-2xl"
        >
          {(() => {
            const ev = selectedHistoryEvent;
            const dMeta =
              AVALANCHE_DANGER_META[ev.danger_level_at_event] || AVALANCHE_DANGER_META[3];
            return (
              <div className="space-y-5">
                <div className="bg-white rounded-2xl border border-amber-200 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {ev.is_live ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <span>LIVE INCIDENT (7d RSS) · Size D{ev.estimated_size}/5</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archived Historical Incident · Size D{ev.estimated_size}/5</span>
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border ${dMeta.badgeCls}`}
                    >
                      Danger Level {ev.danger_level_at_event}/5 ({dMeta.label})
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-1 font-mono tabular-nums">
                    <MapPin className="w-3.5 h-3.5 text-amber-700" />
                    <span>
                      {Math.abs(ev.lat).toFixed(3)}°{ev.lat >= 0 ? 'N' : 'S'},{' '}
                      {Math.abs(ev.lon).toFixed(3)}°{ev.lon >= 0 ? 'E' : 'W'} · Event Date:{' '}
                      {ev.date}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Avalanche Type
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900">
                      {ev.avalanche_type}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Destructive Size
                    </p>
                    <p className="mt-1 text-sm font-extrabold font-mono text-amber-800">
                      D{ev.estimated_size} / 5
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Danger at Event
                    </p>
                    <p className="mt-1 text-sm font-extrabold font-mono text-slate-900">
                      Level {ev.danger_level_at_event}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Fatalities
                    </p>
                    <p className="mt-1 text-sm font-extrabold font-mono text-rose-700">
                      {ev.fatalities}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Primary Trigger
                    </p>
                    <p className="mt-1 font-semibold text-slate-900">{ev.trigger}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Casualties &amp; Corridor Impact
                    </p>
                    <p className="mt-1 text-slate-700">{ev.casualties_note}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Forensic Summary
                    </p>
                    <p className="mt-1 text-slate-600 leading-relaxed">{ev.summary}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                    <span>{ev.source}</span>
                    {ev.is_live && ev.article_url && (
                      <a
                        href={ev.article_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-sans font-semibold text-[#0284C7] hover:underline"
                      >
                        <span>Open Original News Article</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </SlideOverDrawer>
      ) : selectedZone && viewMode === 'live' ? (
        <SlideOverDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          title={`${selectedZone.name} Avalanche Corridor`}
          subtitle={`${selectedZone.region} · ${selectedZone.state_ut} · ${selectedZone.highway_corridor}`}
          badge={`Danger ${selectedZone.danger_level}/5 · ${selectedZone.rating_label}`}
          widthClass="max-w-2xl"
        >
          {(() => {
            const meta =
              AVALANCHE_DANGER_META[selectedZone.danger_level] || AVALANCHE_DANGER_META[1];
            const cm = selectedZone.current_metrics;
            return (
              <div className="space-y-5">
                {/* Danger Banner + Coordinates */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${meta.badgeCls}`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span>
                        Level {selectedZone.danger_level} — {selectedZone.rating_label} Avalanche
                        Danger
                      </span>
                    </span>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-1">
                      <MapPin className="w-3.5 h-3.5 text-[#0284C7]" />
                      <span className="font-mono tabular-nums">
                        {Math.abs(selectedZone.lat).toFixed(3)}°{selectedZone.lat >= 0 ? 'N' : 'S'},{' '}
                        {Math.abs(selectedZone.lng).toFixed(3)}°{selectedZone.lng >= 0 ? 'E' : 'W'}{' '}
                        · Elev. {selectedZone.elevation_m.toLocaleString()} m ·{' '}
                        {selectedZone.aspect} ({selectedZone.slope_deg}°)
                      </span>
                    </p>
                  </div>
                </div>

                {/* 4 Current Metric Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                      <Snowflake className="w-3 h-3 text-[#0284C7]" />
                      <span>24h Snowfall</span>
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900">
                      {cm.snowfall_24h_cm.toFixed(1)}{' '}
                      <span className="text-xs font-medium">cm</span>
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                      <Mountain className="w-3 h-3 text-teal-600" />
                      <span>Snow Depth</span>
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900">
                      {cm.snow_depth_m.toFixed(2)} <span className="text-xs font-medium">m</span>
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                      <Wind className="w-3 h-3 text-amber-600" />
                      <span>Max Wind</span>
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900">
                      {cm.wind_speed_max_kmh.toFixed(1)}{' '}
                      <span className="text-xs font-medium">km/h</span>
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                      <Thermometer className="w-3 h-3 text-rose-600" />
                      <span>Max Temp</span>
                    </p>
                    <p
                      className={`mt-1 text-lg font-extrabold font-mono tabular-nums ${
                        cm.freeze_thaw_risk ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {cm.temp_max_c.toFixed(1)} <span className="text-xs font-medium">°C</span>
                    </p>
                  </div>
                </div>

                {/* Risk Drivers + Operational Advisory */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Active Snowpack Drivers &amp;{' '}
                    {isNdrf ? 'Alpine Emergency Advisory' : 'Technical Notes'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedZone.drivers.map((drv) => (
                      <span
                        key={drv}
                        className="px-2.5 py-1 rounded-lg bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] text-[11px] font-semibold"
                      >
                        {drv}
                      </span>
                    ))}
                    {cm.wind_slab_risk && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                        Wind-Slab Transport Active
                      </span>
                    )}
                    {cm.freeze_thaw_risk && (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">
                        Freeze-Thaw Wet-Slab Risk (&gt;2°C)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed pt-1">
                    {selectedZone.tactical_note}
                  </p>
                </div>

                {/* 6-Day Forecast Chart */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    6-Day Snowfall, Snow Depth &amp; Temperature Curve
                  </h4>
                  {renderForecastChart(selectedZone, 265)}
                </div>

                {/* 6-Day Forecast Table */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    6-Day Corridor Danger Outlook
                  </h4>
                  {renderForecastTable(selectedZone)}
                </div>
              </div>
            );
          })()}
        </SlideOverDrawer>
      ) : null}
    </div>
  );
};
