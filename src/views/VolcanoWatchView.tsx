import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Activity,
  Archive,
  ArrowLeft,
  Clock,
  Compass,
  ExternalLink,
  Flame,
  Layers,
  MapPin,
  Navigation,
  Plane,
  RefreshCw,
  Search,
  ShieldCheck,
  Wind
} from 'lucide-react';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { useLiveHazardPolling } from '../hooks/useLiveHazardPolling';
import { VolcanoSectionTarget } from '../components/Sidebar';
import { mountGeostationaryCloudOverlay } from '../services/geostationaryClouds';
import {
  ArchivedVolcanoItem,
  CatalogVolcanoItem,
  HISTORICAL_VOLCANO_BENCHMARKS,
  HistoricalVolcanoBenchmark,
  LiveVolcanoItem,
  VolcanicHotspotItem,
  VolcanoAviationCode,
  VolcanoCatalogPayload,
  VolcanoConsensusPayload,
  VolcanoRegion,
  computeDownwindPlumePolygon,
  computeDownwindTip,
  fetchVolcanoArchive,
  fetchVolcanoCatalog,
  fetchVolcanoConsensus,
  getCachedVolcanoCatalogFallback,
  getCachedVolcanoConsensusFallback
} from '../services/volcanoService';

interface VolcanoWatchViewProps {
  activeSection: VolcanoSectionTarget;
  onNavigateSection: (section: VolcanoSectionTarget) => void;
  onVolcanoCountChange?: (count: number) => void;
}

const SINGLE_WORLD_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180]
];

const AVIATION_BADGE_STYLES: Record<VolcanoAviationCode, string> = {
  Red: 'bg-rose-50 text-rose-700 border-rose-200',
  Orange: 'bg-orange-50 text-orange-800 border-orange-200',
  Yellow: 'bg-amber-50 text-amber-800 border-amber-200',
  Green: 'bg-emerald-50 text-emerald-700 border-emerald-200'
};

const AVIATION_HEX: Record<VolcanoAviationCode, string> = {
  Red: '#e11d48',
  Orange: '#f97316',
  Yellow: '#eab308',
  Green: '#10b981'
};

const VOLCANO_REGIONS: ('All' | VolcanoRegion)[] = [
  'All',
  'Indian Ocean & SE Asia',
  'Pacific Ring of Fire',
  'Mediterranean & Europe',
  'Americas',
  'Africa & Atlantic'
];

