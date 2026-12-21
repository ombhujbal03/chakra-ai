import React, { useState, useEffect, useMemo } from 'react';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { getMergedHistoricalCyclones } from '../services/cycloneArchiveStore';
import { TelemetryBanner } from '../components/TelemetryBanner';
import { GISMap } from '../components/GISMap';
import { IntensityChart } from '../components/IntensityChart';
import { GradCamViewer } from '../components/GradCamViewer';
import { SensorFusionStatus } from '../components/SensorFusionStatus';
import {
  Sliders,
  RotateCcw,
  Clock,
  Compass,
  Cpu,
  Globe,
  Archive,
  ArrowRight,
  ShieldCheck,
  Play
} from 'lucide-react';

export const MeteorologicalCommandView: React.FC = () => {
  const {
    currentStorm,
    liveCyclones,
    filteredLiveCyclones,
    archivedStaleCount,
    consensusSourcesHealth,
    selectedBasinFilter,
    selectStorm,
    loadHistoricalDrill,
    dynamicMetrics,
    vectorShift,
    applyTrackShift,
    resetTrackShift,
    setIsDSSModalOpen,
    userSession,
    navigateTo,
    isDarkMode
  } = useChakraGlobal();

  const benchmarkDrills = useMemo(() => {
    const merged = getMergedHistoricalCyclones(liveCyclones);
    const preferredOrder = ['mahaveg', 'amphan', 'milton', 'yagi', 'freddy', 'ilsa'];
    const entries = Object.values(merged);
    const selected: { id: string; label: string }[] = [];
    for (const id of preferredOrder) {
      if (merged[id] && selected.length < 2) {
        selected.push({ id, label: merged[id].name });
      }
    }
    for (const item of entries) {
      if (selected.length >= 3) break;
      if (!selected.some((s) => s.id === item.id)) {
        selected.push({ id: item.id, label: item.name });
      }
    }
    return selected;
  }, [liveCyclones]);

  const userRole = userSession?.role;
  const isImdScientist = userRole === 'IMD_SCIENTIST';
  const isNdrfCommander = userRole === 'NDRF_COMMANDER';

  const [activeSubTab, setActiveSubTab] = useState<'forecast' | 'diagnostics'>('forecast');

  useEffect(() => {
    if (!isImdScientist && activeSubTab !== 'forecast') {
      setActiveSubTab('forecast');
    }
  }, [isImdScientist, activeSubTab]);
  const [selectedTimestamp, setSelectedTimestamp] = useState<string | null>(null);
  const [hoveredTimestamp, setHoveredTimestamp] = useState<string | null>(null);
  const [selectedBracketCode, setSelectedBracketCode] = useState<string | null>(null);

  useEffect(() => {
    setSelectedTimestamp(null);
    setHoveredTimestamp(null);
    setSelectedBracketCode(null);
  }, [currentStorm?.id]);

  const hasSimulationShift =
    vectorShift.latDeltaDeg !== 0 ||
    vectorShift.lngDeltaDeg !== 0 ||
    vectorShift.timelineOffsetHours !== 0 ||
    vectorShift.intensityDeltaKt !== 0;

  // ZERO-STORM QUIET STATE: 36h Freshness Cutoff -> All Basins Quiet + Benchmark Drill Loader
  if (!currentStorm) {
    const healthEntries = consensusSourcesHealth
      ? [
          { label: 'GDACS', ok: Boolean(consensusSourcesHealth.gdacs?.online) },
          { label: 'NOAA NHC', ok: Boolean(consensusSourcesHealth.noaa_nhc?.online) },
          { label: 'NASA EONET', ok: Boolean(consensusSourcesHealth.nasa_eonet?.online) },
          { label: 'Open-Meteo', ok: Boolean(consensusSourcesHealth.open_meteo?.online) }
        ]
      : [];

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                0 ACTIVE GLOBAL CYCLONES · ALL BASINS QUIET
              </span>
              {archivedStaleCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                  {archivedStaleCount} Stale (&gt;36h) Archived
                </span>
              )}
              {healthEntries.map((src) => (
                <span
                  key={src.label}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border flex items-center gap-1 ${
                    src.ok
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${src.ok ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  {src.label}
                </span>
              ))}
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#0284C7]" />
              <span>All Global Basins Quiet · 36-Hour Freshness Verified</span>
            </h2>
            <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
              No active tropical storms within the 36-hour observation cutoff across GDACS, NOAA NHC, NASA EONET, and Open-Meteo. Live geostationary satellite clouds remain active below, or load a benchmark drill to test Tactical Evacuation and SAR &amp; Damage Vision.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
            {benchmarkDrills.slice(0, 2).map((drill, idx) => (
              <button
                key={drill.id}
                type="button"
                onClick={() => loadHistoricalDrill(drill.id, '/tactical')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  idx === 0
                    ? 'bg-[#0284C7] hover:bg-sky-700 text-white shadow-2xs'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                <span>Load Benchmark Drill: {drill.label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => navigateTo('/archive')}
              className="px-3.5 py-2 rounded-xl bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Past Cyclones Archive</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <GISMap
          storm={null}
          allLiveCyclones={filteredLiveCyclones}
          selectedBasinFilter={selectedBasinFilter}
          onSelectStorm={(id) => selectStorm(id)}
          isDarkMode={isDarkMode}
          heightClass="h-[540px]"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Focused Sub-Page Switcher & Role-Specific Command Controls */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveSubTab('forecast')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeSubTab === 'forecast'
                ? 'bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Live Forecast &amp; Track Map</span>
          </button>
          {isImdScientist && (
            <button
              type="button"
              onClick={() => setActiveSubTab('diagnostics')}
              className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeSubTab === 'diagnostics'
                  ? 'bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]'
                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>AI &amp; Sensor Diagnostics</span>
            </button>
          )}
        </div>

        {activeSubTab === 'forecast' && isImdScientist && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono tabular-nums text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0284C7]" />
              {currentStorm.isLive ? currentStorm.movementText : `ETA T-${dynamicMetrics.estimatedTimeToLandfallHours}h`}
            </span>
            <button
              onClick={() =>
                applyTrackShift(
                  {
                    latDeltaDeg: Number((vectorShift.latDeltaDeg + 0.25).toFixed(2)),
                    lngDeltaDeg: Number((vectorShift.lngDeltaDeg + 0.12).toFixed(2)),
                    intensityDeltaKt: vectorShift.intensityDeltaKt + 8
                  },
                  'Ensemble Nudge: +0.25°N Track Shift & +8 kt Core'
                )
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#F0F9FF] text-slate-700 hover:text-[#0284C7] border border-slate-200 hover:border-[#BAE6FD] text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>Shift Track +0.25°N</span>
            </button>

            <button
              onClick={() =>
                applyTrackShift(
                  { timelineOffsetHours: vectorShift.timelineOffsetHours - 3 },
                  `Timeline Accelerated (${vectorShift.timelineOffsetHours - 3}h)`
                )
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-700 border border-slate-200 hover:border-amber-200 text-xs font-mono font-semibold transition-all cursor-pointer"
            >
              <span>Accelerate (-3h)</span>
            </button>

            {hasSimulationShift && (
              <button
                onClick={() => {
                  resetTrackShift();
                  setSelectedTimestamp(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-mono font-semibold flex items-center gap-1 transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {activeSubTab === 'forecast' && isNdrfCommander && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-mono text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0284C7]" />
              {currentStorm.isLive ? currentStorm.movementText : `ETA T-${dynamicMetrics.estimatedTimeToLandfallHours}h`}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-mono text-[11px] font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Read-Only Track · Issued by RSMC IMD</span>
            </span>
          </div>
        )}
      </div>

      {activeSubTab === 'forecast' || !isImdScientist ? (
        <div className="flex flex-col gap-6 w-full">
          <TelemetryBanner
            storm={currentStorm}
            dynamicMetrics={dynamicMetrics}
            vectorShift={vectorShift}
            onOpenDSS={() => setIsDSSModalOpen(true)}
          />

          {/* Full-Width Rectangular Map & Stacked Intensity Curve */}
          <div className="flex flex-col gap-6 w-full">
            <GISMap
              storm={currentStorm}
              allLiveCyclones={filteredLiveCyclones}
              selectedBasinFilter={selectedBasinFilter}
              onSelectStorm={(id) => selectStorm(id)}
              vectorShift={vectorShift}
              dynamicMetrics={dynamicMetrics}
              selectedTimestamp={selectedTimestamp}
              hoveredTimestamp={hoveredTimestamp}
              onSelectTimestamp={(ts) =>
                setSelectedTimestamp((prev) => (prev === ts ? null : ts))
              }
              selectedBracketCode={selectedBracketCode}
              isDarkMode={isDarkMode}
              heightClass="h-[540px]"
            />

            <IntensityChart
              storm={currentStorm}
              vectorShift={vectorShift}
              dynamicMetrics={dynamicMetrics}
              selectedTimestamp={selectedTimestamp}
              hoveredTimestamp={hoveredTimestamp}
              onHoverTimestamp={setHoveredTimestamp}
              onSelectTimestamp={(ts) =>
                setSelectedTimestamp((prev) => (prev === ts ? null : ts))
              }
              selectedBracketCode={selectedBracketCode}
              onSelectBracket={(code) =>
                setSelectedBracketCode((prev) => (prev === code ? null : code))
              }
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch pt-6">
          <GradCamViewer storm={currentStorm} userRole={userSession?.role} />
          <SensorFusionStatus storm={currentStorm} />
        </div>
      )}
    </div>
  );
};
