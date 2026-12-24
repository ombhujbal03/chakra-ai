import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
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
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import {
  EonetLandslideEvent,
  FieldLandslideReport,
  HISTORICAL_LANDSLIDE_BENCHMARKS,
  LandslideArchivePayload,
  LandslideArchiveRecord,
  LandslideConsensusStatus,
  LandslideConsensusSummary,
  LandslideCorridorAssessment,
  LandslideValidationMetrics,
  PointSlopeInspection,
  buildBaselineCorridors,
  fetchCorridorLandslideRisks,
  fetchEonetLandslides,
  fetchLandslideArchive,
  fetchLandslideConsensusSummary,
  fetchLandslideValidationMetrics,
  fetchSyncedFieldReports,
  formatLastCheckMinutes,
  inspectPointSlopeStability,
  loadCachedEonetLandslides,
  loadFieldLandslides,
  saveFieldLandslide,
  syncFieldLandslideToBackend
} from '../services/landslideService';
import { mountGeostationaryCloudOverlay } from '../services/geostationaryClouds';
import { useLiveHazardPolling } from '../hooks/useLiveHazardPolling';
import { LandslideSectionTarget } from '../components/Sidebar';
import {
  Mountain,
  AlertTriangle,
  CloudRain,
  Waves,
  MapPin,
  Plus,
  X,
  RefreshCw,
  Layers,
  Crosshair,
  ShieldAlert,
  Navigation,
  Activity,
  Database,
  Info,
  Search,
  CheckCircle2,
  ArrowUpRight,
  Send,
  ShieldCheck,
  Clock,
  Archive,
  ExternalLink,
  FileText,
  Users,
  BookOpen
} from 'lucide-react';

type CorridorRegionFilter = 'all' | 'western-ghats' | 'himalayan-ne' | 'cyclone-linked';
type ArchiveRegionFilter = 'all' | 'western-ghats' | 'himalayan-ne' | 'global';
type ArchiveSourceFilter = 'all' | 'benchmarks' | 'eonet';

interface LandslideWatchViewProps {
  activeSection?: LandslideSectionTarget;
  onNavigateSection?: (section: LandslideSectionTarget) => void;
  onHazardCountChange?: (count: number) => void;
}

function getHazardBadgeClass(scorePct: number): string {
  if (scorePct >= 80) return 'bg-rose-50 text-rose-700 border-rose-200';
  if (scorePct >= 60) return 'bg-amber-50 text-amber-800 border-amber-200';
  if (scorePct >= 30) return 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]';
  return 'bg-emerald-50 text-emerald-700 border-emerald-200';
}

function getSeverityBadgeClass(severity: FieldLandslideReport['severity']): string {
  if (severity === 'Extreme') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (severity === 'High') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]';
}

function isCycloneLinkedCorridor(corridor: LandslideCorridorAssessment): boolean {
  const txt = `${corridor.id} ${corridor.name} ${corridor.region}`.toLowerCase();
  return (
    Boolean(corridor.linkedCycloneName) ||
    txt.includes('cyclone-slope-') ||
    txt.includes('cyclone-linked') ||
    txt.includes('cascading')
  );
}

function matchesRegionFilter(corridor: LandslideCorridorAssessment, filter: CorridorRegionFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'cyclone-linked') return isCycloneLinkedCorridor(corridor);

  const regionText = `${corridor.region} ${corridor.name} ${corridor.district}`.toLowerCase();
  if (filter === 'western-ghats') {
    return (
      regionText.includes('maharashtra') ||
      regionText.includes('western ghats') ||
      regionText.includes('sahyadri') ||
      regionText.includes('konkan')
    );
  }
  if (filter === 'himalayan-ne') {
    return (
      regionText.includes('himalaya') ||
      regionText.includes('sikkim') ||
      regionText.includes('darjeeling') ||
      regionText.includes('teesta') ||
      regionText.includes('northeast') ||
      regionText.includes('north-east')
    );
  }
  return true;
}

