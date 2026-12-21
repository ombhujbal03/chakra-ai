import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CycloneData, GlobalBasinId, TrackMilestone } from '../types/cyclone';
import { BASINS_CONFIG } from '../data/globalBasins';
import { DynamicStormMetrics, TrackVectorShift } from '../hooks/useRealtimeStormMetrics';
import { CycloneWindCanvas } from './CycloneWindCanvas';
import { LivePointWeatherCard } from './LivePointWeatherCard';
import {
  fetchLivePointWeather,
  LivePointForecast,
  NWP_MODELS,
  NwpModelId
} from '../services/liveWeatherApi';
import { mountGeostationaryCloudOverlay } from '../services/geostationaryClouds';
import L from 'leaflet';
import {
  Ruler,
  RotateCcw,
  Wind,
  CloudRain,
  Thermometer,
  Waves,
  Gauge,
  Play,
  Pause,
  Crosshair,
  Globe,
  Cloud,
  Sparkles,
  Lock,
  Unlock,
  GitBranch
} from 'lucide-react';

export type WeatherMapLayer = 'clouds' | 'cloud_ir' | 'wind' | 'rain' | 'temp' | 'waves' | 'pressure';

const WORLD_COPY_OFFSETS = [0] as const;
const SINGLE_WORLD_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180]
];

interface LayerLegendConfig {
  id: WeatherMapLayer;
  label: string;
  unit: string;
  gradient: string;
  ticks: string[];
}

const LAYER_CONFIGS: LayerLegendConfig[] = [
  {
    id: 'clouds',
    label: 'Global Clouds',
    unit: '%',
    gradient: 'linear-gradient(to right, #e2e8f0, #cbd5e1, #94a3b8, #f8fafc, #ffffff)',
    ticks: ['0', '25', '50', '75', '100%']
  },
  {
    id: 'cloud_ir',
    label: 'Cloud-Top IR',
    unit: '°C',
    gradient: 'linear-gradient(to right, #0ea5e9, #38bdf8, #fde047, #f97316, #dc2626)',
    ticks: ['+15', '-10', '-35', '-60', '-85°C']
  },
  {
    id: 'wind',
    label: 'Wind',
    unit: 'kt',
    gradient: 'linear-gradient(to right, #38bdf8, #0284c7, #f59e0b, #ef4444, #9333ea)',
    ticks: ['15', '34', '50', '64', '120+']
  },
  {
    id: 'rain',
    label: 'Precipitation',
    unit: 'mm/h',
    gradient: 'linear-gradient(to right, #bae6fd, #38bdf8, #2563eb, #7c3aed, #db2777)',
    ticks: ['0.5', '4', '15', '35', '75+']
  },
  {
    id: 'temp',
    label: 'Temp / SST',
    unit: '°C',
    gradient: 'linear-gradient(to right, #38bdf8, #34d399, #fbbf24, #f97316, #e11d48)',
    ticks: ['20', '24', '27', '30', '33+']
  },
  {
    id: 'waves',
    label: 'Waves & Swell',
    unit: 'm',
    gradient: 'linear-gradient(to right, #e0f2fe, #38bdf8, #0284c7, #1d4ed8, #4c1d95)',
    ticks: ['1', '3', '6', '9', '12+']
  },
  {
    id: 'pressure',
    label: 'Pressure',
    unit: 'hPa',
    gradient: 'linear-gradient(to right, #e11d48, #f97316, #f59e0b, #38bdf8, #0284c7)',
    ticks: ['930', '960', '985', '1002', '1014']
  }
];

interface GISMapProps {
  storm: CycloneData | null;
  allLiveCyclones?: CycloneData[];
  selectedBasinFilter?: GlobalBasinId | 'all';
  onSelectStorm?: (stormId: string) => void;
  vectorShift?: TrackVectorShift;
  dynamicMetrics?: DynamicStormMetrics;
  selectedTimestamp?: string | null;
  hoveredTimestamp?: string | null;
  onSelectTimestamp?: (timestamp: string) => void;
  selectedBracketCode?: string | null;
  isDarkMode?: boolean;
  heightClass?: string;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const GISMap: React.FC<GISMapProps> = ({
  storm,
  allLiveCyclones = [],
  selectedBasinFilter = 'all',
  onSelectStorm,
  vectorShift,
  dynamicMetrics,
  selectedTimestamp = null,
  hoveredTimestamp = null,
  onSelectTimestamp,
  selectedBracketCode = null,
  heightClass = 'h-[540px]'
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);
  const refTileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const prevViewKeyRef = useRef<string>('');
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);

  // Default to gap-free geostationary infrared clouds (mix-blend-screen)
  const [activeLayer, setActiveLayer] = useState<WeatherMapLayer>('clouds');
  const [activeModel, setActiveModel] = useState<NwpModelId>('ecmwf');

  const [forecastHourOffset, setForecastHourOffset] = useState<number>(0);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState<boolean>(false);

  const [measureModeActive, setMeasureModeActive] = useState<boolean>(false);
  const measureModeActiveRef = useRef<boolean>(false);
  const [isMapPanLocked, setIsMapPanLocked] = useState<boolean>(false);
  const [showEnsembleTracks, setShowEnsembleTracks] = useState<boolean>(false);
  const [measurePoints, setMeasurePoints] = useState<L.LatLng[]>([]);
  const [measuredDistanceKm, setMeasuredDistanceKm] = useState<number | null>(null);

  const [pickedPoint, setPickedPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [pointForecast, setPointForecast] = useState<LivePointForecast | null>(null);
  const [isLoadingPoint, setIsLoadingPoint] = useState<boolean>(false);

  useEffect(() => {
    measureModeActiveRef.current = measureModeActive;
  }, [measureModeActive]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (isMapPanLocked) {
      map.dragging.disable();
    } else {
      map.dragging.enable();
    }
  }, [isMapPanLocked]);

