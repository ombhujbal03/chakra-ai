import React, { useState } from 'react';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { DistrictRiskTable } from '../components/DistrictRiskTable';
import { AgenticCommandPanel } from '../components/AgenticCommandPanel';
import { CrisisModeDashboard } from '../components/CrisisModeDashboard';
import { SlideOverDrawer } from '../components/SlideOverDrawer';
import {
  Bot,
  Building2,
  CheckCircle2,
  Waves,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Siren
} from 'lucide-react';
import { computeHurrevacTiming, formatHoursMinutes } from '../utils/hurrevac';

export const TacticalEvacuationView: React.FC = () => {
  const {
    currentStorm,
    dynamicMetrics,
    vectorShift,
    applyTrackShift,
    resetTrackShift,
    shelters,
    rerouteShelterOverflow,
    isCrisisMode,
    setIsCrisisMode,
    setIsDSSModalOpen,
    userSession,
    navigateTo
  } = useChakraGlobal();

  const [activeTab, setActiveTab] = useState<'districts' | 'shelters'>('districts');
  const [isRagDrawerOpen, setIsRagDrawerOpen] = useState<boolean>(false);

  if (!currentStorm) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 mx-auto flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-emerald-600" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">
          No Active Cyclone Requiring Evacuation
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          All monitored basins are currently quiet or below evacuation thresholds. Select a historical benchmark cyclone from the Archive to run an interactive Evacuation &amp; Shelter drill.
        </p>
        <button
          type="button"
          onClick={() => navigateTo('/archive')}
          className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
        >
          Open Past Cyclones Archive for Drill
        </button>
      </div>
    );
  }

  if (isCrisisMode) {
    return (
      <CrisisModeDashboard
        storm={currentStorm}
        metrics={dynamicMetrics}
        onExitCrisisMode={() => setIsCrisisMode(false)}
        onOpenDSS={() => setIsDSSModalOpen(true)}
      />
    );
  }

  const tacticalShelters = shelters.slice(0, 3);
  const surgeMeters = dynamicMetrics.projectedSurgeMeters;
  const maxElevMeters = 20;
  const hurrevacSectors = (currentStorm.districtImpacts || []).slice(0, 3).map((d, idx) => ({
    district: d,
    timing: computeHurrevacTiming(currentStorm, d, idx, dynamicMetrics)
  }));
  const isUnconfirmedSignal = currentStorm.consensusStatus === 'UNCONFIRMED';

  return (
    <div className="pt-6 space-y-6">
      {isUnconfirmedSignal && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold">
                Single-Source Unconfirmed Signal ({currentStorm.consensusVotes ?? 1}/{currentStorm.consensusTotalSources ?? 4} Sources · Confidence {Math.round((currentStorm.consensusConfidence ?? 0.3) * 100)}%)
              </strong>
              <p className="text-amber-800 mt-0.5">
                Red Alert evacuation triggers and Crisis Mode are held until a second independent meteorological agency or Open-Meteo eyewall wind threshold (≥34 kt / ≤1002 hPa) confirms circulation.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white border border-amber-200 font-mono text-[11px] font-bold text-amber-800">
            EVACUATION HOLD
          </span>
        </div>
      )}

      {/* HURREVAC-Style Coastal Evacuation Clearance & Decision Timing Strip */}
      {hurrevacSectors.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0284C7]" />
                <span>HURREVAC Evacuation Decision Window &amp; Sector Clearance Math</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest Evacuation Start = 34-kt Gale Onset Horizon minus Required Corridor Clearance Time
              </p>
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-bold">
              34-KT GALE CUTOFF MODEL
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {hurrevacSectors.map(({ district, timing }) => (
              <div
                key={district.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-slate-900 truncate">{district.district}</span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0">
                    ~{(timing.exposedPopulationEst / 1000).toFixed(0)}k coastal pax
                  </span>
                </div>
                <div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums font-bold border ${
                      timing.tier === 'SAFE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : timing.tier === 'CRITICAL'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{timing.countdownLabel}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 pt-1 border-t border-slate-200/80">
                  <span>Gale Onset: <strong className="text-slate-900">{formatHoursMinutes(timing.galeOnsetHours)}</strong></span>
                  <span>Clearance: <strong className="text-slate-900">{formatHoursMinutes(timing.clearanceHoursNeeded)}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Focused Sub-Tabs + Agentic RAG Co-Pilot Drawer Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('districts')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'districts'
                ? 'bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>District Risk &amp; Block SOPs</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('shelters')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'shelters'
                ? 'bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Shelters &amp; Surge Clearance</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userSession?.role === 'NDRF_COMMANDER' && !isUnconfirmedSignal && (
            <button
              type="button"
              onClick={() => setIsCrisisMode(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
            >
              <Siren className="w-4 h-4" />
              <span>Activate Crisis Mode</span>
            </button>
          )}
          <button
            onClick={() => setIsRagDrawerOpen(true)}
            className="px-4 py-2 rounded-xl bg-white hover:bg-[#F0F9FF] text-[#0284C7] text-xs font-bold flex items-center gap-2 border border-[#BAE6FD] shadow-2xs transition-all cursor-pointer"
          >
            <Bot className="w-4 h-4 text-[#0284C7]" />
            <span>Open Agentic RAG Co-Pilot</span>
          </button>
        </div>
      </div>

      {/* Tab A: Clean District Risk & Block SOP Matrix */}
      {activeTab === 'districts' ? (
        <DistrictRiskTable
          storm={currentStorm}
          dynamicMetrics={dynamicMetrics}
          userRole={userSession?.role}
        />
      ) : (
        /* Tab B: Coastal Surge Clearance Cross-Section + 3 Shelter Cards */
        <div className="space-y-6">
          {/* Coastal Surge Profile */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Waves className="w-4 h-4 text-[#0284C7]" />
                  <span>Coastal Surge Profile &amp; Shelter Vertical Clearance</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Comparing projected storm surge (+{surgeMeters}m MSL) against reinforced cyclone shelter deck elevations
                </p>
              </div>
              <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono tabular-nums text-xs font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                +{(Math.min(...tacticalShelters.map((s) => s.elevationMeters)) - surgeMeters).toFixed(1)}m Min Margin
              </span>
            </div>

            {(() => {
              const surgeHeightPct = Math.min(72, Math.max(16, (surgeMeters / maxElevMeters) * 100));
              return (
                <div className="relative h-52 rounded-xl overflow-hidden bg-gradient-to-b from-[#F0F9FF] via-white to-slate-50 border border-slate-200 px-4 pt-6 pb-7 flex items-end justify-between gap-4">
                  <div className="absolute inset-0 pointer-events-none flex flex-col justify-between pt-3 pb-7 px-4 text-[9px] font-mono tabular-nums text-slate-400">
                    <div className="border-b border-dashed border-slate-200 w-full">+20m MSL</div>
                    <div className="border-b border-dashed border-slate-200 w-full">+10m MSL</div>
                    <div className="border-b border-slate-300 w-full">0m MSL (Base Tide)</div>
                  </div>

                  {/* Live Surge Water Fill + Dashed Threshold Line */}
                  <div
                    className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-sky-200/80 via-sky-100/75 to-sky-50/50 border-t-2 border-dashed border-[#0284C7] transition-all duration-700 pointer-events-none"
                    style={{ height: `${surgeHeightPct}%` }}
                  />

                  {/* Live Projected Surge Label Positioned Above Dashed Surge Line in Left Margin */}
                  <div
                    className="absolute left-3 z-20 pointer-events-none transition-all duration-700"
                    style={{ bottom: `calc(${surgeHeightPct}% + 6px)` }}
                  >
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/95 backdrop-blur-xs border border-[#BAE6FD] shadow-2xs text-[10px] font-mono tabular-nums font-bold text-[#0284C7] whitespace-nowrap">
                      <Waves className="w-3 h-3 text-[#0284C7]" />
                      Live Projected Surge: +{surgeMeters}m MSL
                    </span>
                  </div>

                  <div className="relative z-10 w-full sm:pl-52 grid grid-cols-3 gap-3 sm:gap-4 items-end h-full pt-4">
                    {tacticalShelters.map((s) => {
                      const heightPct = Math.min(94, Math.round((s.elevationMeters / maxElevMeters) * 100));
                      const clearance = (s.elevationMeters - surgeMeters).toFixed(1);
                      return (
                        <div key={s.id} className="flex flex-col items-center justify-end h-full">
                          <div className="text-[10px] font-mono tabular-nums font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full mb-1 text-center">
                            +{clearance}m clear
                          </div>
                          <div
                            className="w-full max-w-[175px] rounded-t-xl bg-white border-2 border-emerald-400 shadow-xs p-2 flex flex-col justify-between transition-all duration-500"
                            style={{ height: `${heightPct}%` }}
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                              <span className="text-slate-900 font-bold">{s.id}</span>
                              <span className="text-[#0284C7] font-bold">{s.elevation}</span>
                            </div>
                            <div className="text-[10px] text-slate-600 truncate font-medium">{s.name}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 3 Shelter Capacity & Elevation Clearance Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {tacticalShelters.map((s) => {
              const pct = Math.min(100, Math.round((s.occupied / s.capacity) * 100));
              const isCritical = pct >= 90;
              const surgeRatioPct = Math.min(100, Math.round((surgeMeters / s.elevationMeters) * 100));
              const clearanceMeters = (s.elevationMeters - surgeMeters).toFixed(1);

              return (
                <div
                  key={s.id}
                  className={`bg-white border rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between space-y-4 transition-all duration-300 ${
                    s.isRerouted
                      ? 'border-[#BAE6FD] bg-[#F0F9FF]/40'
                      : s.receivingCount > 0
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono tabular-nums font-bold text-slate-500">
                        {s.id} · {s.elevation}
                      </span>
                      <h3 className="text-sm font-extrabold text-slate-900 mt-0.5">{s.name}</h3>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-bold shrink-0 border ${
                        isCritical
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : pct >= 75
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {pct}% Full
                    </span>
                  </div>

                  <div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-700 ease-out ${
                          isCritical ? 'bg-rose-500' : pct > 75 ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums mt-2">
                      <span>
                        <strong className="text-slate-900">{s.occupied.toLocaleString()}</strong> / {s.capacity.toLocaleString()}
                      </span>
                      <span className="text-emerald-700 font-semibold">{s.power}</span>
                    </div>
                    {s.receivingCount > 0 && (
                      <div className="mt-1.5 text-[11px] font-mono tabular-nums text-emerald-700 font-semibold">
                        +{s.receivingCount.toLocaleString()} overflow evacuees absorbed
                      </div>
                    )}
                  </div>

                  {/* Coastal Surge vs. Shelter Elevation (MSL) Bar */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="font-bold text-slate-600 flex items-center gap-1">
                        <Waves className="w-3 h-3 text-[#0284C7]" />
                        Surge +{surgeMeters}m vs. Deck +{s.elevationMeters}m
                      </span>
                      <span className="font-bold text-emerald-700">+{clearanceMeters}m Clear</span>
                    </div>
                    <div className="relative w-full h-2 bg-emerald-100 rounded-full overflow-hidden border border-emerald-200">
                      <div
                        className="h-full bg-[#0284C7] rounded-l-full transition-all duration-500"
                        style={{ width: `${surgeRatioPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      {currentStorm.basinId === 'nio' ? 'NDRF Medical Unit' : 'Emergency Medical Unit'}
                    </span>
                    {isCritical && !s.isRerouted ? (
                      <button
                        onClick={() => rerouteShelterOverflow(s.id)}
                        className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-mono text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        Auto-Reroute Overflow
                      </button>
                    ) : s.isRerouted ? (
                      <span className="text-[11px] font-mono tabular-nums text-[#0284C7] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Diverted (-{s.transferredCount})
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono text-emerald-700 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Intake Active
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Agentic AI RAG Co-Pilot Strictly Inside Slide-Over Drawer */}
      <SlideOverDrawer
        isOpen={isRagDrawerOpen}
        onClose={() => setIsRagDrawerOpen(false)}
        title="Agentic AI Command Co-Pilot (MET-RAG)"
        subtitle="Natural language track-shift simulator and OASIS CAP v1.2 XML synthesizer"
        badge="RAG LIVE"
        widthClass="max-w-3xl"
      >
        <AgenticCommandPanel
          storm={currentStorm}
          metrics={dynamicMetrics}
          vectorShift={vectorShift}
          onApplyShift={applyTrackShift}
          onResetShift={resetTrackShift}
          onOpenDSS={() => setIsDSSModalOpen(true)}
        />
      </SlideOverDrawer>
    </div>
  );
};