export const LandslideWatchView: React.FC<LandslideWatchViewProps> = ({
  activeSection = 'landslide-warning',
  onNavigateSection,
  onHazardCountChange
}) => {
  const { liveCyclones, showActionToast, userSession } = useChakraGlobal();
  const userRole = userSession?.role;
  const isScientist = userRole === 'IMD_SCIENTIST';

  const [eonetEvents, setEonetEvents] = useState<EonetLandslideEvent[]>(() => loadCachedEonetLandslides());
  const [fieldReports, setFieldReports] = useState<FieldLandslideReport[]>(() => loadFieldLandslides());
  const [corridors, setCorridors] = useState<LandslideCorridorAssessment[]>(() =>
    buildBaselineCorridors(liveCyclones)
  );
  const [consensusSummary, setConsensusSummary] = useState<LandslideConsensusSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>('tamhini-malshej-ghat');
  const [validationMetrics, setValidationMetrics] = useState<LandslideValidationMetrics | null>(null);

  // Matrix Filters
  const [regionFilter, setRegionFilter] = useState<CorridorRegionFilter>('all');
  const [corridorSearch, setCorridorSearch] = useState<string>('');

  // Past Landslides Archive State
  const [archivePayload, setArchivePayload] = useState<LandslideArchivePayload>(() => ({
    benchmarks: HISTORICAL_LANDSLIDE_BENCHMARKS,
    eonetArchived: [],
    totalCount: HISTORICAL_LANDSLIDE_BENCHMARKS.length,
    checkedAtUtc: '',
    isBackendLive: false
  }));
  const [archiveSearch, setArchiveSearch] = useState<string>('');
  const [archiveRegionFilter, setArchiveRegionFilter] = useState<ArchiveRegionFilter>('all');
  const [archiveSourceFilter, setArchiveSourceFilter] = useState<ArchiveSourceFilter>('all');
  const [inspectedArchiveRecord, setInspectedArchiveRecord] =
    useState<LandslideArchiveRecord | null>(null);

  // Map Layer Toggles
  const [showPredictedZones, setShowPredictedZones] = useState<boolean>(true);
  const [showEonetMarkers, setShowEonetMarkers] = useState<boolean>(true);
  const [showFieldMarkers, setShowFieldMarkers] = useState<boolean>(true);
  const [showSatelliteClouds, setShowSatelliteClouds] = useState<boolean>(true);

  // Click-Anywhere Slope Stability Inspector
  const [pointInspection, setPointInspection] = useState<PointSlopeInspection | null>(null);
  const [isInspectingPoint, setIsInspectingPoint] = useState<boolean>(false);

  // Field Report Form State (shared between Warning Modal & Calibration Console Inline Form)
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);
  const [reportTitle, setReportTitle] = useState<string>('');
  const [reportRegion, setReportRegion] = useState<string>('Wayanad / Western Ghats');
  const [reportHighway, setReportHighway] = useState<string>('NH-766 Ghat Section');
  const [reportSeverity, setReportSeverity] = useState<'Moderate' | 'High' | 'Extreme'>('High');
  const [reportLat, setReportLat] = useState<string>('11.51');
  const [reportLng, setReportLng] = useState<string>('76.02');
  const [reportDesc, setReportDesc] = useState<string>('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const activeCyclonesRef = useRef(liveCyclones);
  const pendingFlyToRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);

  useEffect(() => {
    activeCyclonesRef.current = liveCyclones;
  }, [liveCyclones]);

  const loadAllLandslideData = async () => {
    setIsLoading(true);
    try {
      const [eonetList, corridorList, calMetrics, consensusData, syncedReports, archiveData] =
        await Promise.all([
          fetchEonetLandslides(),
          fetchCorridorLandslideRisks(liveCyclones),
          fetchLandslideValidationMetrics(),
          fetchLandslideConsensusSummary(),
          fetchSyncedFieldReports(),
          fetchLandslideArchive()
        ]);

      setFieldReports(syncedReports);
      setArchivePayload(archiveData);

      if (consensusData) {
        setConsensusSummary(consensusData);
        const closedOnly = eonetList.filter((ev) => ev.status === 'closed');
        setEonetEvents([...consensusData.recentEvents, ...closedOnly]);

        const mergedCorridors = corridorList.map((c) => {
          const vc = consensusData.verifiedCorridorsById[c.id];
          if (!vc) {
            return { ...c, lastCheckIso: consensusData.checkedAtIso };
          }
          return {
            ...c,
            consensusStatus: vc.consensusStatus,
            consensusVotes: vc.votes,
            consensusTotalSignals: vc.totalSignals,
            consensusSignals: vc.signals,
            seismicOverlapKm: vc.seismicOverlapKm,
            gdacsOverlapLevel: vc.gdacsOverlapLevel,
            lastCheckIso: consensusData.checkedAtIso
          };
        });
        setCorridors(mergedCorridors);
        if (mergedCorridors.length && !mergedCorridors.some((c) => c.id === selectedCorridorId)) {
          setSelectedCorridorId(mergedCorridors[0].id);
        }
      } else {
        setEonetEvents(eonetList);
        setCorridors(corridorList);
        if (corridorList.length && !corridorList.some((c) => c.id === selectedCorridorId)) {
          setSelectedCorridorId(corridorList[0].id);
        }
      }

      setValidationMetrics(calMetrics);
      const syncStamp = consensusData?.checkedAtIso || new Date().toISOString();
      markSynced(syncStamp);
    } finally {
      setIsLoading(false);
    }
  };

  const { markSynced, getSyncLabel } = useLiveHazardPolling({
    onPoll: loadAllLandslideData,
    deps: [liveCyclones]
  });

  useEffect(() => {
    if (!onHazardCountChange) return;
    const elevated = corridors.filter((c) => c.hazardScorePct >= 30).length;
    onHazardCountChange(elevated > 0 ? elevated : corridors.length);
  }, [corridors, onHazardCountChange]);

  // Initialize Leaflet Global Landslide Map ONLY when the Warning page is active
  useEffect(() => {
    if (activeSection !== 'landslide-warning') return;
    if (!mapContainerRef.current || mapRef.current) return;

    const singleWorldBounds: L.LatLngBoundsExpression = [
      [-85, -180],
      [85, 180]
    ];

    const initialCenter: [number, number] = pendingFlyToRef.current
      ? [pendingFlyToRef.current.lat, pendingFlyToRef.current.lng]
      : [16.5, 79.0];
    const initialZoom = pendingFlyToRef.current ? pendingFlyToRef.current.zoom : 4;
    pendingFlyToRef.current = null;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 2.2,
      zoomSnap: 0.2,
      maxZoom: 13,
      maxBounds: singleWorldBounds,
      maxBoundsViscosity: 1.0,
      worldCopyJump: false,
      zoomControl: false,
      attributionControl: true
    });
    map.setMaxBounds(singleWorldBounds);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri · NASA EONET + Open-Meteo Slope Engine',
        zIndex: 100,
        maxZoom: 16,
        noWrap: true,
        bounds: singleWorldBounds
      }
    ).addTo(map);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      { zIndex: 150, maxZoom: 16, opacity: 0.85, noWrap: true, bounds: singleWorldBounds }
    ).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    markerLayerRef.current = layerGroup;
    mapRef.current = map;

    const invalidateTimer = setTimeout(() => map.invalidateSize({ animate: false }), 100);
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      resizeObs = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObs.observe(mapContainerRef.current);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const normLng = ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180;
      const cLat = Number(e.latlng.lat.toFixed(3));
      const cLng = Number(normLng.toFixed(3));

      setReportLat(String(cLat));
      setReportLng(String(cLng));
      setIsInspectingPoint(true);
      inspectPointSlopeStability(cLat, cLng, activeCyclonesRef.current)
        .then((res) => setPointInspection(res))
        .finally(() => setIsInspectingPoint(false));
    });

    const handleWindowResize = () => {
      map.invalidateSize({ animate: false });
    };
    window.addEventListener('resize', handleWindowResize);

    return () => {
      clearTimeout(invalidateTimer);
      window.removeEventListener('resize', handleWindowResize);
      if (resizeObs) resizeObs.disconnect();
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, [activeSection]);

  // Geostationary Infrared Cloud Overlay (zIndex 350, opacity 0.6, multiply)
  useEffect(() => {
    if (activeSection !== 'landslide-warning') return;
    const map = mapRef.current;
    if (!map || !showSatelliteClouds) return;

    const cleanup = mountGeostationaryCloudOverlay(map, {
      opacity: 0.6,
      mode: 'clouds',
      mixBlendMode: 'multiply',
      zIndex: 350
    });
    return () => {
      cleanup();
    };
  }, [activeSection, showSatelliteClouds]);

  // Render Risk Zones, EONET Incidents, Field Reports & Inspected Point
  useEffect(() => {
    if (activeSection !== 'landslide-warning') return;
    const group = markerLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (showPredictedZones) {
      corridors.forEach((cor) => {
        // Color thresholds: Emerald (<30% Nominal), Amber (30-59% Moderate Watch), Red (>=60% High/Extreme)
        const color =
          cor.hazardScorePct >= 60
            ? '#e11d48'
            : cor.hazardScorePct >= 30
            ? '#f59e0b'
            : '#10b981';

        const ringBgClass =
          cor.hazardScorePct >= 60
            ? 'bg-rose-500/40'
            : cor.hazardScorePct >= 30
            ? 'bg-amber-400/40'
            : 'bg-emerald-500/30';

        const isSelected = cor.id === selectedCorridorId;

        const ring = L.circle([cor.lat, cor.lng], {
          radius: cor.hazardScorePct >= 60 ? 115000 : 85000,
          color,
          weight: isSelected ? 2.5 : 1.5,
          fillColor: color,
          fillOpacity: cor.hazardScorePct >= 60 ? 0.2 : 0.12
        });

        const pulsingPin = L.marker([cor.lat, cor.lng], {
          icon: L.divIcon({
            className: 'chakra-landslide-pin',
            html: `<div class="relative flex items-center justify-center w-8 h-8">
              <span class="absolute w-7 h-7 rounded-full ${ringBgClass} animate-ping"></span>
              <span style="background:${color};border:${isSelected ? '3px solid #0f172a' : '2px solid #ffffff'};" class="relative w-3.5 h-3.5 rounded-full shadow-md"></span>
            </div>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16]
          })
        });

        const tooltipHtml = `<div class="font-mono text-[11px]">
          <strong>${cor.name}</strong><br/>
          6d Calibrated Prob: <b>${cor.hazardScorePct}% (${cor.tier})</b><br/>
          72h Fcst Rain: ${cor.forecast72hMm} mm · Root Soil: ${cor.rootSoilMoisturePct}%
        </div>`;

        ring.bindTooltip(tooltipHtml, { direction: 'top' });
        pulsingPin.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -6] });

        const onPinSelect = (ev: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(ev);
          setSelectedCorridorId(cor.id);
          showActionToast(
            `Hydrograph & Consensus updated: ${cor.name} (${cor.hazardScorePct}% · ${cor.tier})`
          );
        };

        ring.on('click', onPinSelect);
        pulsingPin.on('click', onPinSelect);
        group.addLayer(ring);
        group.addLayer(pulsingPin);
      });
    }

    if (showEonetMarkers) {
      eonetEvents.forEach((ev) => {
        const isOpen = ev.status === 'open';
        const infoHtml = `<div class="font-mono text-[11px]">
          <strong>${ev.title}</strong><br/>
          NASA ${ev.id} · ${isOpen ? 'OPEN' : 'CLOSED'} (${ev.dateIso.slice(0, 10)})
        </div>`;

        if (isOpen) {
          const openPin = L.marker([ev.lat, ev.lng], {
            icon: L.divIcon({
              className: 'eonet-open-landslide-pin',
              html: `<div class="relative flex items-center justify-center w-8 h-8">
                <span class="absolute w-7 h-7 rounded-full bg-rose-500/40 animate-ping"></span>
                <span style="background:#dc2626;border:2px solid #ffffff;" class="relative w-3.5 h-3.5 rounded-full shadow-md"></span>
              </div>`,
              iconSize: [32, 32],
              iconAnchor: [16, 16]
            })
          });
          openPin.bindTooltip(infoHtml, { direction: 'top', offset: [0, -6] });
          openPin.bindPopup(infoHtml);
          group.addLayer(openPin);
        } else {
          const m = L.circleMarker([ev.lat, ev.lng], {
            radius: 5,
            color: '#ffffff',
            weight: 1.5,
            fillColor: '#64748b',
            fillOpacity: 0.92
          });
          m.bindTooltip(infoHtml, { direction: 'top' });
          group.addLayer(m);
        }
      });
    }

    if (showFieldMarkers) {
      fieldReports.forEach((rep) => {
        const icon = L.divIcon({
          className: 'field-landslide-pin',
          html: `<div class="relative flex items-center justify-center w-8 h-8">
            <span class="absolute w-7 h-7 rounded-full bg-violet-500/40 animate-ping"></span>
            <span style="width:14px;height:14px;border-radius:9999px;background:#7c3aed;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);" class="relative"></span>
          </div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });
        const marker = L.marker([rep.lat, rep.lng], { icon });
        const repHtml = `<div class="font-mono text-[11px] leading-snug">
          <strong>FIELD REPORT: ${rep.title}</strong><br/>
          ${rep.blockedHighway} · Severity: ${rep.severity}<br/>
          <span>${rep.region}</span>
        </div>`;
        marker.bindTooltip(repHtml, { direction: 'top', offset: [0, -6] });
        marker.bindPopup(repHtml);
        group.addLayer(marker);
      });
    }

    if (pointInspection) {
      const pinIcon = L.divIcon({
        className: 'slope-inspect-pin',
        html: `<div class="relative flex items-center justify-center w-8 h-8">
          <span class="absolute w-7 h-7 rounded-full bg-sky-500/35 animate-ping"></span>
          <span class="relative w-3.5 h-3.5 rounded-full bg-[#0284C7] border-2 border-white shadow-md"></span>
        </div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });
      group.addLayer(
        L.marker([pointInspection.lat, pointInspection.lng], { icon: pinIcon, interactive: false })
      );
    }
  }, [
    activeSection,
    corridors,
    selectedCorridorId,
    eonetEvents,
    fieldReports,
    pointInspection,
    showPredictedZones,
    showEonetMarkers,
    showFieldMarkers
  ]);

  const selectedCorridor = useMemo(
    () => corridors.find((c) => c.id === selectedCorridorId) || corridors[0] || null,
    [corridors, selectedCorridorId]
  );

  // KPI computations
  const openEonetCount = eonetEvents.filter((e) => e.status === 'open').length;
  const closedEonetCount = eonetEvents.filter((e) => e.status === 'closed').length;
  const totalLandslideFeedCount = openEonetCount + closedEonetCount + fieldReports.length;
  const highExtremeCount = corridors.filter((c) => c.hazardScorePct >= 60).length;
  const peakCorridor = useMemo(
    () =>
      corridors.length
        ? [...corridors].sort((a, b) => b.forecast7dMm - a.forecast7dMm)[0]
        : null,
    [corridors]
  );
  const cascadingLinks = corridors.filter(isCycloneLinkedCorridor);

  // Matrix region filter counts & filtered corridors
  const regionFilterTabs: { id: CorridorRegionFilter; label: string; count: number }[] = useMemo(
    () => [
      { id: 'all', label: 'All Corridors', count: corridors.length },
      {
        id: 'western-ghats',
        label: 'Western Ghats · Maharashtra',
        count: corridors.filter((c) => matchesRegionFilter(c, 'western-ghats')).length
      },
      {
        id: 'himalayan-ne',
        label: 'Himalayan & NE',
        count: corridors.filter((c) => matchesRegionFilter(c, 'himalayan-ne')).length
      },
      {
        id: 'cyclone-linked',
        label: 'Cyclone-Linked',
        count: corridors.filter((c) => matchesRegionFilter(c, 'cyclone-linked')).length
      }
    ],
    [corridors]
  );

  const filteredCorridors = useMemo(() => {
    const query = corridorSearch.trim().toLowerCase();
    return corridors.filter((c) => {
      if (!matchesRegionFilter(c, regionFilter)) return false;
      if (!query) return true;
      const haystack = `${c.name} ${c.district} ${c.region} ${c.highwayName} ${c.lithologyLabel} ${c.highwayStatus} ${c.tier} ${c.linkedCycloneName || ''}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [corridors, regionFilter, corridorSearch]);

  const filteredArchiveRecords = useMemo(() => {
    const pool =
      archiveSourceFilter === 'benchmarks'
        ? archivePayload.benchmarks
        : archiveSourceFilter === 'eonet'
        ? archivePayload.eonetArchived
        : [...archivePayload.benchmarks, ...archivePayload.eonetArchived];

    const q = archiveSearch.trim().toLowerCase();
    return pool.filter((item) => {
      if (archiveRegionFilter !== 'all' && item.regionKey !== archiveRegionFilter) return false;
      if (!q) return true;
      const hay =
        `${item.title} ${item.stateProvince} ${item.country} ${item.region} ${item.corridor} ${item.triggerSummary} ${item.type}`.toLowerCase();
      return hay.includes(q);
    });
  }, [archivePayload, archiveSourceFilter, archiveRegionFilter, archiveSearch]);

  const handleSubmitFieldReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(reportLat);
    const lngNum = Number(reportLng);
    if (!reportTitle.trim() || Number.isNaN(latNum) || Number.isNaN(lngNum)) return;

    const payload = {
      title: reportTitle.trim(),
      region: reportRegion.trim() || 'Hill Corridor',
      blockedHighway: reportHighway.trim() || 'Mountain Highway',
      severity: reportSeverity,
      lat: latNum,
      lng: lngNum,
      description: reportDesc.trim() || 'Field landslide / slope blockage reported via CHAKRA-AI.'
    };

    const saved = saveFieldLandslide(payload);
    setFieldReports((prev) => [saved, ...prev]);
    setShowFieldMarkers(true);
    setIsReportModalOpen(false);
    setReportTitle('');
    setReportDesc('');
    showActionToast(`Pinned field landslide report: ${saved.title} (${saved.blockedHighway})`);
    if (mapRef.current) {
      mapRef.current.flyTo([saved.lat, saved.lng], 7, { duration: 0.9 });
    } else {
      pendingFlyToRef.current = { lat: saved.lat, lng: saved.lng, zoom: 7 };
    }

    await syncFieldLandslideToBackend(payload);
    loadAllLandslideData();
  };

  const handleInspectOnWarningMap = (lat: number, lng: number, corridorId?: string) => {
    if (corridorId) {
      setSelectedCorridorId(corridorId);
    }
    pendingFlyToRef.current = { lat, lng, zoom: 6.5 };
    onNavigateSection?.('landslide-warning');
  };

  const handlePresetCorridorForReport = (corridorId: string) => {
    const found = corridors.find((c) => c.id === corridorId);
    if (!found) return;
    setReportRegion(found.region);
    setReportHighway(found.highwayName);
    setReportLat(String(found.lat));
    setReportLng(String(found.lng));
  };

  const renderSourceHealthStrip = () => {
    const h = consensusSummary?.sourcesHealth;
    const sources = [
      { key: 'nasa_eonet', label: 'EONET', online: h ? Boolean(h.nasa_eonet?.online) : true },
      { key: 'open_meteo', label: 'Open-Meteo', online: h ? Boolean(h.open_meteo?.online) : true },
      { key: 'usgs_seismic', label: 'USGS Seismic', online: h ? Boolean(h.usgs_seismic?.online) : true },
      { key: 'gdacs', label: 'GDACS', online: h ? Boolean(h.gdacs?.online) : true }
    ];
    const targetIso = consensusSummary?.checkedAtIso || corridors[0]?.lastCheckIso;
    const checkLabel = getSyncLabel(targetIso);
    const staleFiltered = consensusSummary?.staleFilteredCount ?? 0;

    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {sources.map((src) => (
          <span
            key={src.key}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
              src.online
                ? 'bg-emerald-50/80 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${src.online ? 'bg-emerald-500' : 'bg-rose-500'}`} />
            <span>{src.label}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-slate-50 text-slate-600 border border-slate-200">
          <Clock className="w-2.5 h-2.5 text-[#0284C7]" />
          <span>{checkLabel}</span>
        </span>
        {staleFiltered > 0 && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-slate-100 text-slate-600 border border-slate-200">
            {staleFiltered} Stale (&gt;72h) Filtered
          </span>
        )}
      </div>
    );
  };

  const renderConsensusPill = (corridor: LandslideCorridorAssessment, compact = false) => {
    const votes = corridor.consensusVotes ?? 0;
    const total = corridor.consensusTotalSignals ?? 4;
    const prob = corridor.hazardScorePct;

    let pillCls = 'bg-slate-50 text-slate-600 border-slate-200';
    let label = 'Nominal · Dry';

    if (votes >= 3) {
      pillCls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      label = `Verified · ${votes}/${total} Signals`;
    } else if (votes === 2) {
      pillCls = 'bg-amber-50 text-amber-800 border-amber-200';
      label = `Watch · 2/${total} Signals`;
    } else if (votes === 1 && prob >= 50) {
      pillCls = 'bg-orange-50 text-orange-800 border-orange-200';
      label = `Met Trigger · 1/${total} Signals`;
    } else if (prob >= 50) {
      pillCls = 'bg-orange-50 text-orange-800 border-orange-200';
      label = `Met Trigger · ${votes}/${total} Signals`;
    }

    const checkText = formatLastCheckMinutes(corridor.lastCheckIso || consensusSummary?.checkedAtIso);

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-sans font-semibold border ${pillCls}`}
          title={
            corridor.consensusSignals?.length
              ? `Signals: ${corridor.consensusSignals.join(', ')}`
              : 'Multi-source landslide verification status'
          }
        >
          <ShieldCheck className="w-3 h-3 shrink-0" />
          <span>{label}</span>
        </span>
        {!compact && (
          <span className="text-[10px] font-mono tabular-nums text-slate-400">{checkText}</span>
        )}
      </div>
    );
  };

  // ============================================================================
  // VIEW 1B: Past Landslides Archive & In-Depth Technical Reports (landslide-archive)
  // ============================================================================
  if (activeSection === 'landslide-archive') {
    const getArchiveTypeBadge = (rec: LandslideArchiveRecord) => {
      if (!rec.isBenchmark) {
        return 'bg-slate-100 text-slate-700 border-slate-200';
      }
      if (rec.type === 'Debris Flow') {
        return 'bg-rose-50 text-rose-700 border-rose-200';
      }
      if (rec.type === 'Mudflow') {
        return 'bg-amber-50 text-amber-800 border-amber-200';
      }
      return 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]';
    };

    return (
      <div className="space-y-6 font-sans">
        {/* Clean White Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                <Archive className="w-3.5 h-3.5" />
                <span>Forensic Slope Case Studies &amp; Closed NASA EONET Archive</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                {archivePayload.totalCount} Total Archived Events
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Past Landslides Archive
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Historical Western Ghats, Himalayan, and global benchmark slope failures paired with{' '}
              <span className="font-mono tabular-nums font-semibold">
                {archivePayload.eonetArchived.length}
              </span>{' '}
              closed or aged (&gt;72h) NASA EONET landslide records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadAllLandslideData}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#0284C7] ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Archive</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection?.('landslide-warning')}
              className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Mountain className="w-4 h-4" />
              <span>1–6 Day Slope Warning</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Search location, state, highway, or trigger..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Regions' },
                  { id: 'western-ghats', label: 'Western Ghats · India' },
                  { id: 'himalayan-ne', label: 'Himalayan & NE' },
                  { id: 'global', label: 'Global' }
                ] as const
              ).map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setArchiveRegionFilter(reg.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    archiveRegionFilter === reg.id
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {reg.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
              {(
                [
                  { id: 'all', label: `All (${archivePayload.totalCount})` },
                  { id: 'benchmarks', label: `Benchmarks (${archivePayload.benchmarks.length})` },
                  { id: 'eonet', label: `Closed EONET (${archivePayload.eonetArchived.length})` }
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
        </div>

        {/* Archive Card Grid */}
        {filteredArchiveRecords.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <Archive className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-900">No archived landslides match filters</div>
            <p className="text-xs text-slate-500">
              Clear your search query or switch region tabs to view all archived slope failures.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredArchiveRecords.map((rec) => (
              <div
                key={rec.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs hover:border-[#BAE6FD] hover:shadow-md transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                      {rec.date}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-sans font-bold border ${getArchiveTypeBadge(
                          rec
                        )}`}
                      >
                        {rec.isBenchmark ? rec.type : rec.status}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 leading-snug">{rec.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{rec.stateProvince}</p>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {rec.triggerSummary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    <span>
                      {Math.abs(rec.lat).toFixed(2)}°{rec.lat >= 0 ? 'N' : 'S'},{' '}
                      {Math.abs(rec.lng).toFixed(2)}°{rec.lng >= 0 ? 'E' : 'W'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectedArchiveRecord(rec)}
                    className="text-xs font-semibold text-[#0284C7] hover:text-sky-800 hover:underline cursor-pointer"
                  >
                    Inspect Full Report →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* In-Depth Technical Report Modal / Drawer */}
        {inspectedArchiveRecord && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="In-Depth Landslide Technical Report"
          >
            <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 p-6 sm:p-7 space-y-6">
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                      {inspectedArchiveRecord.date}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getArchiveTypeBadge(
                        inspectedArchiveRecord
                      )}`}
                    >
                      {inspectedArchiveRecord.type} · {inspectedArchiveRecord.severity}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      {inspectedArchiveRecord.region}
                    </span>
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 leading-tight">
                    {inspectedArchiveRecord.title}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {inspectedArchiveRecord.stateProvince} · {inspectedArchiveRecord.corridor}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedArchiveRecord(null)}
                  aria-label="Close Full Report"
                  className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Section 1: Incident Overview & Coordinates */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <MapPin className="w-4 h-4 text-[#0284C7]" />
                  <span>1. Incident Overview &amp; Coordinates</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Coordinates</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">
                      {Math.abs(inspectedArchiveRecord.lat).toFixed(2)}°
                      {inspectedArchiveRecord.lat >= 0 ? 'N' : 'S'},{' '}
                      {Math.abs(inspectedArchiveRecord.lng).toFixed(2)}°
                      {inspectedArchiveRecord.lng >= 0 ? 'E' : 'W'}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Elevation</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">
                      {inspectedArchiveRecord.elevationM} m ASL
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Slope Angle</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">
                      ~{inspectedArchiveRecord.slopeDeg}°
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Failure Type</p>
                    <p className="mt-1 font-bold text-slate-900">{inspectedArchiveRecord.type}</p>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3 text-xs">
                  <span className="font-semibold text-slate-700">Terrain &amp; Geology Class: </span>
                  <span className="text-slate-600">{inspectedArchiveRecord.geology}</span>
                </div>
              </section>

              {/* Section 2: Hydrometeorological Trigger Profile */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <CloudRain className="w-4 h-4 text-[#0284C7]" />
                  <span>2. Hydrometeorological Trigger Profile</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">24h Trigger</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">
                      {inspectedArchiveRecord.rain24hMm != null
                        ? `${inspectedArchiveRecord.rain24hMm} mm`
                        : 'Satellite Fix'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">48h Storm</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">
                      {inspectedArchiveRecord.rain48hMm != null
                        ? `${inspectedArchiveRecord.rain48hMm} mm`
                        : 'N/A'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">5d Antecedent</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-[#0284C7]">
                      {inspectedArchiveRecord.antecedent5dMm != null
                        ? `${inspectedArchiveRecord.antecedent5dMm} mm`
                        : 'Archived'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Root Soil Sat.</p>
                    <p className="mt-1 font-mono tabular-nums font-bold text-rose-700">
                      {inspectedArchiveRecord.rootSoilSatPct != null
                        ? `${inspectedArchiveRecord.rootSoilSatPct}%`
                        : 'Archived'}
                    </p>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1">
                  <p className="text-slate-700">
                    <span className="font-semibold">Trigger Summary: </span>
                    {inspectedArchiveRecord.triggerSummary}
                  </p>
                  <p className="text-slate-600">
                    <span className="font-semibold">Seismic Overlap Check: </span>
                    {inspectedArchiveRecord.seismicOverlap}
                  </p>
                </div>
              </section>

              {/* Section 3: Impact & Casualties Summary */}
              <section className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-800">
                  <Users className="w-4 h-4 text-rose-600" />
                  <span>3. Impact &amp; Casualties Summary</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {inspectedArchiveRecord.impactSummary}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white rounded-xl border border-rose-200/60 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Households / Assets</p>
                    <p className="mt-1 font-semibold text-slate-900">
                      {inspectedArchiveRecord.householdsAffected}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-rose-200/60 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Corridor Blockage</p>
                    <p className="mt-1 font-semibold text-slate-900">
                      {inspectedArchiveRecord.corridorImpact}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-rose-200/60 p-3">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">SAR Duration</p>
                    <p className="mt-1 font-semibold text-slate-900">
                      {inspectedArchiveRecord.sarDuration}
                    </p>
                  </div>
                </div>
              </section>

              {/* Section 4: Failure Mechanism & Lesson Learned */}
              <section className="rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF]/50 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                  <BookOpen className="w-4 h-4 text-[#0284C7]" />
                  <span>4. Failure Mechanism &amp; Lesson Learned</span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <p className="font-bold text-slate-900 mb-0.5">Geotechnical Failure Mechanism</p>
                    <p className="text-slate-600 leading-relaxed">{inspectedArchiveRecord.mechanism}</p>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <p className="font-bold text-slate-900 mb-0.5">Early-Warning Gap Identified</p>
                    <p className="text-slate-600 leading-relaxed">{inspectedArchiveRecord.warningGap}</p>
                  </div>
                  <div className="bg-white rounded-xl border border-emerald-200 p-3">
                    <p className="font-bold text-emerald-800 mb-0.5">
                      Recommended CHAKRA-AI Corridor Mitigation
                    </p>
                    <p className="text-slate-700 leading-relaxed">{inspectedArchiveRecord.mitigation}</p>
                  </div>
                </div>
              </section>

              {/* Drawer Footer */}
              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const rec = inspectedArchiveRecord;
                    setInspectedArchiveRecord(null);
                    handleInspectOnWarningMap(rec.lat, rec.lng);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Inspect Coordinates on Warning Map</span>
                </button>

                {inspectedArchiveRecord.sourceUrl && (
                  <a
                    href={inspectedArchiveRecord.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                  >
                    <span>Official Source Bulletin</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW 1: 1–6 Day Slope Early Warning (landslide-warning)
  // ============================================================================
  if (activeSection === 'landslide-warning') {
    return (
      <div className="space-y-6 font-sans">
        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                Calibrated 6-Day Bayesian Slope Engine
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="font-mono tabular-nums">~9 km</span> Open-Meteo NWP +{' '}
                <span className="font-mono tabular-nums">30 m</span> SRTM DEM
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Mountain className="w-6 h-6 text-[#0284C7] shrink-0" />
              <span>Landslide Intelligence &amp; 1–6 Day Slope Early Warning</span>
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Calibrated logistic probability with Bayesian plume &amp; field updating,{' '}
              <span className="font-mono tabular-nums">3</span>-tier lead uncertainty (
              <span className="font-mono tabular-nums">±4%</span> to{' '}
              <span className="font-mono tabular-nums">±11%</span>), and{' '}
              <span className="font-mono tabular-nums">27–81 cm</span> root-zone saturation.
            </p>
            {renderSourceHealthStrip()}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadAllLandslideData}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#0284C7] ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Feed</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onNavigateSection?.('landslide-calibration');
                if (typeof window !== 'undefined') window.scrollTo(0, 0);
              }}
              className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Report Landslide / Road Blockage</span>
            </button>
          </div>
        </div>

        {/* 4 Live KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Global Landslide Feed</span>
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {totalLandslideFeedCount}
              </span>
              <span className="text-xs font-sans text-slate-500">
                (<span className="font-mono tabular-nums">{openEonetCount}</span> Open ·{' '}
                <span className="font-mono tabular-nums">{closedEonetCount}</span> Closed ·{' '}
                <span className="font-mono tabular-nums">{fieldReports.length}</span> Field)
              </span>
            </div>
            <p className="text-xs text-slate-500">NASA EONET + Geo-Tagged Reports</p>
          </div>

          <div className="bg-white border border-amber-200/90 rounded-2xl p-5 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              <span>High / Extreme Corridors (72h)</span>
              <ShieldAlert className="w-4 h-4 text-amber-600" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                {highExtremeCount}
              </span>
              <span className="text-xs font-sans text-slate-500">
                / <span className="font-mono tabular-nums">{corridors.length}</span> slopes
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Predicted Hazard Score ≥ <span className="font-mono tabular-nums">60%</span>
            </p>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Peak 7d Rain &amp; Soil Sat.</span>
              <CloudRain className="w-4 h-4 text-[#0284C7]" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold font-mono tabular-nums text-[#0284C7]">
                {peakCorridor ? `${peakCorridor.forecast7dMm} mm` : '--'}
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                · {peakCorridor ? `${peakCorridor.rootSoilMoisturePct}%` : '--'}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">{peakCorridor?.name || 'Scanning corridors...'}</p>
          </div>

          <div className="bg-white border border-[#BAE6FD] rounded-2xl p-5 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#0284C7]">
              <span>Cyclone-Induced Cascading</span>
              <Waves className="w-4 h-4 text-[#0284C7]" />
            </div>
            <div className="text-lg font-bold text-slate-900 leading-snug">
              {cascadingLinks.length > 0 ? (
                <>
                  <span className="font-mono tabular-nums">{cascadingLinks.length}</span> Cyclone-Linked Corridor
                  {cascadingLinks.length === 1 ? '' : 's'} Active
                </>
              ) : liveCyclones.length > 0 ? (
                `Monitoring ${liveCyclones[0].name}`
              ) : (
                'Monsoonal / Orographic'
              )}
            </div>
            <p className="text-xs text-slate-500 leading-snug">
              {cascadingLinks.length > 0 ? (
                cascadingLinks
                  .map((c) => (c.linkedCycloneName ? `${c.district} (${c.linkedCycloneName})` : c.district))
                  .join(' · ')
              ) : (
                <>
                  No active cyclone moisture plume within <span className="font-mono tabular-nums">1,250 km</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Interactive WebGIS Slope Stability Map */}
        <div className="w-full h-[490px] rounded-2xl overflow-hidden shadow-sm border border-slate-200/80 bg-white relative isolate z-0">
          <div ref={mapContainerRef} className="w-full h-full relative z-0 cursor-crosshair" />

          {/* Top-Left Hint / Slope Inspection Card */}
          <div className="absolute top-3.5 left-3.5 z-30 flex flex-col gap-2.5 max-w-[350px] pointer-events-none">
            <div className="pointer-events-auto bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl px-3.5 py-2 shadow-sm text-xs font-medium text-slate-700 flex items-center gap-2">
              <Crosshair className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              <span>Click any hill or land coordinate to run 1–6 day slope stability inspection</span>
            </div>

            {isInspectingPoint && (
              <div className="pointer-events-auto bg-white/95 backdrop-blur-md border border-[#BAE6FD] rounded-2xl p-3.5 shadow-md text-xs font-sans font-medium text-[#0284C7] flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Querying Open-Meteo 0–81 cm soil moisture &amp; elevation...</span>
              </div>
            )}

            {pointInspection && !isInspectingPoint && (
              <div className="pointer-events-auto bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-4 shadow-lg space-y-2.5 text-xs max-w-[360px]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-sans font-semibold text-[#0284C7] uppercase tracking-wider">
                      Slope Stability Inspector
                    </span>
                    <div className="font-sans font-semibold text-slate-900 mt-0.5">
                      <span className="font-mono tabular-nums">
                        {Math.abs(pointInspection.lat).toFixed(2)}°{pointInspection.lat >= 0 ? 'N' : 'S'},{' '}
                        {Math.abs(pointInspection.lng).toFixed(2)}°{pointInspection.lng >= 0 ? 'E' : 'W'}
                      </span>{' '}
                      · <span className="font-mono tabular-nums">{pointInspection.elevationM} m</span> (~
                      <span className="font-mono tabular-nums">{pointInspection.estimatedSlopeDeg}°</span> slope)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPointInspection(null)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Calibrated 6-Day Probability + Confidence Interval */}
                <div className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2 border border-slate-200 gap-2">
                  <span className="text-slate-600 font-medium text-[11px]">6-Day Calibrated Prob.</span>
                  <span
                    className={`font-sans font-semibold px-2.5 py-0.5 rounded-full text-[11px] border whitespace-nowrap ${getHazardBadgeClass(
                      pointInspection.hazardScorePct
                    )}`}
                  >
                    <span className="font-mono tabular-nums font-bold">
                      {pointInspection.hazardScorePct}% ± {pointInspection.uncertaintyPct}%
                    </span>{' '}
                    · {pointInspection.tier}
                  </span>
                </div>

                {/* 3-Tier Lead-Time Horizon Breakdown */}
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {pointInspection.horizons.map((h) => (
                    <div
                      key={h.windowLabel}
                      className="bg-[#F8FAFC] border border-slate-200 rounded-lg px-2 py-1.5 text-center"
                    >
                      <span className="block text-[10px] text-slate-500 font-medium">{h.windowLabel}</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {h.probabilityPct}% <span className="text-slate-400 font-normal">±{h.uncertaintyPct}%</span>
                      </strong>
                    </div>
                  ))}
                </div>

                {/* Top Contributing Drivers */}
                <div className="space-y-1">
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-500 block">
                    Top Contributing Drivers
                  </span>
                  <ul className="space-y-1">
                    {pointInspection.topDrivers.map((drv, i) => (
                      <li key={drv} className="flex items-center gap-1.5 text-[11px] font-sans text-slate-600">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            i === 0 ? 'bg-[#0284C7]' : i === 1 ? 'bg-amber-500' : 'bg-slate-400'
                          }`}
                        />
                        <span>{drv}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block text-[10px] font-medium">R_1d / R_5d</span>
                    <strong className="font-mono tabular-nums text-slate-900">
                      {pointInspection.r1dMm}/{pointInspection.antecedent5dMm} mm
                    </strong>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block text-[10px] font-medium">Peak Rate</span>
                    <strong className="font-mono tabular-nums text-[#0284C7]">
                      {pointInspection.peakIntensityMmHr} mm/h
                    </strong>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block text-[10px] font-medium">27–81cm Sat.</span>
                    <strong className="font-mono tabular-nums text-amber-700">
                      {pointInspection.soil27to81Pct}%
                    </strong>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-1 text-[10px] font-sans text-slate-500">
                  <span>{pointInspection.metadata.spatialResolution}</span>
                  <span className="font-mono tabular-nums">{pointInspection.metadata.syncedUtc}</span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom-Left Field Reports Empty Hint Badge */}
          {showFieldMarkers && fieldReports.length === 0 && (
            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              className="absolute bottom-3.5 left-3.5 z-30 bg-white/95 backdrop-blur-md border border-violet-200 hover:border-violet-300 text-violet-800 rounded-xl px-3 py-1.5 shadow-sm text-[11px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0" />
              <span>0 Field Reports logged yet — click &lsquo;+ Report Landslide / Road Blockage&rsquo; to add one</span>
            </button>
          )}

          {/* Top-Right Floating Map Layer Toggles */}
          <div className="absolute top-3.5 right-3.5 z-30 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-2 shadow-sm flex flex-col gap-1 text-xs">
            <div className="px-2 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Layers className="w-3 h-3 text-[#0284C7]" />
              <span>Map Layers</span>
            </div>
            {[
              { label: '1–6d Risk Zones', active: showPredictedZones, toggle: () => setShowPredictedZones((v) => !v) },
              { label: 'NASA EONET Incidents', active: showEonetMarkers, toggle: () => setShowEonetMarkers((v) => !v) },
              {
                label: 'Field Reports',
                active: showFieldMarkers,
                toggle: () =>
                  setShowFieldMarkers((v) => {
                    const next = !v;
                    if (next && fieldReports.length === 0) {
                      showActionToast(
                        "0 Field Reports logged yet — click '+ Report Landslide / Road Blockage' to add one"
                      );
                    }
                    return next;
                  })
              },
              { label: 'Satellite Clouds', active: showSatelliteClouds, toggle: () => setShowSatelliteClouds((v) => !v) }
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={item.active}
                onClick={item.toggle}
                className={`px-3 py-1.5 rounded-xl font-medium text-left transition-all cursor-pointer border flex items-center justify-between gap-2 ${
                  item.active
                    ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                    : 'bg-white text-slate-600 border-transparent hover:bg-slate-50'
                }`}
              >
                <span>{item.label}</span>
                {item.active && <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7] shrink-0" />}
              </button>
            ))}
          </div>
        </div>

        {/* 12-Day Antecedent & Forecast Rainfall vs. Root Soil Saturation (27–81 cm) Hydrograph */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                12-Day Antecedent &amp; Forecast Rainfall vs. Root Soil Saturation (27–81 cm)
              </h2>
              <p className="text-xs text-slate-500">
                Comparing daily cumulative rain (mm) against deep root-zone saturation (%) and the{' '}
                <span className="font-mono tabular-nums">72%</span> Slope Failure Threshold
              </p>
              {selectedCorridor && (
                <div className="mt-1.5">{renderConsensusPill(selectedCorridor)}</div>
              )}
            </div>

            <select
              value={selectedCorridor?.id || ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedCorridorId(nextId);
                const cor = corridors.find((item) => item.id === nextId);
                if (cor && mapRef.current) {
                  mapRef.current.flyTo([cor.lat, cor.lng], 6, { duration: 0.7 });
                }
              }}
              className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.hazardScorePct}% ± {c.uncertaintyPct}%)
                </option>
              ))}
            </select>
          </div>

          <div className="h-[300px] w-full">
            {selectedCorridor && selectedCorridor.dailySeries && selectedCorridor.dailySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={selectedCorridor.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#0284C7' }}
                    label={{ value: 'Rain (mm)', angle: -90, position: 'insideLeft', style: { fontSize: 11, fill: '#0284C7' } }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#d97706' }}
                    label={{ value: 'Soil Sat. (%)', angle: 90, position: 'insideRight', style: { fontSize: 11, fill: '#d97706' } }}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="rainMm" name="Daily Rainfall (mm)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="soilSaturationPct"
                    name="Root Soil Moisture (%)"
                    stroke="#d97706"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                  <ReferenceLine
                    yAxisId="right"
                    y={72}
                    stroke="#e11d48"
                    strokeDasharray="6 4"
                    label={{ value: 'Slope Failure Threshold (72%)', fill: '#e11d48', fontSize: 10, position: 'top' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs font-sans text-slate-400">
                Loading 12-day hydrograph series...
              </div>
            )}
          </div>
        </div>

        {/* Field Landslide / Road Blockage Quick Modal */}
        {isReportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm">
            <form
              onSubmit={handleSubmitFieldReport}
              className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 text-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[#0284C7]" />
                  <h3 className="font-extrabold text-base">Report Landslide / Road Blockage</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Incident Title / Location</label>
                  <input
                    type="text"
                    required
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    placeholder="e.g., Mudslide near Churam Hairpin Bend 7"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Region / District</label>
                    <input
                      type="text"
                      value={reportRegion}
                      onChange={(e) => setReportRegion(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Blocked Highway</label>
                    <input
                      type="text"
                      value={reportHighway}
                      onChange={(e) => setReportHighway(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Latitude</label>
                    <input
                      type="text"
                      value={reportLat}
                      onChange={(e) => setReportLat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Longitude</label>
                    <input
                      type="text"
                      value={reportLng}
                      onChange={(e) => setReportLng(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Severity</label>
                    <select
                      value={reportSeverity}
                      onChange={(e) => setReportSeverity(e.target.value as 'Moderate' | 'High' | 'Extreme')}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                    >
                      <option value="Moderate">Moderate</option>
                      <option value="High">High</option>
                      <option value="Extreme">Extreme</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Field Description</label>
                  <textarea
                    rows={2}
                    value={reportDesc}
                    onChange={(e) => setReportDesc(e.target.value)}
                    placeholder="Debris flow extent, traffic status, or culvert failure details..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsReportModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                >
                  Pin Incident on Live Map
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: Ghat Highway Blockage Matrix (landslide-matrix)
  // ============================================================================
  if (activeSection === 'landslide-matrix') {
    return (
      <div className="space-y-6 font-sans">
        {/* Standalone Page Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                Hill Corridor Prioritization
              </span>
              {corridors[0]?.metadata && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-slate-50 text-slate-600 border border-slate-200 flex items-center gap-1.5">
                  <Database className="w-3 h-3 text-[#0284C7]" />
                  <span>{corridors[0].metadata.spatialResolution}</span>
                </span>
              )}
              {corridors[0]?.metadata && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Synced <span className="font-mono tabular-nums">{corridors[0].metadata.syncedUtc}</span>
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Navigation className="w-6 h-6 text-[#0284C7] shrink-0" />
              <span>Hill District &amp; Ghat Highway Blockage Matrix</span>
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Calibrated 1–6 day slope stability matrix across ghat highways, Himalayan gorges, and cyclone moisture corridors. Select any corridor to inspect its hydrograph and live slope zone.
            </p>
            {renderSourceHealthStrip()}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadAllLandslideData}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#0284C7] ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Matrix</span>
            </button>
          </div>
        </div>

        {/* Region Filter Tabs & Corridor Search */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Region Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Corridor Region Filters">
              {regionFilterTabs.map((tab) => {
                const active = regionFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRegionFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2 cursor-pointer ${
                      active
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] ${
                        active
                          ? 'bg-white text-[#0284C7] border border-[#BAE6FD]'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Corridor Search */}
            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={corridorSearch}
                onChange={(e) => setCorridorSearch(e.target.value)}
                placeholder="Search corridor, highway, district, status..."
                aria-label="Search landslide corridors"
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-[#0284C7] text-xs text-slate-800 placeholder:text-slate-400"
              />
              {corridorSearch && (
                <button
                  type="button"
                  onClick={() => setCorridorSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Full Matrix Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs font-sans">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Corridor &amp; Terrain Prior</th>
                  <th className="py-3 px-3.5">Hydrology &amp; Soil Sat.</th>
                  <th className="py-3 px-3.5">Calibrated 6-Day Prob ±%</th>
                  <th className="py-3 px-3.5">Top Contributing Drivers</th>
                  <th className="py-3 px-3.5">Highway Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCorridors.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-4 text-center text-slate-500">
                      <div className="max-w-md mx-auto space-y-2">
                        <p className="text-sm font-semibold text-slate-700">
                          {regionFilter === 'cyclone-linked' && !corridorSearch
                            ? 'No cyclone-linked moisture plumes currently intersect monitored hill corridors.'
                            : 'No corridors match the active region filter and search query.'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {regionFilter === 'cyclone-linked' && !corridorSearch
                            ? 'Bayesian plume linking activates automatically when a live tropical cyclone tracks within 1,250 km.'
                            : 'Try clearing the search query or switching back to All Corridors.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setRegionFilter('all');
                            setCorridorSearch('');
                          }}
                          className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] text-xs font-semibold cursor-pointer hover:bg-sky-100/70"
                        >
                          Reset Filters
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredCorridors.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCorridorId(c.id)}
                      className={`cursor-pointer transition-colors align-top ${
                        c.id === selectedCorridor?.id ? 'bg-[#F0F9FF]/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      {/* Column 1: Corridor & Terrain Prior */}
                      <td className="py-3.5 px-4 min-w-[240px]">
                        <div className="text-sm font-semibold text-slate-900 leading-snug">{c.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{c.highwayName}</div>
                        <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>
                            <span className="font-mono tabular-nums">~{c.estimatedSlopeDeg}°</span> slope ·{' '}
                            <span className="font-mono tabular-nums">{c.elevationM} m</span> ·{' '}
                            <span className="font-mono tabular-nums">{c.terrainPriorPct}%</span> prior
                          </span>
                          {c.linkedCycloneName && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-[10px]">
                              Plume: {c.linkedCycloneName} (LR{' '}
                              <span className="font-mono tabular-nums">×{c.bayesianLikelihoodRatio}</span>)
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          {c.district} · {c.lithologyLabel}
                        </div>
                      </td>

                      {/* Column 2: Hydrology & Soil Sat. */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-xs text-slate-900 font-semibold">
                          R_5d {c.antecedent5dMm} mm · R_3d{' '}
                          <span className="text-[#0284C7] font-bold">{c.forecast72hMm} mm</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Peak{' '}
                          <span className="font-mono tabular-nums font-medium text-slate-700">
                            {c.peakIntensityMmHr} mm/h
                          </span>{' '}
                          · Soil{' '}
                          <span className="font-mono tabular-nums font-semibold text-amber-700">
                            {c.rootSoilMoisturePct}%
                          </span>
                        </div>
                      </td>

                      {/* Column 3: Calibrated 6-Day Prob */}
                      <td className="py-3.5 px-3.5 min-w-[215px]">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${getHazardBadgeClass(
                            c.hazardScorePct
                          )}`}
                        >
                          <span className="font-mono tabular-nums font-bold">
                            {c.hazardScorePct}% ± {c.uncertaintyPct}%
                          </span>
                          <span className="mx-1">·</span>
                          <span>{c.tier}</span>
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1.5">
                          {c.horizons.map((h, hIdx) => (
                            <React.Fragment key={h.windowLabel}>
                              {hIdx > 0 && <span className="mx-1.5 text-slate-300">·</span>}
                              <span>{h.windowLabel.replace('Days ', 'D')}: </span>
                              <span className="font-mono tabular-nums font-medium text-slate-700">
                                {h.probabilityPct}%
                              </span>
                            </React.Fragment>
                          ))}
                        </div>
                        <div className="mt-2">{renderConsensusPill(c)}</div>
                      </td>

                      {/* Column 4: Top Contributing Drivers */}
                      <td className="py-3.5 px-3.5 min-w-[225px]">
                        <ul className="space-y-1">
                          {c.topDrivers.slice(0, 3).map((drv, dIdx) => (
                            <li key={drv} className="flex items-center gap-2 text-xs text-slate-600">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  dIdx === 0
                                    ? 'bg-[#0284C7]'
                                    : dIdx === 1
                                    ? 'bg-amber-500'
                                    : 'bg-slate-400'
                                }`}
                              />
                              <span>{drv}</span>
                            </li>
                          ))}
                        </ul>
                      </td>

                      {/* Column 5: Highway Status + Quick Map/Hydrograph Action */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-2">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${
                              c.highwayStatus === 'Blockage Imminent'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : c.highwayStatus === 'Convoy Caution'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {c.highwayStatus}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleInspectOnWarningMap(c.lat, c.lng, c.id);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                          >
                            <span>Inspect Map &amp; Hydrograph</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mandatory Operational Safety & Scope Notice */}
        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-5 py-3.5 flex items-start gap-3 text-xs text-amber-950">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Operational Scope Notice:</strong> CHAKRA-AI provides 1–6 day regional screening and corridor prioritization; it cannot guarantee exact slope-failure dates and does not replace official GSI BHUSANKET, IMD, or NDMA/SDMA emergency warnings.
          </p>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: Calibration & Field Reports / Field Incident Reports
  // ============================================================================
  const calibrationPageTitle = isScientist
    ? 'Model Calibration & Field Incident Reporting Console'
    : 'Field Incident & Rockfall / Road Blockage Console';

  const calibrationPageSubtitle = isScientist
    ? 'Out-of-sample reliability benchmarks (Calibrated Logistic Regression vs. XGBoost Ensemble) paired with geo-tagged rockfall and highway blockage telemetry.'
    : 'Operational NDRF/SDMA field incident intake for highway blockages, rockfalls, and pre-landslide slope fractures synced to corridor risk assessment.';

  return (
    <div className="space-y-6 font-sans">
      {/* Standalone Page Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-semibold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
              {isScientist
                ? 'Probabilistic Calibration & Ground Truth'
                : 'NDRF / SDMA Field Incident Telemetry'}
            </span>
            {isScientist && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                Brier <span className="font-mono tabular-nums">0.084</span> · ECE{' '}
                <span className="font-mono tabular-nums">0.021</span>
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Activity className="w-6 h-6 text-[#0284C7] shrink-0" />
            <span>{calibrationPageTitle}</span>
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">{calibrationPageSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadAllLandslideData}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#0284C7] ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isScientist ? 'Refresh Benchmarks' : 'Refresh Reports'}</span>
          </button>
        </div>
      </div>

      {/* Role-Based Layout: Two Columns (IMD Scientist) vs Full-Width Field Reporting (NDRF / Observer) */}
      <div className={isScientist ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start' : 'w-full'}>
        {/* Left / Top Column (IMD Scientist ONLY): Model Calibration & Validation Metrics */}
        {isScientist && (
          <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 text-[#0284C7]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Model Calibration &amp; Validation Metrics
                </h2>
                <p className="text-xs text-slate-500">
                  Calibrated Logistic Regression vs. XGBoost Ensemble (Chronological &amp; Cross-Basin Holdout)
                </p>
              </div>
            </div>

            {validationMetrics && (
              <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-slate-600 text-[11px] font-medium">
                Updated <span className="font-mono tabular-nums">{validationMetrics.updated_utc}</span>
              </span>
            )}
          </div>

          {validationMetrics ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 bg-slate-50/80 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                <span className="font-medium text-slate-700">{validationMetrics.validation_split}</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    validationMetrics.isBackendLive || consensusSummary
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {validationMetrics.isBackendLive || consensusSummary
                    ? 'FastAPI Live · 2021–2024 Holdout'
                    : validationMetrics.source}
                </span>
              </div>

              {/* Model Comparison Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {validationMetrics.models.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      m.id === 'logistic_platt'
                        ? 'bg-[#F0F9FF]/50 border-[#BAE6FD]'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">{m.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{m.role}</div>
                      </div>
                      {m.id === 'logistic_platt' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-[#0284C7] border border-[#BAE6FD] shrink-0">
                          Production
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                        <span className="block text-[10px] font-medium text-slate-500 uppercase">Brier</span>
                        <strong className="font-mono tabular-nums text-slate-900">
                          {m.brier_score.toFixed(3)}
                        </strong>
                      </div>
                      <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                        <span className="block text-[10px] font-medium text-slate-500 uppercase">PR-AUC</span>
                        <strong className="font-mono tabular-nums text-[#0284C7]">
                          {m.pr_auc.toFixed(2)}
                        </strong>
                      </div>
                      <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                        <span className="block text-[10px] font-medium text-slate-500 uppercase">ROC-AUC</span>
                        <strong className="font-mono tabular-nums text-emerald-700">
                          {m.roc_auc.toFixed(2)}
                        </strong>
                      </div>
                      <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                        <span className="block text-[10px] font-medium text-slate-500 uppercase">ECE</span>
                        <strong className="font-mono tabular-nums text-slate-900">
                          {m.calibration_ece.toFixed(3)}
                        </strong>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-200/70">
                      <span>Dry-Day False Alarm Rate</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        {(m.dry_day_false_alarm_rate * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Calibration Reliability Bins */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Calibration Reliability Bins (Predicted Probability vs. Observed Empirical Frequency)
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#0284C7]" /> Predicted
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-600" /> Observed
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                  {validationMetrics.reliability_bins.map((b) => {
                    const diff = b.observed_pct - b.predicted_pct;
                    return (
                      <div key={b.bin} className="bg-white rounded-xl p-3 border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono tabular-nums font-bold text-slate-700">
                            {b.bin}
                          </span>
                          <span className="text-[10px] font-mono tabular-nums text-slate-400">
                            {diff >= 0 ? `+${diff}` : diff}%
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-500">Pred</span>
                              <strong className="font-mono tabular-nums text-[#0284C7]">{b.predicted_pct}%</strong>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-0.5">
                              <div
                                className="h-full bg-[#0284C7] rounded-full"
                                style={{ width: `${Math.min(100, b.predicted_pct)}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-500">Obs</span>
                              <strong className="font-mono tabular-nums text-emerald-700">{b.observed_pct}%</strong>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-0.5">
                              <div
                                className="h-full bg-emerald-600 rounded-full"
                                style={{ width: `${Math.min(100, b.observed_pct)}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                Loading calibration &amp; validation benchmarks...
              </div>
            )}
          </section>
        )}

        {/* Right / Full-Width Column: Field Incident & Rockfall/Blockage Reporting Console */}
        <section
          className={`${
            isScientist ? 'lg:col-span-5' : 'w-full'
          } bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-5`}
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-200 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 text-violet-700" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Field Incident &amp; Rockfall/Blockage Reporting Console
                </h2>
                <p className="text-xs text-slate-500">
                  Submit road blockage or slope crack observations to update live Bayesian priors
                </p>
              </div>
            </div>

            <span className="px-2.5 py-1 rounded-full bg-violet-50 border border-violet-200 text-violet-700 text-[11px] font-mono tabular-nums font-semibold shrink-0">
              {fieldReports.length} Reports
            </span>
          </div>

          {/* Inline Field Observation Form */}
          <form onSubmit={handleSubmitFieldReport} className="space-y-3 text-xs bg-slate-50/70 border border-slate-200 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                New Slope Crack / Road Blockage Observation
              </span>
              <select
                defaultValue=""
                onChange={(e) => handlePresetCorridorForReport(e.target.value)}
                aria-label="Prefill coordinates from corridor"
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] text-slate-600 cursor-pointer max-w-[175px]"
              >
                <option value="" disabled>
                  Prefill corridor coords...
                </option>
                {corridors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Incident Title / Location</label>
              <input
                type="text"
                required
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="e.g., Tension crack & boulder fall near Tamhini Bend 4"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-[#0284C7]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Region / District</label>
                <input
                  type="text"
                  value={reportRegion}
                  onChange={(e) => setReportRegion(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Affected Highway</label>
                <input
                  type="text"
                  value={reportHighway}
                  onChange={(e) => setReportHighway(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Latitude</label>
                <input
                  type="text"
                  value={reportLat}
                  onChange={(e) => setReportLat(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Longitude</label>
                <input
                  type="text"
                  value={reportLng}
                  onChange={(e) => setReportLng(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Severity</label>
                <select
                  value={reportSeverity}
                  onChange={(e) => setReportSeverity(e.target.value as 'Moderate' | 'High' | 'Extreme')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="Moderate">Moderate</option>
                  <option value="High">High</option>
                  <option value="Extreme">Extreme</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Observation Details</label>
              <textarea
                rows={2}
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                placeholder="Debris flow extent, lane blockage status, culvert seepage, or slope crack width..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-2xs transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit Field Observation &amp; Pin on Map</span>
            </button>
          </form>

          {/* Live Geo-Tagged Field Reports List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <span>Live Geo-Tagged Field Reports</span>
              <span className="font-mono tabular-nums text-slate-400">Local + Telemetry Store</span>
            </div>

            {fieldReports.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center space-y-1.5">
                <CheckCircle2 className="w-5 h-5 text-slate-400 mx-auto" />
                <div className="text-xs font-semibold text-slate-700">No field observations logged yet</div>
                <p className="text-[11px] text-slate-500">
                  Submit a road blockage, rockfall, or slope crack above to pin it onto the live WebGIS map and update corridor likelihoods.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {fieldReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5 hover:border-[#BAE6FD] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 leading-snug">{rep.title}</div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${getSeverityBadgeClass(
                          rep.severity
                        )}`}
                      >
                        {rep.severity}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 font-medium">
                      {rep.blockedHighway} · <span className="text-slate-500">{rep.region}</span>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-relaxed">{rep.description}</p>

                    <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
                      <span>
                        {Math.abs(rep.lat).toFixed(2)}°{rep.lat >= 0 ? 'N' : 'S'},{' '}
                        {Math.abs(rep.lng).toFixed(2)}°{rep.lng >= 0 ? 'E' : 'W'} · {rep.dateIso.slice(0, 16).replace('T', ' ')}Z
                      </span>
                      <button
                        type="button"
                        onClick={() => handleInspectOnWarningMap(rep.lat, rep.lng)}
                        className="font-sans font-semibold text-[#0284C7] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>View on Map</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