  useEffect(() => {
    setForecastHourOffset(0);
    setIsPlayingTimeline(false);
    setPickedPoint(null);
    setPointForecast(null);
  }, [storm?.id]);

  useEffect(() => {
    if (!pickedPoint) return;
    let cancelled = false;
    setIsLoadingPoint(true);
    fetchLivePointWeather(pickedPoint.lat, pickedPoint.lng, activeModel)
      .then((res) => {
        if (!cancelled) setPointForecast(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPoint(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pickedPoint, activeModel]);

  useEffect(() => {
    if (!isPlayingTimeline) return;
    const interval = setInterval(() => {
      setForecastHourOffset((prev) => (prev + 1 > 72 ? 0 : prev + 1));
    }, 180);
    return () => clearInterval(interval);
  }, [isPlayingTimeline]);

  const latDelta = vectorShift?.latDeltaDeg || 0;
  const lngDelta = vectorShift?.lngDeltaDeg || 0;
  const intensityDelta = vectorShift?.intensityDeltaKt || 0;

  const shiftedTrack: TrackMilestone[] = useMemo(() => {
    if (!storm) return [];
    return storm.track.map((m) => {
      if (m.type === 'past') return m;
      return {
        ...m,
        lat: Number((m.lat + latDelta).toFixed(2)),
        lng: Number((m.lng + lngDelta).toFixed(2)),
        windSpeedKt:
          m.type === 'forecast'
            ? Math.max(25, m.windSpeedKt + intensityDelta)
            : dynamicMetrics?.peakSustainedWindKt || m.windSpeedKt,
        centralPressureHpa:
          m.type === 'current'
            ? dynamicMetrics?.centralPressureHpa || m.centralPressureHpa
            : Math.max(880, m.centralPressureHpa - Math.round(intensityDelta * 0.65))
      };
    });
  }, [storm, latDelta, lngDelta, intensityDelta, dynamicMetrics?.peakSustainedWindKt, dynamicMetrics?.centralPressureHpa]);

  // Single unified vortexOrigin: [lat, lng] defaulting to latest observed track coordinate (lastTrackPoint),
  // plus Shift Track offsets and Now -> +72h timeline interpolation
  const currentFix = useMemo(() => {
    if (!storm) return null;
    const observedPts = shiftedTrack.filter((m) => m.type === 'current' || m.type === 'past');
    const lastTrackPoint = observedPts.length > 0 ? observedPts[observedPts.length - 1] : null;
    const originLat = Number((lastTrackPoint ? lastTrackPoint.lat : storm.centreCoords.lat + latDelta).toFixed(2));
    const originLng = Number((lastTrackPoint ? lastTrackPoint.lng : storm.centreCoords.lng + lngDelta).toFixed(2));

    const baseFix = {
      vortexOrigin: [originLat, originLng] as [number, number],
      lat: originLat,
      lng: originLng,
      windKt: dynamicMetrics?.peakSustainedWindKt || lastTrackPoint?.windSpeedKt || storm.maxSustainedWindKt,
      pressureHpa:
        dynamicMetrics?.centralPressureHpa || lastTrackPoint?.centralPressureHpa || storm.centralPressureHpa,
      timeLabel: 'Now (Live)'
    };

    if (forecastHourOffset <= 0) {
      return baseFix;
    }

    const forecastPts = shiftedTrack.filter((m) => m.type === 'forecast');
    const forwardChain = [
      baseFix,
      ...forecastPts.map((m) => ({
        vortexOrigin: [m.lat, m.lng] as [number, number],
        lat: m.lat,
        lng: m.lng,
        windKt: m.windSpeedKt,
        pressureHpa: m.centralPressureHpa,
        timeLabel: `+${forecastHourOffset}h`
      }))
    ];

    if (forwardChain.length <= 1) {
      return { ...baseFix, timeLabel: `+${forecastHourOffset}h` };
    }

    const ratio = Math.max(0, Math.min(1, forecastHourOffset / 72));
    const exactPos = ratio * (forwardChain.length - 1);
    const idxA = Math.floor(exactPos);
    const idxB = Math.min(forwardChain.length - 1, idxA + 1);
    const t = exactPos - idxA;

    const a = forwardChain[idxA];
    const b = forwardChain[idxB];
    const iLat = Number((a.lat + (b.lat - a.lat) * t).toFixed(2));
    const iLng = Number((a.lng + (b.lng - a.lng) * t).toFixed(2));

    return {
      vortexOrigin: [iLat, iLng] as [number, number],
      lat: iLat,
      lng: iLng,
      windKt: Math.round(a.windKt + (b.windKt - a.windKt) * t),
      pressureHpa: Math.round(a.pressureHpa + (b.pressureHpa - a.pressureHpa) * t),
      timeLabel: `+${forecastHourOffset}h`
    };
  }, [storm, shiftedTrack, forecastHourOffset, latDelta, lngDelta, dynamicMetrics]);

  const activeScrubbedEye = currentFix;

  const selectedBracket = useMemo(
    () =>
      storm && selectedBracketCode
        ? (storm.classificationBrackets || []).find((b) => b.code === selectedBracketCode) || null
        : null,
    [storm, selectedBracketCode]
  );

  const formatCoords = (lat: number, lng: number): string => {
    const latStr = `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}`;
    const lngStr = `${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`;
    return `${latStr}, ${lngStr}`;
  };

  // Initialize Leaflet Map with Keyless Esri World Light Gray Canvas + Seamless Global Wrapping
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialCenter: [number, number] = storm
      ? [storm.centreCoords.lat, storm.centreCoords.lng]
      : [10, 75];
    const initialZoom = storm ? 5 : 2.5;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 2.2,
      zoomSnap: 0.2,
      maxZoom: 18,
      maxBounds: SINGLE_WORLD_BOUNDS,
      maxBoundsViscosity: 1.0,
      worldCopyJump: false,
      zoomControl: false,
      attributionControl: true
    });
    map.setMaxBounds(SINGLE_WORLD_BOUNDS);

    baseTileLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; RainViewer / IEM Global IR + Open-Meteo',
        zIndex: 100,
        maxZoom: 18,
        opacity: 1,
        noWrap: true,
        bounds: SINGLE_WORLD_BOUNDS
      }
    ).addTo(map);

    refTileLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        zIndex: 150,
        maxZoom: 18,
        opacity: 0.65,
        noWrap: true,
        bounds: SINGLE_WORLD_BOUNDS
      }
    ).addTo(map);

    const ensemblePane = map.getPane('ensembleOverlayPane') || map.createPane('ensembleOverlayPane');
    ensemblePane.style.zIndex = '650';

    const eyePane = map.getPane('cycloneEyePane') || map.createPane('cycloneEyePane');
    eyePane.style.zIndex = '665';

    const layerGroup = L.layerGroup().addTo(map);
    layerGroupRef.current = layerGroup;
    mapInstanceRef.current = map;
    setMapInstance(map);

    // Ensure Leaflet fills wide landscape containers cleanly on mount & resize
    const invalidateTimer = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 80);

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      resizeObs = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObs.observe(mapContainerRef.current);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (measureModeActiveRef.current) {
        setMeasurePoints((prev) => {
          if (prev.length === 0) {
            setMeasuredDistanceKm(null);
            return [e.latlng];
          }
          if (prev.length === 1) {
            const distMeters = prev[0].distanceTo(e.latlng);
            setMeasuredDistanceKm(Math.round(distMeters / 1000));
            return [prev[0], e.latlng];
          }
          setMeasuredDistanceKm(null);
          return [e.latlng];
        });
        return;
      }

      const normalizedLng = ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180;
      setPickedPoint({
        lat: Number(e.latlng.lat.toFixed(3)),
        lng: Number(normalizedLng.toFixed(3))
      });
    });

    return () => {
      clearTimeout(invalidateTimer);
      if (resizeObs) resizeObs.disconnect();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        baseTileLayerRef.current = null;
        refTileLayerRef.current = null;
        setMapInstance(null);
      }
    };
  }, []);

  // Dynamically switch basemap + mount crisp Global Clouds / Cloud-Top IR / Precipitation tiles
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (baseTileLayerRef.current && map.hasLayer(baseTileLayerRef.current)) {
      map.removeLayer(baseTileLayerRef.current);
      baseTileLayerRef.current = null;
    }
    if (refTileLayerRef.current && map.hasLayer(refTileLayerRef.current)) {
      map.removeLayer(refTileLayerRef.current);
      refTileLayerRef.current = null;
    }

    const useDarkSatelliteBase = activeLayer === 'clouds' || activeLayer === 'cloud_ir';
    const containerEl = map.getContainer();
    if (containerEl) {
      containerEl.style.setProperty('background-color', useDarkSatelliteBase ? '#091526' : '#f8fafc', 'important');
    }

    if (useDarkSatelliteBase) {
      baseTileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Global Satellite IR + Open-Meteo',
          zIndex: 100,
          maxZoom: 18,
          opacity: activeLayer === 'cloud_ir' ? 0.6 : 1,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS
        }
      ).addTo(map);
      baseTileLayerRef.current.bringToBack();

      refTileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          zIndex: 150,
          maxZoom: 18,
          opacity: activeLayer === 'cloud_ir' ? 0.5 : 0.65,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS
        }
      ).addTo(map);
    } else {
      baseTileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; RainViewer Radar + Open-Meteo',
          zIndex: 100,
          maxZoom: 18,
          opacity: 1,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS
        }
      ).addTo(map);
      baseTileLayerRef.current.bringToBack();

      refTileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          zIndex: 150,
          maxZoom: 18,
          opacity: 0.85,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS
        }
      ).addTo(map);
    }

    if (activeLayer === 'clouds' || activeLayer === 'cloud_ir' || activeLayer === 'rain') {
      const cleanup = mountGeostationaryCloudOverlay(map, {
        opacity: activeLayer === 'clouds' ? 0.75 : activeLayer === 'cloud_ir' ? 0.78 : 0.75,
        mode: activeLayer,
        mixBlendMode: 'normal',
        zIndex: 350
      });
      return () => {
        cleanup();
      };
    }
  }, [activeLayer]);

  // Render Live Cyclones (or Clean Quiet World Map when storm === null)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    // Determine target camera viewport on storm or basin switch
    const viewKey = storm
      ? `storm:${storm.id}`
      : `quiet:${selectedBasinFilter}`;

    if (prevViewKeyRef.current !== viewKey) {
      if (storm && currentFix) {
        map.flyTo(currentFix.vortexOrigin, 5, { duration: 1.0 });
      } else if (storm) {
        map.flyTo([storm.centreCoords.lat, storm.centreCoords.lng], 5, { duration: 1.0 });
      } else if (selectedBasinFilter !== 'all' && BASINS_CONFIG[selectedBasinFilter]) {
        const cfg = BASINS_CONFIG[selectedBasinFilter];
        map.flyTo([cfg.centerCoords.lat, cfg.centerCoords.lng], cfg.defaultZoom, { duration: 1.0 });
      } else {
        map.flyTo([8, 72], 2, { duration: 1.0 });
      }
      prevViewKeyRef.current = viewKey;
    }

    // Secondary markers for other live global storms when viewing global watch
    allLiveCyclones.forEach((other) => {
      if (storm && other.id === storm.id) return;
      const otherLastTrack =
        [...(other.track || [])].reverse().find((m) => m.type === 'current' || m.type === 'past') ||
        other.centreCoords;
      const isGen = other.liveGenesisStage === 'GENESIS_WATCH';
      const color = isGen ? '#f59e0b' : '#ef4444';
      WORLD_COPY_OFFSETS.forEach((lngOffset) => {
        const dot = L.circleMarker([otherLastTrack.lat, otherLastTrack.lng + lngOffset], {
          radius: 8,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.35
        });
        dot.bindTooltip(
          `<strong>${other.name}</strong> (${other.maxSustainedWindKt} kt · ${other.categoryCode})<br/>Click to inspect`,
          { direction: 'top' }
        );
        dot.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          onSelectStorm?.(other.id);
        });
        layerGroup.addLayer(dot);
      });
    });

    // Render Selected Active / Forming / Replay Cyclone using one unified vortexOrigin
    if (storm && activeScrubbedEye) {
      const [eyeLat, eyeLngBase] = activeScrubbedEye.vortexOrigin;
      const eyeWind = activeScrubbedEye.windKt;
      const rotSign = storm.hemisphere === 'SH' ? 1 : -1;
      const isGenesis = storm.liveGenesisStage === 'GENESIS_WATCH';

      WORLD_COPY_OFFSETS.forEach((lngOffset) => {
        const anchorPoint: [number, number] = [eyeLat, eyeLngBase + lngOffset];
        const [vLat, vLng] = anchorPoint;

        // 1. Weather Layer Overlay + Concentric Wind-Field Circles centered strictly on anchorPoint (zIndex 650)
        if (isGenesis) {
          layerGroup.addLayer(
            L.circle(anchorPoint, {
              pane: 'ensembleOverlayPane',
              radius: 135000,
              color: '#f59e0b',
              weight: 2,
              opacity: 0.85,
              fillColor: '#fbbf24',
              fillOpacity: 0.14,
              dashArray: '6, 6'
            })
          );
        } else if (activeLayer === 'wind') {
          const r34 = Math.max(90000, eyeWind * 2100);
          const r50 = eyeWind >= 50 ? Math.max(55000, eyeWind * 1350) : 0;
          const r64 = eyeWind >= 64 ? Math.max(32000, eyeWind * 820) : 0;

          layerGroup.addLayer(
            L.circle(anchorPoint, {
              pane: 'ensembleOverlayPane',
              radius: r34,
              color: '#0284c7',
              weight: 1.2,
              opacity: 0.55,
              fillColor: '#38bdf8',
              fillOpacity: 0.08,
              dashArray: '4, 6'
            })
          );
          if (r50 > 0) {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: r50,
                color: '#f59e0b',
                weight: 1.4,
                opacity: 0.75,
                fillColor: '#f59e0b',
                fillOpacity: 0.1,
                dashArray: '4, 4'
              })
            );
          }
          if (r64 > 0) {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: r64,
                color: '#ef4444',
                weight: 1.8,
                opacity: 0.85,
                fillColor: '#ef4444',
                fillOpacity: 0.14
              })
            );
          }

          for (let i = 0; i < 8; i++) {
            const angleRad = (i * Math.PI) / 4;
            const distDeg = 1.6;
            const aLat = vLat + distDeg * Math.sin(angleRad);
            const aLng = vLng + distDeg * Math.cos(angleRad);
            const tangentDeg = ((angleRad * 180) / Math.PI + (rotSign > 0 ? 110 : -70)) % 360;
            const arrowIcon = L.divIcon({
              className: 'wind-arrow-icon',
              html: `<div style="transform: rotate(${tangentDeg}deg); color: #0284c7; font-size: 14px; font-weight: 800; line-height: 1;">➤</div>`,
              iconSize: [16, 16],
              iconAnchor: [8, 8]
            });
            layerGroup.addLayer(L.marker([aLat, aLng], { pane: 'ensembleOverlayPane', icon: arrowIcon, interactive: false }));
          }
        } else if (activeLayer === 'rain') {
          [
            { r: 210000, color: '#38bdf8', fillOpacity: 0.14 },
            { r: 130000, color: '#2563eb', fillOpacity: 0.2 },
            { r: 72000, color: '#7c3aed', fillOpacity: 0.24 }
          ].forEach((b) => {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: b.r,
                color: b.color,
                weight: 1,
                fillColor: b.color,
                fillOpacity: b.fillOpacity,
                dashArray: '3, 5'
              })
            );
          });
        } else if (activeLayer === 'temp') {
          [
            { r: 320000, color: '#fbbf24', fillOpacity: 0.14 },
            { r: 200000, color: '#f97316', fillOpacity: 0.18 },
            { r: 110000, color: '#e11d48', fillOpacity: 0.2 }
          ].forEach((b) => {
            layerGroup.addLayer(
              L.circle([vLat - 0.5 * rotSign, vLng + 0.4], {
                pane: 'ensembleOverlayPane',
                radius: b.r,
                color: b.color,
                weight: 1,
                fillColor: b.color,
                fillOpacity: b.fillOpacity
              })
            );
          });
        } else if (activeLayer === 'waves') {
          [
            { r: 250000, color: '#0284c7', fillOpacity: 0.13 },
            { r: 140000, color: '#1d4ed8', fillOpacity: 0.19 },
            { r: 65000, color: '#4c1d95', fillOpacity: 0.24 }
          ].forEach((b) => {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: b.r,
                color: b.color,
                weight: 1.2,
                fillColor: b.color,
                fillOpacity: b.fillOpacity
              })
            );
          });
        } else if (activeLayer === 'pressure') {
          const pCore = activeScrubbedEye.pressureHpa;
          [
            { r: 280000, label: `${Math.min(1014, pCore + 46)} hPa`, color: '#0284c7' },
            { r: 190000, label: `${Math.min(1008, pCore + 28)} hPa`, color: '#f59e0b' },
            { r: 95000, label: `${pCore} hPa`, color: '#e11d48' }
          ].forEach((iso) => {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: iso.r,
                color: iso.color,
                weight: 1.6,
                fillColor: iso.color,
                fillOpacity: 0.05
              })
            );
            const lbl = L.divIcon({
              className: 'isobar-label',
              html: `<span style="background:rgba(255,255,255,0.92);border:1px solid ${iso.color};color:${iso.color};font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;padding:1px 4px;border-radius:4px;white-space:nowrap;">${iso.label}</span>`,
              iconSize: [52, 16],
              iconAnchor: [26, 8]
            });
            layerGroup.addLayer(L.marker([vLat + iso.r / 111320, vLng], { pane: 'ensembleOverlayPane', icon: lbl, interactive: false }));
          });
        }

        // Always keep concentric red gale & eyewall wind circles centered on anchorPoint across non-wind layers
        // Plus subtle radial Dvorak thermal core (-85°C crimson -> -35°C yellow CDO) on Cloud-Top IR
        if (activeLayer === 'cloud_ir') {
          [
            { r: 175000, color: '#fde047', fillOpacity: 0.17 },
            { r: 112000, color: '#f97316', fillOpacity: 0.24 },
            { r: 58000, color: '#dc2626', fillOpacity: 0.34 }
          ].forEach((dvorakRing) => {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: dvorakRing.r,
                color: dvorakRing.color,
                weight: 1.2,
                opacity: 0.7,
                fillColor: dvorakRing.color,
                fillOpacity: dvorakRing.fillOpacity,
                interactive: false
              })
            );
          });
        }

        if (!isGenesis && (activeLayer === 'clouds' || activeLayer === 'cloud_ir' || activeLayer === 'rain' || activeLayer === 'waves')) {
          const rGaleOuter = Math.max(85000, eyeWind * 1900);
          layerGroup.addLayer(
            L.circle(anchorPoint, {
              pane: 'ensembleOverlayPane',
              radius: rGaleOuter,
              color: '#ef4444',
              weight: 1.5,
              opacity: 0.65,
              fillColor: '#ef4444',
              fillOpacity: 0.09,
              interactive: false
            })
          );
          if (eyeWind >= 50) {
            layerGroup.addLayer(
              L.circle(anchorPoint, {
                pane: 'ensembleOverlayPane',
                radius: Math.max(36000, eyeWind * 760),
                color: '#ef4444',
                weight: 1.5,
                opacity: 0.85,
                dashArray: '5, 4',
                fillColor: '#ef4444',
                fillOpacity: 0.14,
                interactive: false
              })
            );
          }
        }

        // 2. Uncertainty Cone (when present in archive/forecast drills)
        if (storm.coneOfUncertainty && storm.coneOfUncertainty.length > 2) {
          const coneLatLngs = storm.coneOfUncertainty.map(
            (pt) => [pt.lat + latDelta, pt.lng + lngDelta + lngOffset] as [number, number]
          );
          layerGroup.addLayer(
            L.polygon(coneLatLngs, {
              pane: 'ensembleOverlayPane',
              color: '#f43f5e',
              weight: 1.2,
              opacity: 0.55,
              fillColor: '#ef4444',
              fillOpacity: 0.08,
              dashArray: '5, 5',
              interactive: false
            })
          );
        }

        // 3. Observed Blue Track Polylines (final point anchored strictly at anchorPoint)
        const pastMilestones = shiftedTrack.filter((m) => m.type === 'past');
        const observedTrackLatLngs: [number, number][] = [
          ...pastMilestones.map((m) => [m.lat, m.lng + lngOffset] as [number, number]),
          anchorPoint
        ];
        if (observedTrackLatLngs.length > 1) {
          layerGroup.addLayer(
            L.polyline(observedTrackLatLngs, {
              pane: 'ensembleOverlayPane',
              color: '#0284c7',
              weight: 3,
              opacity: 0.92,
              interactive: false
            })
          );
        }

        const futureForecastMilestones = shiftedTrack.filter(
          (m) => m.type === 'forecast' && Math.hypot(m.lat - vLat, m.lng - eyeLngBase) > 0.05
        );
        const forecastLinePts: [number, number][] = [
          anchorPoint,
          ...futureForecastMilestones.map((m) => [m.lat, m.lng + lngOffset] as [number, number])
        ];
        if (forecastLinePts.length > 1) {
          layerGroup.addLayer(
            L.polyline(forecastLinePts, {
              pane: 'ensembleOverlayPane',
              color: '#f43f5e',
              weight: 3,
              opacity: 0.92,
              dashArray: '7, 7',
              className: 'animated-forecast-line',
              interactive: false
            })
          );
        }

        // 3b. 12-Member Ensemble Spaghetti Tracks: index 0 ALWAYS anchored at anchorPoint in zIndex 650 pane
        if (showEnsembleTracks) {
          const forwardHorizon =
            futureForecastMilestones.length >= 1
              ? futureForecastMilestones.map((m) => ({ lat: m.lat, lng: m.lng }))
              : [
                  { lat: vLat + (storm.hemisphere === 'SH' ? -1.4 : 1.4), lng: eyeLngBase - 1.2 },
                  { lat: vLat + (storm.hemisphere === 'SH' ? -3.1 : 3.1), lng: eyeLngBase - 2.3 },
                  { lat: vLat + (storm.hemisphere === 'SH' ? -5.0 : 5.0), lng: eyeLngBase - 3.1 }
                ];

          const baseForward = [{ lat: vLat, lng: eyeLngBase }, ...forwardHorizon];

          const pStart = baseForward[0];
          const pEnd = baseForward[baseForward.length - 1];
          const dLatTotal = pEnd.lat - pStart.lat || 1;
          const dLngTotal = pEnd.lng - pStart.lng || -1;
          const totalMag = Math.hypot(dLatTotal, dLngTotal) || 1;
          const fwdUnitLat = dLatTotal / totalMag;
          const fwdUnitLng = dLngTotal / totalMag;
          const perpUnitLat = -fwdUnitLng;
          const perpUnitLng = fwdUnitLat;
          const coneScale = storm.coneOfUncertainty && storm.coneOfUncertainty.length > 2 ? 1.9 : 1.45;

          for (let memberIdx = 0; memberIdx < 12; memberIdx++) {
            const normSpread = (memberIdx - 5.5) / 5.5; // [-1 .. +1]
            const alongFactor = ((memberIdx % 4) - 1.5) / 1.5;
            const curveHarmonic = ((memberIdx % 3) - 1) * 0.32;

            const memberLatLngs: [number, number][] = baseForward.map((pt, stepIdx) => {
              if (stepIdx === 0) return anchorPoint;
              const t = stepIdx / Math.max(1, baseForward.length - 1);
              const crossOffset = Math.pow(t, 1.15) * coneScale * normSpread + Math.sin(t * Math.PI) * curveHarmonic;
              const alongOffset = t * 0.55 * alongFactor;
              return [
                pt.lat + perpUnitLat * crossOffset + fwdUnitLat * alongOffset,
                pt.lng + lngOffset + perpUnitLng * crossOffset + fwdUnitLng * alongOffset
              ];
            });

            const memberColor =
              Math.abs(normSpread) <= 0.4
                ? '#0284c7'
                : Math.abs(normSpread) <= 0.75
                ? '#6366f1'
                : '#d97706';

            const ensLine = L.polyline(memberLatLngs, {
              pane: 'ensembleOverlayPane',
              color: memberColor,
              weight: 1.5,
              opacity: 0.65,
              dashArray: '4, 3'
            });
            ensLine.bindTooltip(
              `Ensemble Member ENS-${String(memberIdx + 1).padStart(2, '0')} (${normSpread >= 0 ? '+' : ''}${(normSpread * coneScale).toFixed(1)}° cross-track)`,
              { sticky: true }
            );
            layerGroup.addLayer(ensLine);
          }
        }

        // 4. Track Milestones (skip duplicate 'current' dot since unified vortex eye renders at anchorPoint)
        const activeHighlightTime = hoveredTimestamp || selectedTimestamp;
        const targetRef = shiftedTrack[shiftedTrack.length - 1] || storm.centreCoords;
        shiftedTrack.forEach((milestone: TrackMilestone) => {
          if (milestone.type === 'current') return;
          const isHoveredOrSelected = activeHighlightTime === milestone.time;
          const matchesBracket =
            selectedBracket !== null &&
            milestone.windSpeedKt >= selectedBracket.minKt &&
            milestone.windSpeedKt <= selectedBracket.maxKt;
          const isHighlighted = isHoveredOrSelected || matchesBracket;

          const markerColor = milestone.isLandfall
            ? '#f43f5e'
            : milestone.type === 'past'
            ? '#0284c7'
            : '#f59e0b';

          const marker = L.circleMarker([milestone.lat, milestone.lng + lngOffset], {
            pane: 'ensembleOverlayPane',
            radius: isHighlighted ? 7.5 : 4.5,
            fillColor: markerColor,
            color: isHighlighted ? '#0284c7' : '#ffffff',
            weight: isHighlighted ? 2.5 : 1.5,
            fillOpacity: 0.95
          });

          const distKm = haversineKm(milestone.lat, milestone.lng, targetRef.lat, targetRef.lng);
          if (isHoveredOrSelected && lngOffset === 0) {
            marker
              .bindTooltip(
                `<div class="font-mono text-[11px]">
                  <strong>${milestone.time} · ${milestone.category}</strong><br/>
                  ${milestone.windSpeedKt} kt · ${milestone.centralPressureHpa} hPa · ${distKm} km
                </div>`,
                { permanent: true, direction: 'top', offset: [0, -8] }
              )
              .openTooltip();
          }

          marker.on('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            if (!measureModeActiveRef.current) {
              onSelectTimestamp?.(milestone.time);
              setPickedPoint({ lat: milestone.lat, lng: milestone.lng });
            }
          });

          layerGroup.addLayer(marker);
        });

        // 5. Inner Red Eye CircleMarker + Animated Cyclone Vortex Eye Centered Strictly at anchorPoint (NO -ml-6/-mt-6 double offset)
        const vortexColor = isGenesis
          ? '#f59e0b'
          : eyeWind >= 120
          ? '#9333ea'
          : eyeWind >= 64
          ? '#ef4444'
          : '#f59e0b';
        const spinDuration = `${Math.max(1.4, 5.0 - eyeWind / 38).toFixed(2)}s`;
        const spinClass = storm.hemisphere === 'SH' ? 'vortex-spin-cw' : 'vortex-spin-ccw';

        const eyeDot = L.circleMarker(anchorPoint, {
          pane: 'cycloneEyePane',
          radius: 5.5,
          fillColor: vortexColor,
          color: '#ffffff',
          weight: 2,
          fillOpacity: 1,
          interactive: false
        });
        layerGroup.addLayer(eyeDot);

        const eyeIcon = L.divIcon({
          className: 'cyclone-vortex-marker',
          html: `
            <div class="relative flex items-center justify-center w-12 h-12">
              <div class="absolute w-12 h-12 rounded-full radar-ring" style="border: 2px solid ${vortexColor}; background: ${vortexColor}20;"></div>
              <svg viewBox="0 0 64 64" class="w-10 h-10 ${spinClass}" style="--vortex-speed: ${spinDuration};">
                <circle cx="32" cy="32" r="23" fill="none" stroke="${vortexColor}" stroke-width="2" stroke-dasharray="14 8 6 8" opacity="0.85" />
                <path d="M32 8 C46 10, 56 22, 54 34" fill="none" stroke="${vortexColor}" stroke-width="2.5" stroke-linecap="round" />
                <path d="M32 56 C18 54, 8 42, 10 30" fill="none" stroke="${vortexColor}" stroke-width="2.5" stroke-linecap="round" />
              </svg>
            </div>
          `,
          iconSize: [48, 48],
          iconAnchor: [24, 24]
        });

        const eyeMarker = L.marker(anchorPoint, { pane: 'cycloneEyePane', icon: eyeIcon });
        eyeMarker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          if (!measureModeActiveRef.current) {
            setPickedPoint({ lat: vLat, lng: eyeLngBase });
          }
        });
        layerGroup.addLayer(eyeMarker);
      });
    }

    // 6. Click-Anywhere Live Pin Marker (rendered across wrapped globe copies without double iconAnchor offset)
    if (pickedPoint) {
      const pinIcon = L.divIcon({
        className: 'live-point-pin',
        html: `
          <div class="relative flex items-center justify-center w-8 h-8">
            <span class="absolute w-7 h-7 rounded-full bg-sky-500/30 animate-ping"></span>
            <span class="relative w-3.5 h-3.5 rounded-full bg-[#0284C7] border-2 border-white shadow-md"></span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });
      WORLD_COPY_OFFSETS.forEach((lngOffset) => {
        layerGroup.addLayer(
          L.marker([pickedPoint.lat, pickedPoint.lng + lngOffset], {
            pane: 'cycloneEyePane',
            icon: pinIcon,
            interactive: false
          })
        );
      });
    }

    // 7. Measure Distance Line & Points
    if (measurePoints.length > 0) {
      measurePoints.forEach((pt, idx) => {
        layerGroup.addLayer(
          L.circleMarker(pt, {
            radius: 5.5,
            fillColor: idx === 0 ? '#0284c7' : '#10b981',
            color: '#ffffff',
            weight: 2,
            fillOpacity: 1
          })
        );
      });
      if (measurePoints.length === 2) {
        layerGroup.addLayer(
          L.polyline(measurePoints, { color: '#0284c7', weight: 2.5, dashArray: '5, 5' })
        );
      }
    }
  }, [
    storm,
    allLiveCyclones,
    selectedBasinFilter,
    onSelectStorm,
    shiftedTrack,
    activeScrubbedEye,
    latDelta,
    lngDelta,
    activeLayer,
    pickedPoint,
    measurePoints,
    selectedTimestamp,
    hoveredTimestamp,
    selectedBracket,
    showEnsembleTracks
  ]);

  const handleResetMeasure = () => {
    setMeasurePoints([]);
    setMeasuredDistanceKm(null);
  };

  const handleToggleMeasure = () => {
    if (measureModeActive) {
      setMeasureModeActive(false);
      handleResetMeasure();
    } else {
      setMeasureModeActive(true);
      setMeasurePoints([]);
      setMeasuredDistanceKm(null);
    }
  };

  const activeLegend = LAYER_CONFIGS.find((l) => l.id === activeLayer) || LAYER_CONFIGS[0];
  const layerIcons: Record<WeatherMapLayer, React.FC<{ className?: string }>> = {
    clouds: Cloud,
    cloud_ir: Sparkles,
    wind: Wind,
    rain: CloudRain,
    temp: Thermometer,
    waves: Waves,
    pressure: Gauge
  };

  const hasActiveCycloneVortex = Boolean(
    storm && activeScrubbedEye && (allLiveCyclones.length > 0 || storm.isHistorical)
  );
  const canvasCenter = activeScrubbedEye
    ? { lat: activeScrubbedEye.lat, lng: activeScrubbedEye.lng }
    : { lat: 0, lng: 0 };

  return (
    <div className={`w-full rounded-2xl overflow-hidden shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] border border-slate-200 bg-white relative ${heightClass} flex flex-col`}>
      {/* Map Canvas */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          if (!isMapPanLocked) e.stopPropagation();
        }}
        className={`w-full flex-1 relative overflow-hidden isolate z-0 ${
          isMapPanLocked ? 'touch-pan-y' : 'touch-none'
        } ${
          measureModeActive
            ? 'cursor-crosshair'
            : isMapPanLocked
            ? 'cursor-default'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div ref={mapContainerRef} className="w-full h-full relative" />
        <CycloneWindCanvas
          map={mapInstance}
          center={canvasCenter}
          hemisphere={storm?.hemisphere || 'NH'}
          maxWindKt={activeScrubbedEye ? activeScrubbedEye.windKt : 0}
          visible={activeLayer === 'wind' && hasActiveCycloneVortex}
        />
      </div>

      {/* TOP-LEFT HUD: Active Storm / Quiet Monitor Pill + Measure + Point Telemetry Card */}
      <div className="absolute top-3.5 left-3.5 z-30 flex flex-col items-start gap-2.5 pointer-events-none max-w-[calc(100%-175px)]">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {storm && activeScrubbedEye ? (
            <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-2xl px-3.5 py-2 text-slate-900 shadow-sm flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    storm.liveGenesisStage === 'GENESIS_WATCH'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-rose-500 animate-ping'
                  }`}
                />
                <span className="text-xs font-extrabold tracking-tight text-slate-900">
                  {storm.name} · {storm.categoryCode}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-600 border-l border-slate-200 pl-2.5">
                <span className="flex items-center gap-1 text-slate-800 font-semibold">
                  <Crosshair className="w-3 h-3 text-[#0284C7]" />
                  {formatCoords(activeScrubbedEye.lat, activeScrubbedEye.lng)}
                </span>
                <span className="text-amber-700 font-bold">{activeScrubbedEye.windKt} kt</span>
              </div>
            </div>
          ) : (
            <div className="bg-white/90 backdrop-blur-md border border-emerald-200 rounded-2xl px-3.5 py-2 text-slate-900 shadow-sm flex items-center gap-2 text-xs font-semibold">
              <Globe className="w-3.5 h-3.5 text-emerald-600" />
              <span>Monitoring Global Basins (≥28 kt Threshold)</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleToggleMeasure}
            className={`px-3 py-2 rounded-2xl border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shadow-sm transition-all cursor-pointer ${
              measureModeActive
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : 'bg-white/90 text-slate-700 border-slate-200 hover:bg-white'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{measureModeActive ? 'Measuring' : 'Measure'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMapPanLocked((prev) => !prev)}
            title={
              isMapPanLocked
                ? 'Map pan is locked for easy page scrolling. Click to unlock map dragging.'
                : 'Lock map dragging so the map stays stationary while scrolling the page.'
            }
            className={`px-3 py-2 rounded-2xl border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md shadow-sm transition-all cursor-pointer ${
              isMapPanLocked
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-white/90 text-slate-700 border-slate-200 hover:bg-white'
            }`}
          >
            {isMapPanLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isMapPanLocked ? 'Pan Locked' : 'Lock Map Pan'}</span>
          </button>
        </div>

        {/* Geodesic Measure Card */}
        {measureModeActive && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md border border-[#BAE6FD] rounded-2xl px-3.5 py-2.5 shadow-md text-xs space-y-1">
            <div className="flex items-center justify-between gap-4 text-[#0284C7] font-bold">
              <span>Geodesic Range</span>
              <button onClick={handleResetMeasure} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
            {measurePoints.length === 0 && <p className="text-[11px] text-slate-600">Click two points on the map.</p>}
            {measurePoints.length === 1 && (
              <p className="text-[11px] font-mono tabular-nums text-amber-700">
                Origin set ({formatCoords(measurePoints[0].lat, measurePoints[0].lng)}). Click target.
              </p>
            )}
            {measurePoints.length === 2 && measuredDistanceKm !== null && (
              <div className="text-sm font-mono tabular-nums font-black text-[#0284C7]">
                {measuredDistanceKm} km{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  ({Math.round(measuredDistanceKm * 0.539957)} nm)
                </span>
              </div>
            )}
          </div>
        )}

        {/* Click-Anywhere Live Point Telemetry Card */}
        {pickedPoint ? (
          <div className="pointer-events-auto">
            <LivePointWeatherCard
              point={pickedPoint}
              forecast={pointForecast}
              hourOffset={forecastHourOffset}
              loading={isLoadingPoint}
              onClose={() => {
                setPickedPoint(null);
                setPointForecast(null);
              }}
            />
          </div>
        ) : (
          !measureModeActive && (
            <div className="bg-white/85 backdrop-blur-md border border-slate-200 rounded-full px-3 py-1 text-[11px] text-slate-600 font-medium shadow-2xs">
              Click any ocean or coastal coordinate for live Open-Meteo wind, rain, pressure &amp; waves
            </div>
          )
        )}
      </div>

      {/* RIGHT-SIDE FLOATING SINGLE-SELECT LAYER RAIL */}
      <div className="absolute top-3.5 right-3.5 z-30 bg-white/90 backdrop-blur-md border border-slate-200 shadow-sm rounded-2xl p-1.5 flex flex-col gap-0.5">
        {LAYER_CONFIGS.map((layer) => {
          const Icon = layerIcons[layer.id];
          const isActive = activeLayer === layer.id;
          return (
            <button
              key={layer.id}
              type="button"
              onClick={() => setActiveLayer(layer.id)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left ${
                isActive
                  ? 'bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#0284C7]' : 'text-slate-500'}`} />
              <span className="hidden sm:inline whitespace-nowrap">{layer.label}</span>
            </button>
          );
        })}

        {storm && (
          <div className="border-t border-slate-200 pt-1 mt-1">
            <button
              type="button"
              onClick={() => setShowEnsembleTracks((prev) => !prev)}
              title="Toggle Ensemble Spread (12 Members) along cone of uncertainty"
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left ${
                showEnsembleTracks
                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              <GitBranch className={`w-3.5 h-3.5 shrink-0 ${showEnsembleTracks ? 'text-indigo-600' : 'text-slate-500'}`} />
              <span className="hidden sm:inline whitespace-nowrap">Ensemble (12)</span>
            </button>
          </div>
        )}
      </div>

      {/* BOTTOM-RIGHT COLOR SCALE LEGEND */}
      <div className="absolute bottom-20 right-3.5 z-20 bg-white/90 backdrop-blur-md border border-slate-200 rounded-xl px-3 py-2 shadow-sm w-[200px]">
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 font-bold mb-1">
          <span>{activeLegend.label}</span>
          <span className="text-[#0284C7]">{activeLegend.unit}</span>
        </div>
        <div
          className="h-2 w-full rounded-full border border-slate-200"
          style={{ background: activeLegend.gradient }}
        />
        <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-slate-500 mt-1">
          {activeLegend.ticks.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      </div>

      {/* BOTTOM TIMELINE SCRUBBER + NWP MODEL SWITCHER */}
      <div className="absolute bottom-3.5 left-3.5 right-3.5 z-30 bg-white/90 backdrop-blur-md border border-slate-200 rounded-2xl px-3.5 py-2.5 shadow-sm flex flex-wrap lg:flex-nowrap items-center gap-3">
        <button
          type="button"
          onClick={() => setIsPlayingTimeline(!isPlayingTimeline)}
          className="px-3 py-1.5 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
        >
          {isPlayingTimeline ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isPlayingTimeline ? 'Pause' : 'Play'}</span>
        </button>

        <div className="flex-1 min-w-[160px] flex flex-col gap-1">
          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
            <span>Now</span>
            <span className="text-[#0284C7] font-bold">
              {forecastHourOffset === 0 ? 'Live Forecast (0h)' : `Forecast +${forecastHourOffset}h`}
              {activeScrubbedEye ? ` · ${activeScrubbedEye.windKt} kt` : ''}
            </span>
            <span>+72h</span>
          </div>
          <input
            type="range"
            min={0}
            max={72}
            step={1}
            value={forecastHourOffset}
            onChange={(e) => {
              setIsPlayingTimeline(false);
              setForecastHourOffset(Number(e.target.value));
            }}
            className="w-full accent-[#0284C7] cursor-pointer h-1.5"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
          {NWP_MODELS.map((m) => {
            const isSelected = activeModel === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveModel(m.id)}
                title={m.description}
                className={`px-2 py-1 rounded-lg font-mono text-[10px] font-bold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white text-[#0284C7] border border-[#BAE6FD] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