export const VolcanoWatchView: React.FC<VolcanoWatchViewProps> = ({
  activeSection,
  onNavigateSection,
  onVolcanoCountChange
}) => {
  const { userSession } = useChakraGlobal();
  const userRole = userSession?.role || 'IMD_SCIENTIST';
  const isNdrf = userRole === 'NDRF_COMMANDER';

  const [payload, setPayload] = useState<VolcanoConsensusPayload | null>(() =>
    getCachedVolcanoConsensusFallback()
  );
  const [catalog, setCatalog] = useState<VolcanoCatalogPayload | null>(() =>
    getCachedVolcanoCatalogFallback()
  );
  const [catalogRetryNotice, setCatalogRetryNotice] = useState<string | null>(null);
  const [archivedExtra, setArchivedExtra] = useState<ArchivedVolcanoItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedVolcanoId, setSelectedVolcanoId] = useState<string>('');
  const [selectedHotspotId, setSelectedHotspotId] = useState<string>('');
  const [mapStatusFilter, setMapStatusFilter] = useState<'all' | 'ACTIVE' | 'UNREST' | 'NON_ACTIVE'>('all');
  const [showHotspots, setShowHotspots] = useState<boolean>(true);
  const [showAshPlumes, setShowAshPlumes] = useState<boolean>(true);
  const [showCloudOverlay, setShowCloudOverlay] = useState<boolean>(false);
  const [previewBenchmarksOnMap, setPreviewBenchmarksOnMap] = useState<boolean>(false);

  // Archive filters & detail selection
  const [archiveSearch, setArchiveSearch] = useState<string>('');
  const [archiveRegion, setArchiveRegion] = useState<'All' | VolcanoRegion>('All');
  const [archiveVeiMin, setArchiveVeiMin] = useState<number>(0);
  const [archiveSourceFilter, setArchiveSourceFilter] = useState<'all' | 'benchmarks' | 'eonet'>('all');
  const [selectedBenchmark, setSelectedBenchmark] = useState<HistoricalVolcanoBenchmark | null>(null);

  // Matrix filters & NDRF operational dispatches
  const [matrixSearch, setMatrixSearch] = useState<string>('');
  const [matrixCodeFilter, setMatrixCodeFilter] = useState<'All' | VolcanoAviationCode>('All');
  const [includeReferenceCorridors, setIncludeReferenceCorridors] = useState<boolean>(true);
  const [dispatchedIds, setDispatchedIds] = useState<Record<string, boolean>>({});

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const dormantLayerRef = useRef<L.LayerGroup | null>(null);
  const plumeLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const cloudLayerRef = useRef<L.TileLayer | null>(null);

  const loadVolcanoFeed = async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const [consensus, archRes, catRes] = await Promise.all([
        fetchVolcanoConsensus(forceRefresh),
        fetchVolcanoArchive(),
        fetchVolcanoCatalog(forceRefresh)
      ]);
      setPayload(consensus);
      setArchivedExtra(archRes.archivedVolcanoes);
      if (catRes && catRes.volcanoes.length > 0) {
        setCatalog(catRes);
        if (catRes.isBackendLive) {
          setCatalogRetryNotice(null);
        } else {
          setCatalogRetryNotice(
            `Live catalog refresh unavailable — displaying cached ${catRes.totalCount.toLocaleString()} Holocene volcanoes & ${catRes.hotspots.length} hotspots.`
          );
        }
      } else {
        setCatalog((prev) => {
          if (prev && prev.volcanoes.length > 0) {
            setCatalogRetryNotice(
              `Live catalog refresh unavailable — displaying cached ${prev.totalCount.toLocaleString()} Holocene volcanoes & ${prev.hotspots.length} hotspots.`
            );
            return prev;
          }
          setCatalogRetryNotice('Unable to reach /api/volcano/catalog right now. Click Retry Sync.');
          return prev;
        });
      }
      const effectiveCatalog = catRes && catRes.volcanoes.length > 0 ? catRes : catalog;
      const unifiedActiveCount = effectiveCatalog
        ? effectiveCatalog.activeCount
        : consensus.activeVolcanoes.length;
      onVolcanoCountChange?.(unifiedActiveCount);
      if (consensus.activeVolcanoes.length > 0) {
        setSelectedVolcanoId((prev) => prev || consensus.activeVolcanoes[0].id);
      } else if (effectiveCatalog && effectiveCatalog.volcanoes.length > 0) {
        setSelectedVolcanoId((prev) => {
          if (prev) return prev;
          const firstInteresting =
            effectiveCatalog.volcanoes.find((v) => v.status === 'ACTIVE') ||
            effectiveCatalog.volcanoes.find((v) => v.status === 'UNREST') ||
            effectiveCatalog.volcanoes[0];
          return firstInteresting?.id || '';
        });
      }
      markSynced(consensus.checkedAtIso);
    } finally {
      setIsLoading(false);
    }
  };

  const { markSynced, getSyncLabel } = useLiveHazardPolling({
    onPoll: () => loadVolcanoFeed(false)
  });

  const activeVolcanoes = payload?.activeVolcanoes ?? [];
  const catalogVolcanoes = catalog?.volcanoes ?? [];
  const hotspots = catalog?.hotspots ?? [];

  const mergedArchivedEonet = useMemo(() => {
    const map = new Map<string, ArchivedVolcanoItem>();
    [...(payload?.archivedVolcanoes ?? []), ...archivedExtra].forEach((item) => {
      const key = item.id || item.name.toLowerCase();
      if (!map.has(key)) map.set(key, item);
    });
    return Array.from(map.values());
  }, [payload, archivedExtra]);

  const selectedVolcano = useMemo(
    () => activeVolcanoes.find((v) => v.id === selectedVolcanoId) || activeVolcanoes[0] || null,
    [activeVolcanoes, selectedVolcanoId]
  );

  const matrixSourceRows: LiveVolcanoItem[] = useMemo(() => {
    if (activeVolcanoes.length > 0 && !includeReferenceCorridors) {
      return activeVolcanoes;
    }
    if (activeVolcanoes.length === 0 && !includeReferenceCorridors) {
      return [];
    }
    const benchmarkRows: LiveVolcanoItem[] = HISTORICAL_VOLCANO_BENCHMARKS.map((b, idx) => ({
      id: b.id,
      eonetId: b.id,
      name: `${b.name} (Reference Corridor)`,
      rawTitle: b.name,
      lat: b.lat,
      lng: b.lng,
      elevationM: b.elevationM,
      veiEstimate: b.vei,
      aviationCode: b.peakAviationCode,
      consensusStatus: 'ADVISORY_WATCH',
      votes: 2,
      totalSourcesChecked: 3,
      signals: ['VAAC Reference'],
      tremorCount50km: 0,
      maxQuakeMag: null,
      windKt: 18 + idx * 2,
      gustKt: 26 + idx * 2,
      windFromDeg: 250,
      ashDriftDeg: (70 + idx * 40) % 360,
      ashDriftCompass: 'ENE',
      ageHours: 0,
      ageDays: 0,
      lastFixUtc: new Date().toISOString(),
      sourceUrl: null,
      nearestAirport: b.affectedAirspace,
      airportSector: b.region,
      airportDistanceKm: 45 + idx * 18,
      corridorStatus: b.peakAviationCode === 'Red' ? 'Reroute Recommended' : 'SIGMET Reference',
      region: b.region
    }));
    return [...activeVolcanoes, ...benchmarkRows];
  }, [activeVolcanoes, includeReferenceCorridors]);

  // Initialize Leaflet map on volcano-live with preferCanvas for 1,250+ smooth markers
  useEffect(() => {
    if (activeSection !== 'volcano-live') {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        canvasRendererRef.current = null;
        dormantLayerRef.current = null;
        plumeLayerRef.current = null;
        markerLayerRef.current = null;
        cloudLayerRef.current = null;
      }
      return;
    }

    const container = mapContainerRef.current;
    if (!container) return;

    if (!mapRef.current) {
      const map = L.map(container, {
        center: [12, 95],
        zoom: 2.3,
        minZoom: 2.2,
        maxZoom: 12,
        preferCanvas: true,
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
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          opacity: 0.7
        }
      ).addTo(map);

      const plumePane = map.getPane('volcanoPlumePane') || map.createPane('volcanoPlumePane');
      plumePane.style.zIndex = '420';

      const canvasRenderer = L.canvas({ padding: 0.5 });
      const dormantGroup = L.layerGroup().addTo(map);
      const plumeGroup = L.layerGroup().addTo(map);
      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      canvasRendererRef.current = canvasRenderer;
      dormantLayerRef.current = dormantGroup;
      plumeLayerRef.current = plumeGroup;
      markerLayerRef.current = group;
      window.setTimeout(() => map.invalidateSize(), 150);
    }
  }, [activeSection]);

  // Mount / unmount IR Clouds overlay above Esri Light Gray Canvas
  useEffect(() => {
    if (activeSection !== 'volcano-live') return;
    const map = mapRef.current;
    if (!map || !showCloudOverlay) return;

    const cleanup = mountGeostationaryCloudOverlay(map, {
      mode: 'cloud_ir',
      basemap: 'light',
      opacity: 0.78,
      zIndex: 355
    });
    return () => {
      cleanup();
    };
  }, [activeSection, showCloudOverlay]);

  // Render Non-Active / Dormant Holocene volcanoes using Canvas L.circleMarker
  useEffect(() => {
    if (activeSection !== 'volcano-live') return;
    const dormantGroup = dormantLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!dormantGroup || !renderer) return;
    dormantGroup.clearLayers();

    if (mapStatusFilter !== 'all' && mapStatusFilter !== 'NON_ACTIVE') return;

    catalogVolcanoes.forEach((vol) => {
      if (vol.status !== 'NON_ACTIVE') return;
      const isSelected = !selectedHotspotId && vol.id === selectedVolcanoId;
      const dot = L.circleMarker([vol.lat, vol.lng], {
        renderer,
        radius: isSelected ? 6 : 3.2,
        color: isSelected ? '#0284C7' : '#64748b',
        weight: isSelected ? 2 : 0.8,
        fillColor: isSelected ? '#38bdf8' : '#94a3b8',
        fillOpacity: isSelected ? 0.95 : 0.72
      });
      dot.bindTooltip(
        `<div class="font-mono text-[11px]">
          <strong>${vol.name}</strong> · NON-ACTIVE<br/>
          ${vol.country} · ${vol.volcanoType}<br/>
          Last Eruption: ${vol.lastEruption} · Elev: ${vol.elevationM} m
        </div>`,
        { direction: 'top' }
      );
      dot.on('click', () => {
        setSelectedHotspotId('');
        setSelectedVolcanoId(vol.id);
      });
      dormantGroup.addLayer(dot);
    });
  }, [activeSection, catalogVolcanoes, mapStatusFilter, selectedVolcanoId, selectedHotspotId]);

  // Render Active & Unrest pulsing volcano markers, ash plumes, and Hotspots
  useEffect(() => {
    if (activeSection !== 'volcano-live') return;
    const group = markerLayerRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Hotspots (amber/magenta dashed halo rings + center pin)
    if (showHotspots && hotspots.length > 0) {
      hotspots.forEach((hs) => {
        const isSel = selectedHotspotId === hs.id;
        const halo = L.circle([hs.lat, hs.lng], {
          radius: 175000,
          color: '#d946ef',
          weight: isSel ? 2.5 : 1.5,
          dashArray: '6 4',
          fillColor: '#f59e0b',
          fillOpacity: isSel ? 0.22 : 0.1
        });
        const pin = L.marker([hs.lat, hs.lng], {
          icon: L.divIcon({
            className: 'chakra-volcano-hotspot-pin',
            html: `<div class="relative flex items-center justify-center w-7 h-7">
              <span style="border:2px solid #d946ef;background:#f59e0b;" class="w-3.5 h-3.5 rotate-45 rounded-[3px] shadow-sm"></span>
            </div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          })
        });
        const hsHtml = `<div class="font-mono text-[11px] leading-snug">
          <strong style="color:#a21caf;">HOTSPOT: ${hs.name}</strong><br/>
          ${hs.country} · ${hs.tectonicType}<br/>
          Elev: ${hs.elevationM} m · ${hs.status}
        </div>`;
        halo.bindTooltip(hsHtml, { direction: 'top' });
        pin.bindTooltip(hsHtml, { direction: 'top', offset: [0, -6] });
        pin.bindPopup(hsHtml);
        const onHotspotClick = () => {
          setSelectedHotspotId(hs.id);
        };
        halo.on('click', onHotspotClick);
        pin.on('click', onHotspotClick);
        group.addLayer(halo);
        group.addLayer(pin);
      });
    }

    // 2. Unrest / Recent volcanoes (<30d closed EONET or M>=2.5 seismic swarms)
    if (mapStatusFilter === 'all' || mapStatusFilter === 'UNREST') {
      catalogVolcanoes
        .filter((v) => v.status === 'UNREST')
        .forEach((vol) => {
          const isSel = !selectedHotspotId && selectedVolcanoId === vol.id;
          const marker = L.marker([vol.lat, vol.lng], {
            icon: L.divIcon({
              className: 'chakra-volcano-unrest-pin',
              html: `<div class="relative flex items-center justify-center w-8 h-8">
                <span class="absolute w-7 h-7 rounded-full bg-amber-400/40 animate-ping"></span>
                <span style="background:#f59e0b;border:${isSel ? '3px solid #0f172a' : '2px solid #ffffff'};" class="relative w-3.5 h-3.5 rounded-full shadow-md"></span>
              </div>`,
              iconSize: [32, 32],
              iconAnchor: [16, 16]
            })
          });
          const html = `<div class="font-mono text-[11px] leading-snug">
            <strong>${vol.name}</strong> · <span style="color:#d97706;font-weight:700;">UNREST</span><br/>
            ${vol.country} · Elev: ${vol.elevationM} m<br/>
            Seismic (72h): ${vol.tremorCount50km} tremors · Last: ${vol.lastFixUtc.slice(0, 10)}
          </div>`;
          marker.bindTooltip(html, { direction: 'top', offset: [0, -6] });
          marker.bindPopup(html);
          marker.on('click', () => {
            setSelectedHotspotId('');
            setSelectedVolcanoId(vol.id);
          });
          group.addLayer(marker);
        });
    }

    if (mapStatusFilter !== 'all' && mapStatusFilter !== 'ACTIVE') {
      return;
    }

    // 3. Active volcanoes markers
    const itemsToDraw: Array<{
      id: string;
      name: string;
      lat: number;
      lng: number;
      elevationM: number;
      veiEstimate: number;
      aviationCode: VolcanoAviationCode;
      windKt: number;
      ashDriftDeg: number;
      ashDriftCompass: string;
      tremorCount50km: number;
      votes: number;
      totalSources: number;
      isDrill?: boolean;
      corridorStatus: string;
    }> = activeVolcanoes.map((v) => ({
      id: v.id,
      name: v.name,
      lat: v.lat,
      lng: v.lng,
      elevationM: v.elevationM,
      veiEstimate: v.veiEstimate,
      aviationCode: v.aviationCode,
      windKt: v.windKt,
      ashDriftDeg: v.ashDriftDeg,
      ashDriftCompass: v.ashDriftCompass,
      tremorCount50km: v.tremorCount50km,
      votes: v.votes,
      totalSources: v.totalSourcesChecked,
      corridorStatus: v.corridorStatus
    }));

    if (activeVolcanoes.length === 0 && previewBenchmarksOnMap) {
      HISTORICAL_VOLCANO_BENCHMARKS.forEach((b, idx) => {
        const bearing = (65 + idx * 45) % 360;
        itemsToDraw.push({
          id: b.id,
          name: `${b.name} (Drill)`,
          lat: b.lat,
          lng: b.lng,
          elevationM: b.elevationM,
          veiEstimate: b.vei,
          aviationCode: b.peakAviationCode,
          windKt: 22 + idx * 3,
          ashDriftDeg: bearing,
          ashDriftCompass: 'ENE',
          tremorCount50km: 4 + idx,
          votes: 2,
          totalSources: 3,
          isDrill: true,
          corridorStatus: b.affectedAirspace
        });
      });
    }

    itemsToDraw.forEach((vol) => {
      const hex = AVIATION_HEX[vol.aviationCode] || '#e11d48';
      const isSelected = !selectedHotspotId && vol.id === selectedVolcanoId;

      const pulseRingClass =
        vol.aviationCode === 'Red'
          ? 'bg-rose-500/40'
          : vol.aviationCode === 'Orange'
          ? 'bg-orange-500/35'
          : 'bg-amber-400/35';

      const marker = L.marker([vol.lat, vol.lng], {
        icon: L.divIcon({
          className: 'chakra-volcano-pin',
          html: `<div class="relative flex items-center justify-center w-9 h-9">
            <span class="absolute w-8 h-8 rounded-full ${pulseRingClass} animate-ping"></span>
            <span style="background:${hex};border:${isSelected ? '3px solid #0f172a' : '2px solid #ffffff'};" class="relative w-4 h-4 rounded-full shadow-md flex items-center justify-center">
              <span class="w-1.5 h-1.5 rounded-full bg-white"></span>
            </span>
          </div>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18]
        })
      });

      const infoHtml = `<div class="font-mono text-[11px] leading-snug">
        <strong>${vol.name}</strong> · <span style="color:${hex};font-weight:700;">ACTIVE (${vol.aviationCode.toUpperCase()})</span><br/>
        Coords: ${vol.lat.toFixed(2)}°, ${vol.lng.toFixed(2)}° · Elev: ${vol.elevationM} m<br/>
        VEI est: ${vol.veiEstimate} · Seismic (72h): ${vol.tremorCount50km} tremors<br/>
        Ash Drift: ${vol.ashDriftDeg}° (${vol.ashDriftCompass}) · ${vol.windKt} kt<br/>
        Consensus: ${vol.votes}/${vol.totalSources} Signals
      </div>`;

      marker.bindTooltip(infoHtml, { direction: 'top', offset: [0, -8] });
      marker.bindPopup(infoHtml);

      marker.on('click', () => {
        if (!vol.isDrill) {
          setSelectedHotspotId('');
          setSelectedVolcanoId(vol.id);
        }
      });

      group.addLayer(marker);
    });
  }, [
    activeSection,
    activeVolcanoes,
    catalogVolcanoes,
    hotspots,
    mapStatusFilter,
    showHotspots,
    selectedVolcanoId,
    selectedHotspotId,
    previewBenchmarksOnMap
  ]);

  const ashPlumeItems = useMemo(() => {
    const items: Array<{
      id: string;
      name: string;
      lat: number;
      lng: number;
      windKt: number;
      ashDriftDeg: number;
      ashDriftCompass: string;
      aviationCode: VolcanoAviationCode;
      isUnrest: boolean;
    }> = [];

    if (mapStatusFilter === 'all' || mapStatusFilter === 'ACTIVE') {
      if (activeVolcanoes.length > 0) {
        activeVolcanoes.forEach((v) => {
          items.push({
            id: v.id,
            name: v.name,
            lat: v.lat,
            lng: v.lng,
            windKt: v.windKt,
            ashDriftDeg: v.ashDriftDeg,
            ashDriftCompass: v.ashDriftCompass,
            aviationCode: v.aviationCode,
            isUnrest: false
          });
        });
      } else {
        catalogVolcanoes
          .filter((v) => v.status === 'ACTIVE')
          .forEach((v) => {
            items.push({
              id: v.id,
              name: v.name,
              lat: v.lat,
              lng: v.lng,
              windKt: v.windKt ?? 14,
              ashDriftDeg: v.ashDriftDeg ?? 70,
              ashDriftCompass: v.ashDriftCompass || 'ENE',
              aviationCode: v.aviationCode,
              isUnrest: false
            });
          });
      }

      if (activeVolcanoes.length === 0 && previewBenchmarksOnMap) {
        HISTORICAL_VOLCANO_BENCHMARKS.forEach((b, idx) => {
          items.push({
            id: b.id,
            name: `${b.name} (Drill)`,
            lat: b.lat,
            lng: b.lng,
            windKt: 22 + idx * 3,
            ashDriftDeg: (65 + idx * 45) % 360,
            ashDriftCompass: 'ENE',
            aviationCode: b.peakAviationCode,
            isUnrest: false
          });
        });
      }
    }

    if (mapStatusFilter === 'all' || mapStatusFilter === 'UNREST') {
      catalogVolcanoes
        .filter((v) => v.status === 'UNREST')
        .forEach((v, idx) => {
          items.push({
            id: v.id,
            name: v.name,
            lat: v.lat,
            lng: v.lng,
            windKt: v.windKt ?? 15,
            ashDriftDeg: v.ashDriftDeg ?? (70 + idx * 25) % 360,
            ashDriftCompass: v.ashDriftCompass || 'ENE',
            aviationCode: v.aviationCode === 'Green' ? 'Yellow' : v.aviationCode,
            isUnrest: true
          });
        });
    }

    return items;
  }, [activeVolcanoes, catalogVolcanoes, mapStatusFilter, previewBenchmarksOnMap]);

  // Render directional ash-plume dispersion cones in dedicated high-zIndex pane
  useEffect(() => {
    if (activeSection !== 'volcano-live') return;
    const plumeGroup = plumeLayerRef.current;
    if (!plumeGroup) return;
    plumeGroup.clearLayers();

    if (!showAshPlumes || ashPlumeItems.length === 0) return;

    ashPlumeItems.forEach((vol) => {
      const hex = vol.isUnrest ? '#d97706' : AVIATION_HEX[vol.aviationCode] || '#e11d48';
      const coneCoords = computeDownwindPlumePolygon(
        vol.lat,
        vol.lng,
        vol.ashDriftDeg,
        vol.windKt
      );
      const cone = L.polygon(coneCoords, {
        pane: 'volcanoPlumePane',
        color: hex,
        weight: vol.isUnrest ? 1.5 : 2,
        dashArray: vol.isUnrest ? '5 4' : '4 2',
        fillColor: hex,
        fillOpacity: vol.isUnrest ? 0.18 : vol.aviationCode === 'Red' ? 0.28 : 0.22
      });
      cone.bindTooltip(
        `<div class="font-mono text-[11px]">
          <strong>${vol.name} ${vol.isUnrest ? 'Dispersion Sector' : 'Ash Plume Cone'}</strong><br/>
          Drift: ${vol.ashDriftDeg}° (${vol.ashDriftCompass}) · ${vol.windKt} kt
        </div>`,
        { sticky: true }
      );
      plumeGroup.addLayer(cone);

      const tip = computeDownwindTip(vol.lat, vol.lng, vol.ashDriftDeg, vol.windKt);
      const arrowLine = L.polyline(
        [
          [vol.lat, vol.lng],
          tip
        ],
        {
          pane: 'volcanoPlumePane',
          color: hex,
          weight: vol.isUnrest ? 1.8 : 2.4,
          opacity: 0.9
        }
      );
      plumeGroup.addLayer(arrowLine);

      const arrowHead = L.marker(tip, {
        pane: 'volcanoPlumePane',
        interactive: false,
        icon: L.divIcon({
          className: 'volcano-wind-arrowhead',
          html: `<div style="transform:rotate(${vol.ashDriftDeg}deg);color:${hex};font-size:14px;line-height:1;font-weight:900;text-shadow:0 0 2px #fff;">▲</div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7]
        })
      });
      plumeGroup.addLayer(arrowHead);
    });
  }, [activeSection, showAshPlumes, ashPlumeItems]);

  const kpis = useMemo(() => {
    const severityRank: Record<VolcanoAviationCode, number> = {
      Green: 0,
      Yellow: 1,
      Orange: 2,
      Red: 3
    };
    const mergedMonitored = new Map<
      string,
      { tremorCount50km: number; aviationCode: VolcanoAviationCode; windKt: number }
    >();

    catalogVolcanoes
      .filter((v) => v.status === 'ACTIVE' || v.status === 'UNREST')
      .forEach((v) => {
        const key = v.name.trim().toLowerCase() || v.id;
        mergedMonitored.set(key, {
          tremorCount50km: Number(v.tremorCount50km ?? 0),
          aviationCode: v.aviationCode,
          windKt: Number(v.windKt ?? 0)
        });
      });

    activeVolcanoes.forEach((v) => {
      const key = v.name.trim().toLowerCase() || v.id;
      const prev = mergedMonitored.get(key);
      if (prev) {
        mergedMonitored.set(key, {
          tremorCount50km: Math.max(prev.tremorCount50km, Number(v.tremorCount50km ?? 0)),
          aviationCode:
            severityRank[v.aviationCode] >= severityRank[prev.aviationCode]
              ? v.aviationCode
              : prev.aviationCode,
          windKt: Math.max(prev.windKt, Number(v.windKt ?? 0))
        });
      } else {
        mergedMonitored.set(key, {
          tremorCount50km: Number(v.tremorCount50km ?? 0),
          aviationCode: v.aviationCode,
          windKt: Number(v.windKt ?? 0)
        });
      }
    });

    const rows = Array.from(mergedMonitored.values());
    const activeCount = catalog?.activeCount ?? activeVolcanoes.length;
    const totalSwarms = rows.reduce((sum, v) => sum + v.tremorCount50km, 0);
    const highAvCount = rows.filter(
      (v) => v.aviationCode === 'Red' || v.aviationCode === 'Orange'
    ).length;
    const peakWind = rows.reduce((mx, v) => Math.max(mx, v.windKt), 0);
    return { activeCount, totalSwarms, highAvCount, peakWind };
  }, [activeVolcanoes, catalogVolcanoes, catalog?.activeCount]);

  const renderSourceHealthStrip = () => {
    const h =
      (payload?.isBackendLive ? payload.sourcesHealth : null) ||
      catalog?.sourcesHealth ||
      payload?.sourcesHealth;
    const sources = [
      { key: 'eonet', label: 'EONET', online: h ? Boolean(h.nasa_eonet?.online) : true },
      { key: 'gdacs', label: 'GDACS', online: h ? Boolean(h.gdacs?.online) : true },
      { key: 'usgs', label: 'USGS Seismic', online: h ? Boolean(h.usgs_seismic?.online) : true },
      { key: 'openmeteo', label: 'Open-Meteo', online: h ? Boolean(h.open_meteo?.online) : true }
    ];
    const syncedLabel = getSyncLabel(payload?.checkedAtIso);
    const staleCount = payload?.staleArchivedCount ?? 0;

    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {sources.map((src) => (
          <span
            key={src.key}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-sans font-medium border ${
              src.online
                ? 'bg-emerald-50/80 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${src.online ? 'bg-emerald-500' : 'bg-rose-500'}`}
            />
            <span>{src.label}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-slate-50 text-slate-600 border border-slate-200">
          <Clock className="w-3 h-3 text-[#0284C7]" />
          <span>{syncedLabel}</span>
        </span>
        {staleCount > 0 && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-slate-100 text-slate-600 border border-slate-200">
            {staleCount} Stale (&gt;90d) Archived
          </span>
        )}
      </div>
    );
  };

  const renderVolcanoConsensusBadge = (vol: LiveVolcanoItem) => {
    const isVerified = vol.consensusStatus === 'VERIFIED_ACTIVE' || vol.votes >= 2;
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold border ${
          isVerified
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-amber-50 text-amber-800 border-amber-200'
        }`}
        title={`Signals: ${vol.signals.join(', ')}`}
      >
        <ShieldCheck className="w-3 h-3 shrink-0" />
        <span>
          {isVerified ? 'Verified' : 'Watch'} · {vol.votes}/{vol.totalSourcesChecked} Signals
        </span>
      </span>
    );
  };

  // =========================================================================
  // VIEW 1: LIVE GLOBAL VOLCANO WATCH (volcano-live)
  // =========================================================================
  if (activeSection === 'volcano-live') {
    const selectedHotspot = hotspots.find((h) => h.id === selectedHotspotId) || null;
    const selectedCatalogVolcano: CatalogVolcanoItem | null =
      !selectedHotspot
        ? catalogVolcanoes.find((v) => v.id === selectedVolcanoId) || null
        : null;
    const activeMatchedForCard: LiveVolcanoItem | null = !selectedHotspot
      ? activeVolcanoes.find(
          (v) =>
            v.id === selectedVolcanoId ||
            (selectedCatalogVolcano &&
              v.name.toLowerCase() === selectedCatalogVolcano.name.toLowerCase())
        ) || (selectedCatalogVolcano ? null : selectedVolcano)
      : null;

    const totalVolcanoCount = catalog?.totalCount || activeVolcanoes.length;
    const activeCountVal = catalog?.activeCount ?? activeVolcanoes.length;
    const unrestCountVal = catalog?.unrestCount ?? 0;
    const dormantCountVal = catalog?.nonActiveCount ?? 0;

    return (
      <div className="space-y-6">
        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                <Flame className="w-3.5 h-3.5" />
                <span>Multi-Source Volcanic Consensus &amp; Global Catalog</span>
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-slate-100 text-slate-600 border border-slate-200">
                <span className="font-mono tabular-nums mr-1">
                  {totalVolcanoCount.toLocaleString()}
                </span>{' '}
                Holocene Volcanoes · 5-Min Auto-Poll
              </span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Live Global Volcano Watch
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl">
              {isNdrf
                ? 'Aviation Color Code dispatch, airport corridor advisory, and global volcanic hotspot monitoring across all monitored volcanic arcs.'
                : 'Merging Smithsonian GVP Holocene volcanoes with live NASA EONET, GDACS VO, 72h USGS seismic swarms, and Open-Meteo ash drift winds.'}
            </p>
            {renderSourceHealthStrip()}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateSection('volcano-archive')}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>Historical Eruptions</span>
            </button>
            <button
              type="button"
              onClick={() => loadVolcanoFeed(true)}
              disabled={isLoading}
              className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Syncing...' : 'Refresh Feed'}</span>
            </button>
          </div>
        </div>

        {catalogRetryNotice && (
          <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <span>{catalogRetryNotice}</span>
            <button
              type="button"
              onClick={() => loadVolcanoFeed(true)}
              disabled={isLoading}
              className="px-3 py-1 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-900 font-semibold transition-colors cursor-pointer"
            >
              Retry Sync
            </button>
          </div>
        )}

        {/* 4 KPI Cards */}
        {(() => {
          const showKpiSkeleton = isLoading && !payload && !catalog;
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
                <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                  Active / Unrest Global
                </p>
                {showKpiSkeleton ? (
                  <div className="mt-2.5 h-8 w-32 rounded-lg bg-slate-200/80 animate-pulse" />
                ) : (
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                    {activeCountVal.toLocaleString()}{' '}
                    <span className="text-sm font-semibold text-amber-700">
                      + {unrestCountVal.toLocaleString()} unrest
                    </span>
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Across <span className="font-mono tabular-nums">{totalVolcanoCount.toLocaleString()}</span> Holocene centers
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
                <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                  Seismic Swarms (72h)
                </p>
                {showKpiSkeleton ? (
                  <div className="mt-2.5 h-8 w-16 rounded-lg bg-slate-200/80 animate-pulse" />
                ) : (
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                    {kpis.totalSwarms}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  USGS M≥2.5 tremors within 50 km craters
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
                <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                  Red / Orange Aviation Codes
                </p>
                {showKpiSkeleton ? (
                  <div className="mt-2.5 h-8 w-16 rounded-lg bg-slate-200/80 animate-pulse" />
                ) : (
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-rose-700">
                    {kpis.highAvCount}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Elevated VAAC / FIR flight reroute watch
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
                <p className="text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-500">
                  Peak Ash Drift Wind
                </p>
                {showKpiSkeleton ? (
                  <div className="mt-2.5 h-8 w-24 rounded-lg bg-slate-200/80 animate-pulse" />
                ) : (
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0284C7]">
                    {kpis.peakWind} <span className="text-base font-semibold text-slate-500">kt</span>
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Open-Meteo live summit plume vector
                </p>
              </div>
            </div>
          );
        })()}

        {/* Quiet-State Banner only when 0 ongoing eruptions are open */}
        {!isLoading && activeCountVal === 0 && (
          <div className="bg-white rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/70 via-white to-[#F0F9FF]/60 p-5 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  0 Active / Ongoing Eruptions Reported ·{' '}
                  <span className="font-mono tabular-nums">{totalVolcanoCount.toLocaleString()}</span> Global Volcanoes &amp;{' '}
                  <span className="font-mono tabular-nums">{hotspots.length.toLocaleString()}</span> Hotspots Mapped
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  <span className="font-mono tabular-nums font-semibold">
                    {mergedArchivedEonet.length}
                  </span>{' '}
                  closed NASA EONET volcanic events stored in Historical Eruptions Archive.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewBenchmarksOnMap((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  previewBenchmarksOnMap
                    ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {previewBenchmarksOnMap ? 'Hide Benchmark Pins' : 'Preview 6 Benchmark Plumes'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('volcano-archive')}
                className="px-3.5 py-1.5 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Open Archive
              </button>
            </div>
          </div>
        )}

        {/* Map + Inspector Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
            <div className="px-5 py-3.5 border-b border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#0284C7]" />
                  <span className="text-sm font-bold text-slate-900">
                    Global Volcanic Arcs, Hotspots &amp; Ash Drift Map
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAshPlumes((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                      showAshPlumes
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <Wind className="w-3 h-3" />
                    <span>Ash Plume Cones</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums leading-none ${
                        showAshPlumes ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {ashPlumeItems.length}
                    </span>
                  </button>
                  {showAshPlumes && ashPlumeItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = ashPlumeItems[0];
                        if (mapRef.current && target) {
                          mapRef.current.flyTo([target.lat, target.lng], 5, { duration: 0.7 });
                          setSelectedHotspotId('');
                          setSelectedVolcanoId(target.id);
                        }
                      }}
                      title={`Center map on ${ashPlumeItems[0]?.name} downwind ash plume cone`}
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-sky-200 bg-sky-50/70 text-sky-700 hover:bg-sky-100/70 cursor-pointer"
                    >
                      Focus {ashPlumeItems[0]?.name}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowCloudOverlay((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                      showCloudOverlay
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>IR Clouds</span>
                  </button>
                </div>
              </div>

              {/* Filter Toggle Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'all',
                      label: 'All Volcanoes',
                      count: totalVolcanoCount,
                      activeBtn: 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]',
                      activeBadge: 'bg-sky-100 text-sky-700'
                    },
                    {
                      id: 'ACTIVE',
                      label: 'Active',
                      count: activeCountVal,
                      activeBtn: 'bg-rose-50 text-rose-700 border-rose-200',
                      activeBadge: 'bg-rose-100 text-rose-700'
                    },
                    {
                      id: 'UNREST',
                      label: 'Unrest / Recent',
                      count: unrestCountVal,
                      activeBtn: 'bg-amber-50 text-amber-800 border-amber-200',
                      activeBadge: 'bg-amber-100 text-amber-700'
                    },
                    {
                      id: 'NON_ACTIVE',
                      label: 'Non-Active / Dormant',
                      count: dormantCountVal,
                      activeBtn: 'bg-slate-100 text-slate-800 border-slate-300',
                      activeBadge: 'bg-slate-200 text-slate-700'
                    }
                  ] as const
                ).map((pill) => {
                  const isActive = mapStatusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setMapStatusFilter(pill.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        isActive
                          ? pill.activeBtn
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none ${
                          isActive ? pill.activeBadge : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {pill.count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowHotspots((v) => !v)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    showHotspots
                      ? 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="w-2 h-2 rotate-45 bg-amber-500 border border-fuchsia-600 inline-block" />
                  <span>Hotspots</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none ${
                      showHotspots
                        ? 'bg-fuchsia-100 text-fuchsia-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {hotspots.length.toLocaleString()}
                  </span>
                </button>
              </div>
            </div>

            <div className="relative w-full h-[460px] bg-slate-100">
              <div ref={mapContainerRef} className="w-full h-full" />
              {/* Legend Pill */}
              <div className="absolute bottom-3 left-3 z-[400] bg-white/90 backdrop-blur-md border border-slate-200 rounded-xl px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-sans font-medium text-slate-700">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                  <span>Active</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span>Unrest</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                  <span>Non-Active</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rotate-45 bg-amber-500 border border-fuchsia-600 inline-block" />
                  <span>Hotspot</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right Volcano / Hotspot Detail Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between space-y-4">
            {selectedHotspot ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-fuchsia-600">
                      Volcanic Mantle Hotspot
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">
                      {selectedHotspot.name}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {selectedHotspot.country} · {selectedHotspot.region}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-sans font-bold border bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200 shrink-0">
                    HOTSPOT
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                      Coordinates
                    </p>
                    <p className="mt-1 text-xs font-bold font-mono tabular-nums text-slate-900">
                      {selectedHotspot.lat.toFixed(3)}°, {selectedHotspot.lng.toFixed(3)}°
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                      Summit Elevation
                    </p>
                    <p className="mt-1 text-xs font-bold font-mono tabular-nums text-slate-900">
                      {selectedHotspot.elevationM} m ASL
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5 bg-[#F8FAFC] space-y-1.5">
                  <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                    Tectonic Setting
                  </p>
                  <p className="text-xs font-bold text-slate-900">{selectedHotspot.tectonicType}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{selectedHotspot.summary}</p>
                </div>

                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  {selectedHotspot.status}
                </span>
              </div>
            ) : selectedCatalogVolcano || activeMatchedForCard ? (
              (() => {
                const vName = selectedCatalogVolcano?.name || activeMatchedForCard!.name;
                const vCountry = selectedCatalogVolcano?.country || activeMatchedForCard!.airportSector;
                const vRegion = selectedCatalogVolcano?.region || activeMatchedForCard!.region;
                const vType = selectedCatalogVolcano?.volcanoType || 'Active Volcanic Vent';
                const vLat = selectedCatalogVolcano?.lat ?? activeMatchedForCard!.lat;
                const vLng = selectedCatalogVolcano?.lng ?? activeMatchedForCard!.lng;
                const vElev = selectedCatalogVolcano?.elevationM ?? activeMatchedForCard!.elevationM;
                const vStatus =
                  selectedCatalogVolcano?.status || (activeMatchedForCard ? 'ACTIVE' : 'NON_ACTIVE');
                const vAv = selectedCatalogVolcano?.aviationCode || activeMatchedForCard?.aviationCode || 'Green';
                const vLast = selectedCatalogVolcano?.lastFixUtc || activeMatchedForCard?.lastFixUtc || 'Holocene';
                const vTremors = selectedCatalogVolcano?.tremorCount50km ?? activeMatchedForCard?.tremorCount50km ?? 0;
                const vMaxMag = selectedCatalogVolcano?.maxQuakeMag ?? activeMatchedForCard?.maxQuakeMag ?? null;
                const vWind = selectedCatalogVolcano?.windKt ?? activeMatchedForCard?.windKt ?? null;
                const vDriftDeg = selectedCatalogVolcano?.ashDriftDeg ?? activeMatchedForCard?.ashDriftDeg ?? null;
                const vDriftComp = selectedCatalogVolcano?.ashDriftCompass ?? activeMatchedForCard?.ashDriftCompass ?? null;
                const vSourceUrl = selectedCatalogVolcano?.sourceUrl || activeMatchedForCard?.sourceUrl || null;

                const statusBadgeCls =
                  vStatus === 'ACTIVE'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : vStatus === 'UNREST'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200';

                return (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400">
                          Selected Volcanic Center
                        </span>
                        <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{vName}</h3>
                        <p className="text-xs text-slate-600">
                          {vCountry} · {vRegion}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-bold border shrink-0 ${statusBadgeCls}`}
                      >
                        {vStatus === 'NON_ACTIVE' ? 'NON-ACTIVE' : vStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-sans font-bold border ${AVIATION_BADGE_STYLES[vAv]}`}
                      >
                        Aviation Code {vAv}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-slate-100 text-slate-700 border border-slate-200">
                        {vType}
                      </span>
                      {activeMatchedForCard && renderVolcanoConsensusBadge(activeMatchedForCard)}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                        <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                          Coordinates &amp; Elev.
                        </p>
                        <p className="mt-1 text-xs font-bold font-mono tabular-nums text-slate-900">
                          {vLat.toFixed(3)}°, {vLng.toFixed(3)}°
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {vElev} m ASL
                        </p>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                        <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                          Last Eruption / Fix
                        </p>
                        <p className="mt-1 text-xs font-bold font-mono tabular-nums text-slate-900 truncate">
                          {vLast.length > 10 && vLast.includes('T') ? vLast.slice(0, 10) : vLast}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {selectedCatalogVolcano?.lastEruption
                            ? `GVP: ${selectedCatalogVolcano.lastEruption}`
                            : 'Live Advisory Fix'}
                        </p>
                      </div>
                    </div>

                    {(vStatus === 'ACTIVE' || vStatus === 'UNREST' || activeMatchedForCard) && (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                          <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                            {isNdrf && activeMatchedForCard ? 'FIR Corridor' : 'Seismic (72h)'}
                          </p>
                          {isNdrf && activeMatchedForCard ? (
                            <>
                              <p className="mt-1 text-xs font-bold text-slate-900 truncate">
                                {activeMatchedForCard.corridorStatus}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                                {vTremors} tremors
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="mt-1 text-xs font-bold font-mono tabular-nums text-slate-900">
                                {vTremors} tremors (50 km)
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                                {vMaxMag != null ? `Max M ${vMaxMag}` : 'No M≥2.5 swarm'}
                              </p>
                            </>
                          )}
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                          <p className="text-[10px] font-sans font-semibold uppercase text-slate-500">
                            Summit Ash Drift
                          </p>
                          <p className="mt-1 text-xs font-bold font-mono tabular-nums text-slate-900">
                            {vDriftDeg != null ? `${vDriftDeg}° (${vDriftComp})` : 'Monitoring'}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500">
                            {vWind != null ? `${vWind} kt wind` : 'Open-Meteo Standby'}
                          </p>
                        </div>
                      </div>
                    )}

                    {vSourceUrl && (
                      <a
                        href={vSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:underline"
                      >
                        <span>Open Official Bulletin / GVP Profile</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="space-y-3 py-4 text-center">
                <Flame className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Click Any Volcano or Hotspot Pin
                </p>
                <p className="text-xs text-slate-500">
                  Select any Active, Unrest, Non-Active dot, or Hotspot ring on the map to inspect
                  its GVP metadata, eruption history, and live telemetry.
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigateSection('volcano-matrix')}
                className="text-xs font-semibold text-[#0284C7] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plane className="w-3.5 h-3.5" />
                <span>Open Ashfall &amp; Aviation Matrix</span>
              </button>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {totalVolcanoCount} total
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: HISTORICAL ERUPTIONS ARCHIVE (volcano-archive)
  // =========================================================================
  if (activeSection === 'volcano-archive') {
    const filteredBenchmarks = HISTORICAL_VOLCANO_BENCHMARKS.filter((b) => {
      if (archiveSourceFilter === 'eonet') return false;
      if (archiveRegion !== 'All' && b.region !== archiveRegion) return false;
      if (b.vei < archiveVeiMin) return false;
      if (
        archiveSearch.trim() &&
        !`${b.name} ${b.country} ${b.summary}`.toLowerCase().includes(archiveSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    const filteredEonetArchived = mergedArchivedEonet.filter((ev) => {
      if (archiveSourceFilter === 'benchmarks') return false;
      if (archiveRegion !== 'All' && ev.region !== archiveRegion) return false;
      if (ev.veiEstimate < archiveVeiMin) return false;
      if (
        archiveSearch.trim() &&
        !`${ev.name} ${ev.status}`.toLowerCase().includes(archiveSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    if (selectedBenchmark) {
      return (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
            <button
              type="button"
              onClick={() => setSelectedBenchmark(null)}
              className="text-xs font-bold text-[#0284C7] hover:underline flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Historical Eruptions Archive</span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[11px] font-bold">
                    BENCHMARK · {selectedBenchmark.year}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      AVIATION_BADGE_STYLES[selectedBenchmark.peakAviationCode]
                    }`}
                  >
                    Peak Code {selectedBenchmark.peakAviationCode}
                  </span>
                </div>
                <h2 className="text-2xl font-extrabold text-slate-900">{selectedBenchmark.name}</h2>
                <p className="text-xs text-slate-500">
                  {selectedBenchmark.country} · {selectedBenchmark.eruptionDateLabel}
                </p>
              </div>
              <div className="flex items-center gap-4 text-right">
                <div>
                  <p className="text-[10px] uppercase font-semibold text-slate-400">VEI Index</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
                    VEI {selectedBenchmark.vei}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-slate-400">Plume Height</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#0284C7]">
                    {selectedBenchmark.plumeHeightKm} km
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Summit Coordinates</p>
                <p className="mt-1 text-sm font-mono tabular-nums font-bold text-slate-900">
                  {selectedBenchmark.lat.toFixed(3)}°, {selectedBenchmark.lng.toFixed(3)}°
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  Elevation {selectedBenchmark.elevationM} m ASL
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 md:col-span-2">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Affected Airspace &amp; VAAC Sector
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {selectedBenchmark.affectedAirspace}
                </p>
                <p className="mt-1 text-xs text-slate-600">{selectedBenchmark.summary}</p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              <Archive className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>Volcanic Case Studies &amp; Auto-Archived EONET Events</span>
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Historical Eruptions Archive
            </h1>
            <p className="text-xs text-slate-500">
              Benchmark eruptions (Barren Island, Merapi, Kilauea, Etna, Hunga Tonga, Popocatépetl) paired with{' '}
              <span className="font-mono tabular-nums font-semibold">{mergedArchivedEonet.length}</span>{' '}
              closed or aged (&gt;7d) NASA EONET volcanic events.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateSection('volcano-live')}
            className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Back to Live Volcano Watch</span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={archiveSearch}
              onChange={(e) => setArchiveSearch(e.target.value)}
              placeholder="Search volcano, country, or sector..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <select
            value={archiveRegion}
            onChange={(e) => setArchiveRegion(e.target.value as 'All' | VolcanoRegion)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium bg-white text-slate-700"
          >
            {VOLCANO_REGIONS.map((reg) => (
              <option key={reg} value={reg}>
                {reg === 'All' ? 'All Volcanic Arcs' : reg}
              </option>
            ))}
          </select>

          <select
            value={archiveVeiMin}
            onChange={(e) => setArchiveVeiMin(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium bg-white text-slate-700"
          >
            <option value={0}>All VEI Levels</option>
            <option value={2}>VEI ≥ 2</option>
            <option value={3}>VEI ≥ 3 (Major)</option>
            <option value={4}>VEI ≥ 4 (Plinian)</option>
          </select>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'benchmarks', label: 'Benchmarks (6)' },
                { id: 'eonet', label: `EONET (${mergedArchivedEonet.length})` }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setArchiveSourceFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  archiveSourceFilter === tab.id
                    ? 'bg-white text-[#0284C7] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Benchmark Grid */}
        {filteredBenchmarks.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Curated Benchmark Eruptions ({filteredBenchmarks.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredBenchmarks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBenchmark(b)}
                  className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-[#BAE6FD] hover:shadow-md transition-all cursor-pointer flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                        {b.year} · VEI {b.vei}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-sans font-bold border ${
                          AVIATION_BADGE_STYLES[b.peakAviationCode]
                        }`}
                      >
                        Peak {b.peakAviationCode}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">{b.name}</h3>
                    <p className="text-xs text-slate-500">{b.country}</p>
                    <p className="text-xs text-slate-600 line-clamp-3">{b.summary}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="font-mono tabular-nums text-slate-500">
                      Plume {b.plumeHeightKm} km · {b.elevationM} m
                    </span>
                    <span className="font-semibold text-[#0284C7]">Inspect Case Study →</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Auto-Archived NASA EONET Volcanoes */}
        {filteredEonetArchived.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Auto-Archived NASA EONET Volcano Events ({filteredEonetArchived.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredEonetArchived.map((ev) => (
                <div
                  key={ev.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        {ev.status === 'CLOSED_EONET' ? 'Closed EONET' : 'Archived (>90d)'}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {ev.lastFixUtc ? ev.lastFixUtc.slice(0, 10) : '--'}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{ev.name}</h3>
                    <p className="text-xs font-mono tabular-nums text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span>
                        {ev.lat.toFixed(2)}°, {ev.lng.toFixed(2)}°
                      </span>
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">{ev.region || 'Global Arc'}</span>
                    {ev.sourceUrl && (
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#0284C7] hover:underline flex items-center gap-1"
                      >
                        <span>Report</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: ASHFALL & AVIATION MATRIX (volcano-matrix)
  // =========================================================================
  const filteredMatrix = matrixSourceRows.filter((row) => {
    if (matrixCodeFilter !== 'All' && row.aviationCode !== matrixCodeFilter) return false;
    if (
      matrixSearch.trim() &&
      !`${row.name} ${row.nearestAirport} ${row.corridorStatus}`
        .toLowerCase()
        .includes(matrixSearch.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
              <Plane className="w-3.5 h-3.5" />
              <span>VAAC Aviation Color Codes &amp; Ashfall Exposure</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-slate-100 text-slate-700 border border-slate-200">
              {isNdrf ? 'NDRF / SDMA Dispatch Authority' : 'IMD / RSMC Seismic & Ashfall View'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Ashfall &amp; Aviation Matrix
          </h1>
          <p className="text-xs text-slate-500">
            {isNdrf
              ? 'Operational flight diversion sectors, civil tephra evacuation readiness, and multi-agency aviation advisories.'
              : 'Scientific VEI estimates, 72h USGS crater seismicity, Open-Meteo downwind ash drift bearings, and consensus scoring.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIncludeReferenceCorridors((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              includeReferenceCorridors
                ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {includeReferenceCorridors ? 'Hide Reference Corridors' : 'Include Reference Corridors (6)'}
          </button>
          <button
            type="button"
            onClick={() => loadVolcanoFeed(true)}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={matrixSearch}
            onChange={(e) => setMatrixSearch(e.target.value)}
            placeholder="Filter volcano, FIR corridor, or aviation status..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0284C7]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'Red', 'Orange', 'Yellow', 'Green'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setMatrixCodeFilter(code)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                matrixCodeFilter === code
                  ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {code === 'All' ? 'All Codes' : code}
            </button>
          ))}
        </div>
      </div>

      {/* Exposure Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] overflow-hidden">
        {filteredMatrix.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Plane className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900">
              No Active Volcanic Ashfall Threats
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              All monitored volcanic aviation corridors are currently operating normally. Load the 6
              reference VAAC corridors to inspect airport proximity &amp; contingency routing.
            </p>
            <button
              type="button"
              onClick={() => setIncludeReferenceCorridors(true)}
              className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
            >
              Load 6 Reference Air Corridors
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-sans font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Volcano &amp; Coordinates</th>
                  <th className="px-4 py-3.5">Aviation Code</th>
                  <th className="px-4 py-3.5">Downwind Ash Drift</th>
                  <th className="px-4 py-3.5">
                    {isNdrf ? 'Affected Airport / FIR & Swarms' : '72h Seismic & VEI Telemetry'}
                  </th>
                  <th className="px-4 py-3.5">Consensus</th>
                  <th className="px-5 py-3.5 text-right">Evacuation / Diversion Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMatrix.map((row) => {
                  const acknowledged = Boolean(dispatchedIds[row.id]);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-slate-900">{row.name}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {row.lat.toFixed(2)}°, {row.lng.toFixed(2)}° · {row.elevationM} m
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-sans font-bold border ${
                            AVIATION_BADGE_STYLES[row.aviationCode]
                          }`}
                        >
                          {row.aviationCode}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-mono tabular-nums font-semibold text-slate-900 flex items-center gap-1">
                          <Navigation className="w-3 h-3 text-[#0284C7]" />
                          <span>
                            {row.ashDriftDeg}° ({row.ashDriftCompass})
                          </span>
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {row.windKt} kt summit wind
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {isNdrf ? (
                          <div>
                            <p className="font-semibold text-slate-800">{row.nearestAirport}</p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500">
                              ~{row.airportDistanceKm} km · {row.tremorCount50km} tremors (72h)
                            </p>
                          </div>
                        ) : (
                          <div>
                            <p className="font-mono tabular-nums font-semibold text-slate-900">
                              {row.tremorCount50km} tremors · VEI {row.veiEstimate}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500">
                              {row.maxQuakeMag != null
                                ? `Max Mag ${row.maxQuakeMag} · ${row.nearestAirport}`
                                : `No M≥2.5 swarm · ${row.nearestAirport}`}
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">{renderVolcanoConsensusBadge(row)}</td>
                      <td className="px-5 py-3.5 text-right">
                        {isNdrf ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDispatchedIds((prev) => ({
                                ...prev,
                                [row.id]: !prev[row.id]
                              }))
                            }
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer ${
                              acknowledged
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-[#F0F9FF] hover:text-[#0284C7]'
                            }`}
                          >
                            {acknowledged ? 'Dispatch Logged ✓' : `${row.corridorStatus} · Log`}
                          </button>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            {row.corridorStatus}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
