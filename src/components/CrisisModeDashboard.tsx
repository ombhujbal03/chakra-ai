import React from 'react';
import { CycloneData } from '../types/cyclone';
import { DynamicStormMetrics } from '../hooks/useRealtimeStormMetrics';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { getRegionalPreset } from '../data/regionalPresets';
import { computeHurrevacTiming, formatHoursMinutes } from '../utils/hurrevac';
import {
  AlertOctagon,
  Siren,
  Navigation,
  Users,
  Building2,
  CheckCircle2,
  Radio,
  Truck,
  ArrowUpRight,
  Clock,
  Wind,
  Waves
} from 'lucide-react';

interface CrisisModeDashboardProps {
  storm: CycloneData;
  metrics: DynamicStormMetrics;
  onExitCrisisMode: () => void;
  onOpenDSS: () => void;
}

interface EvacuationRoute {
  id: string;
  corridorName: string;
  originSector: string;
  destinationHub: string;
  status: 'CONTRAFLOW_ACTIVE' | 'CONGESTED_REROUTE' | 'CLEAR_HIGH_SPEED';
  throughputPerHour: number;
  etaMinutes: number;
  windCutoffRemainingMin: number;
}

export const CrisisModeDashboard: React.FC<CrisisModeDashboardProps> = ({
  storm,
  metrics,
  onExitCrisisMode,
  onOpenDSS
}) => {
  const {
    shelters,
    rerouteShelterOverflow,
    deployedDistricts,
    toggleDistrictDeployment
  } = useChakraGlobal();

  const regionalPreset = getRegionalPreset(storm.basinId);
  const evacuationRoutes: EvacuationRoute[] = regionalPreset.corridors.map((corridor, idx) => ({
    id: corridor.id,
    corridorName: corridor.corridorName,
    originSector: corridor.originSector,
    destinationHub: corridor.destinationHub,
    status: idx === 0 ? 'CONTRAFLOW_ACTIVE' : idx === 1 ? 'CONGESTED_REROUTE' : 'CLEAR_HIGH_SPEED',
    throughputPerHour: corridor.baseThroughput,
    etaMinutes: corridor.etaMin,
    windCutoffRemainingMin: Math.max(
      30 + idx * 15,
      metrics.estimatedTimeToLandfallHours * 60 - (180 + idx * 15)
    )
  }));

  const hurrevacCountdowns = (storm.districtImpacts || []).slice(0, 3).map((d, idx) => ({
    district: d,
    timing: computeHurrevacTiming(
      storm,
      d,
      idx,
      metrics,
      evacuationRoutes[idx]?.throughputPerHour
    )
  }));

  const handleReroute = (shelterId: string) => {
    rerouteShelterOverflow(shelterId);
  };

  const formatNumber = (n: number) => n.toLocaleString();

  return (
    <div className="bg-white text-slate-900 rounded-2xl border border-rose-200 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] overflow-hidden">
      {/* Top Crisis Mode Command Bar — Crisp Rose-Tinted White Header Banner (Single Exit button) */}
      <div className="bg-rose-50 px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-rose-200">
        <div className="flex items-center space-x-3">
          <div className="w-11 h-11 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center animate-pulse">
            <Siren className="w-6 h-6 text-rose-600" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 bg-white text-rose-700 font-mono text-[10px] font-black uppercase tracking-widest rounded border border-rose-200">
                NDRF / SDMA TACTICAL OVERRIDE
              </span>
              <span className="text-xs font-mono font-bold text-rose-700">
                HIGH-CONTRAST EVACUATION DISPATCH ACTIVE
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase mt-0.5">
              CRISIS COMMAND · {storm.name} ({storm.categoryCode})
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onOpenDSS}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wide flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
          >
            <Radio className="w-4 h-4" />
            <span>Broadcast CAP v1.2 Siren</span>
          </button>
          <button
            onClick={onExitCrisisMode}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs cursor-pointer transition-colors"
          >
            Exit Crisis Mode
          </button>
        </div>
      </div>

      {/* 4 High-Contrast Tactical KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-5 bg-[#F8FAFC] border-b border-slate-200">
        <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between text-rose-700 text-xs font-black uppercase tracking-wider">
            <span>Population at Risk</span>
            <Users className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-3xl font-black font-mono tabular-nums text-slate-900 mt-1">
            {formatNumber(metrics.totalPopulationAtRisk)}
          </div>
          <div className="text-xs font-mono tabular-nums text-emerald-700 font-semibold mt-1">
            Evacuated: {formatNumber(metrics.evacuatedCount)} ({Math.round((metrics.evacuatedCount / metrics.totalPopulationAtRisk) * 100)}%)
          </div>
        </div>

        <div className="bg-white border border-amber-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between text-amber-700 text-xs font-black uppercase tracking-wider">
            <span>Peak Destructive Gusts</span>
            <Wind className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-black font-mono tabular-nums text-slate-900 mt-1">
            {metrics.peakGustsKt} kt <span className="text-base text-amber-700">({metrics.peakGustsKmh} km/h)</span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
            Sustained Core: {metrics.peakSustainedWindKt} kt
          </div>
        </div>

        <div className="bg-white border border-[#BAE6FD] rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between text-[#0284C7] text-xs font-black uppercase tracking-wider">
            <span>Projected Storm Surge</span>
            <Waves className="w-4 h-4 text-[#0284C7]" />
          </div>
          <div className="text-3xl font-black font-mono tabular-nums text-slate-900 mt-1">
            +{metrics.projectedSurgeMeters} m <span className="text-sm text-[#0284C7]">MSL</span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
            Critical Blocks Inundated: {metrics.criticalBlocksCount}
          </div>
        </div>

        <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)]">
          <div className="flex items-center justify-between text-emerald-700 text-xs font-black uppercase tracking-wider">
            <span>50-kt Wind Cutoff Window</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-black font-mono tabular-nums text-slate-900 mt-1">
            T - {metrics.estimatedTimeToLandfallHours}h 00m
          </div>
          <div className="text-xs font-mono text-amber-700 font-semibold mt-1">
            Suspend Convoy Movement at T-3h
          </div>
        </div>
      </div>

      {/* HURREVAC Latest Evacuation Start Countdown Strip */}
      {hurrevacCountdowns.length > 0 && (
        <div className="px-5 py-3.5 bg-white border-b border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3">
          {hurrevacCountdowns.map(({ district, timing }) => (
            <div
              key={district.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900 truncate">{district.district}</span>
                <span className="text-[10px] font-mono tabular-nums text-slate-500">
                  34kt: {formatHoursMinutes(timing.galeOnsetHours)} · Clear: {formatHoursMinutes(timing.clearanceHoursNeeded)}
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums font-bold border w-fit ${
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
          ))}
        </div>
      )}

      {/* Main Tactical Grid: 1) Live Evacuation Routes & 2) Real-Time Shelter Capacity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 bg-white">
        {/* Left 7 Cols: Live Evacuation Corridors */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-700 flex items-center gap-2">
              <Navigation className="w-4 h-4 text-amber-600" />
              <span>1. Live Evacuation Corridors &amp; Contraflow Status</span>
            </h3>
            <span className="text-xs font-mono text-slate-500">NHAI / Police Telemetry Sync</span>
          </div>

          <div className="space-y-3">
            {evacuationRoutes.map((route) => (
              <div
                key={route.id}
                className={`p-4 rounded-xl border transition-all ${
                  route.status === 'CONGESTED_REROUTE'
                    ? 'bg-amber-50/60 border-amber-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-900 font-mono text-xs font-bold">
                      {route.id}
                    </span>
                    <span className="font-bold text-sm text-slate-900">{route.corridorName}</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase border ${
                      route.status === 'CONTRAFLOW_ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : route.status === 'CONGESTED_REROUTE'
                        ? 'bg-amber-50 text-amber-700 border-amber-200 animate-pulse'
                        : 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                    }`}
                  >
                    {route.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="mt-2.5 text-xs text-slate-600 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-mono">Origin Sector</span>
                    <strong className="text-slate-900">{route.originSector}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-mono">Destination Safe Hub</span>
                    <strong className="text-emerald-700">{route.destinationHub}</strong>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span className="text-slate-600">
                    Flow: <strong className="text-slate-900">{route.throughputPerHour} pax/hr</strong>
                  </span>
                  <span className="text-[#0284C7]">
                    Transit ETA: <strong>{route.etaMinutes} min</strong>
                  </span>
                  <span className="text-amber-700 font-bold">
                    Corridor Closes in: {route.windCutoffRemainingMin} min
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right 5 Cols: Real-Time Shelter Capacity */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wider text-emerald-700 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-600" />
              <span>2. Real-Time Shelter Capacity Matrix</span>
            </h3>
            <span className="text-xs font-mono text-slate-500">Auto-Reroute &gt;90%</span>
          </div>

          <div className="space-y-3">
            {shelters.map((s) => {
              const pct = Math.min(100, Math.round((s.occupied / s.capacity) * 100));
              const isCritical = pct >= 90;

              return (
                <div
                  key={s.id}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isCritical
                      ? 'bg-rose-50/50 border-rose-200'
                      : s.receivingCount > 0
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono tabular-nums text-[10px] text-slate-500">{s.id} · {s.elevation}</span>
                      <h4 className="font-bold text-sm text-slate-900">{s.name}</h4>
                    </div>
                    <span
                      className={`font-mono tabular-nums text-xs font-black px-2.5 py-0.5 rounded-full shrink-0 border ${
                        isCritical
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {pct}% FULL
                    </span>
                  </div>

                  {/* Occupancy Bar */}
                  <div className="w-full h-2.5 bg-slate-200/70 rounded-full overflow-hidden my-2.5">
                    <div
                      className={`h-full transition-all duration-500 ${
                        isCritical ? 'bg-rose-500' : pct > 75 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                    <span>
                      Occupied: <strong className="text-slate-900">{s.occupied.toLocaleString()}</strong> / {s.capacity.toLocaleString()}
                      {s.receivingCount > 0 && (
                        <span className="text-emerald-700 font-semibold ml-1.5">(+{s.receivingCount} rerouted)</span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-emerald-700 font-semibold">{s.power}</span>
                      {isCritical && !s.isRerouted && (
                        <button
                          onClick={() => handleReroute(s.id)}
                          className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10px] uppercase cursor-pointer"
                        >
                          Reroute Overflow
                        </button>
                      )}
                      {s.isRerouted && (
                        <span className="text-[#0284C7] font-bold">✓ Convoy Diverted (-{s.transferredCount})</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Section: 3. Granular District & Block Red Alerts */}
      <div className="p-5 pt-4 bg-[#F8FAFC] border-t border-slate-200">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-black uppercase tracking-wider text-rose-700 flex items-center gap-2">
            <AlertOctagon className="w-4 h-4 text-rose-600" />
            <span>3. Granular District Red Alerts &amp; Zero-Hour Directives</span>
          </h3>
          <span className="text-xs font-mono font-bold text-rose-700">MANDATORY CLEARANCE ORDER</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {storm.districtImpacts.map((d, index) => {
            const isSent = Boolean(deployedDistricts[d.district]);
            return (
              <div
                key={index}
                className={`rounded-2xl p-4 flex flex-col justify-between border shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] transition-all ${
                  isSent
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : 'bg-white border-rose-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-mono text-[10px] font-black uppercase">
                      {d.alertLevel} ALERT
                    </span>
                    <span className="font-mono tabular-nums text-xs text-amber-700 font-bold">
                      Gusts: {d.peakGustsKmh} km/h
                    </span>
                  </div>
                  <h4 className="text-base font-black text-slate-900">{d.district} ({d.state})</h4>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {d.evacuationDirective}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                  <div className="text-xs font-mono tabular-nums">
                    <span className="text-slate-500 block text-[10px]">EXPOSED POP.</span>
                    <strong className="text-slate-900">{d.populationM.toFixed(2)}M ({Math.round(d.populationM * 10)} Lakh)</strong>
                  </div>

                  <button
                    onClick={() => toggleDistrictDeployment(d.district)}
                    className={`px-3 py-1.5 rounded-lg font-mono text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer transition-all border ${
                      isSent
                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                        : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 shadow-xs'
                    }`}
                  >
                    {isSent ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>SIREN ACTIVE · NDRF DEPLOYED</span>
                      </>
                    ) : (
                      <>
                        <Truck className="w-3.5 h-3.5" />
                        <span>Deploy NDRF &amp; Siren</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
