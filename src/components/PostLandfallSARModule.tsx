import React, { useState, useMemo, useEffect } from 'react';
import { CycloneData } from '../types/cyclone';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { chakraApi } from '../services/chakraApi';
import { buildRegionalSarGrids } from '../data/regionalPresets';
import {
  ScanSearch,
  Satellite,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Building,
  Cpu,
  Send,
  Clock
} from 'lucide-react';

interface PostLandfallSARModuleProps {
  storm: CycloneData;
}

interface SARGridCell {
  id: string;
  sectorCode: string;
  shortLabel: string;
  canvasStat: string;
  coords: string;
  damageClass: 'DESTROYED_INFRA' | 'SEVERE_FLOOD';
  floodDepthMeters: number;
  collapsedStructures: number;
  strandedEstimate: number;
  confidence: number;
  priority: 'P1_IMMEDIATE_HELI_SAR' | 'P2_BOAT_RESCUE';
}

export const PostLandfallSARModule: React.FC<PostLandfallSARModuleProps> = ({ storm }) => {
  const { showActionToast } = useChakraGlobal();
  const [sliderPos, setSliderPos] = useState<number>(55);
  const [selectedFilter, setSelectedFilter] = useState<'ALL' | 'DESTROYED_INFRA' | 'SEVERE_FLOOD'>('ALL');
  const [dispatchedCells, setDispatchedCells] = useState<Record<string, string | null>>({});
  const [isRunningInference, setIsRunningInference] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    chakraApi.getSarDispatches(storm.id).then((resp) => {
      if (!mounted || !resp?.dispatches) return;
      const hydrated: Record<string, string | null> = {};
      resp.dispatches.forEach((d) => {
        hydrated[d.grid_id] = d.dispatched_at_utc
          ? d.dispatched_at_utc.slice(11, 19) + ' UTC'
          : 'Synced';
      });
      setDispatchedCells(hydrated);
    });
    return () => {
      mounted = false;
    };
  }, [storm.id]);

  const sarGrids: SARGridCell[] = useMemo(() => buildRegionalSarGrids(storm), [storm]);

  const filteredGrids = sarGrids.filter(
    (g) => selectedFilter === 'ALL' || g.damageClass === selectedFilter
  );

  const activeDispatchCount = sarGrids.filter((g) => Boolean(dispatchedCells[g.id])).length;
  const strandedCovered = sarGrids.reduce(
    (acc, g) => acc + (dispatchedCells[g.id] ? g.strandedEstimate : 0),
    0
  );
  const totalStranded = sarGrids.reduce((acc, g) => acc + g.strandedEstimate, 0);

  const toggleDispatch = (cell: SARGridCell, forceUndo = false) => {
    const currentlyDispatched = Boolean(dispatchedCells[cell.id]);
    const nextActive = forceUndo ? false : !currentlyDispatched;
    const nowUtc = nextActive ? new Date().toISOString().slice(11, 19) + ' UTC' : null;

    setDispatchedCells((prev) => ({
      ...prev,
      [cell.id]: nowUtc
    }));

    chakraApi.persistSarDispatch(
      storm.id,
      cell.id,
      cell.damageClass,
      cell.strandedEstimate,
      nextActive
    );

    if (nextActive) {
      showActionToast(
        `SAR Unit Dispatched to ${cell.id} (${cell.strandedEstimate} est. stranded)`,
        () => toggleDispatch(cell, true)
      );
    }
  };

  const triggerReInference = async () => {
    setIsRunningInference(true);
    await chakraApi.runSarAnalysis(storm.id);
    setTimeout(() => setIsRunningInference(false), 450);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] overflow-hidden">
      {/* Module Header */}
      <div className="bg-slate-50 border-b border-slate-200 text-slate-900 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            <ScanSearch className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                POST-LANDFALL SAR VISION MODULE (SIAMESE U-NET + SENTINEL-1 C-BAND SAR)
              </h3>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-mono text-[10px] font-bold">
                xBD + FLOOD-SEG v3.1
              </span>
            </div>
            <p className="text-xs text-slate-500">
              All-weather cloud-penetrating Synthetic Aperture Radar change detection &amp; automated Search-and-Rescue grid prioritization
            </p>
          </div>
        </div>

        <button
          onClick={triggerReInference}
          className="px-3.5 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
        >
          <Cpu className={`w-3.5 h-3.5 ${isRunningInference ? 'animate-spin' : ''}`} />
          <span>{isRunningInference ? 'Running Siamese U-Net...' : 'Re-Run Bi-Temporal CV Pass'}</span>
        </button>
      </div>

      {/* Pipeline & Active Rescue Counters Bar */}
      <div className="bg-white border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="flex items-center gap-1.5">
            <Satellite className="w-3.5 h-3.5 text-[#0284C7]" /> Sentinel-1 GRD (10m)
          </span>
          <span className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-500" /> Siamese U-Net xBD
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="px-2.5 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 font-bold">
            Active SAR Units: <strong className="text-emerald-700">{activeDispatchCount}</strong> / {sarGrids.length}
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700 font-bold">
            Stranded Covered: <strong className="text-[#0284C7]">{strandedCovered.toLocaleString()}</strong> / {totalStranded.toLocaleString()} pax
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5">
        {/* Left 6 Cols: Clean Status Bar + Non-Colliding Pre/Post Split Canvas */}
        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700 uppercase tracking-wider">
              Bi-Temporal SAR Backscatter &amp; CV Damage Overlay
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              Split Compare: <strong className="text-[#0284C7]">{sliderPos}% Post-Landfall</strong>
            </span>
          </div>

          {/* Clean Telemetry Status Bar ABOVE the Canvas */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 border border-slate-200 text-slate-700 px-3 py-2 rounded-xl text-[10px] font-mono tabular-nums">
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
              PRE-LANDFALL T-48h (14,820 Bldgs)
            </span>
            <span className="text-[#0284C7] font-semibold">
              Pass: T+02h · Cloud Cover: 100% Penetrated
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
              POST-LANDFALL SAR (VV/VH)
            </span>
          </div>

          {/* Interactive Split Canvas using CSS clip-path */}
          <div className="relative h-64 rounded-xl overflow-hidden border border-slate-200 bg-[#F1F5F9] select-none">
            {/* Base Layer: Post-Landfall SAR + Highlighted Flooded & Destroyed Grids */}
            <div className="absolute inset-0 bg-gradient-to-br from-slate-100 via-[#F8FAFC] to-[#F0F9FF] p-4 flex flex-col justify-between">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-auto">
                {sarGrids.map((cell) => {
                  const isMatch = selectedFilter === 'ALL' || cell.damageClass === selectedFilter;
                  const isDispatched = Boolean(dispatchedCells[cell.id]);
                  const isDestroyed = cell.damageClass === 'DESTROYED_INFRA';

                  return (
                    <div
                      key={cell.id}
                      className={`h-28 rounded-lg border-2 p-2 flex flex-col justify-between transition-all bg-white shadow-xs ${
                        isMatch ? 'opacity-100 scale-100' : 'opacity-30 scale-95'
                      } ${
                        isDispatched
                          ? 'border-emerald-400 bg-emerald-50/70 ring-2 ring-emerald-200'
                          : isDestroyed
                          ? 'border-rose-300 bg-rose-50/80'
                          : 'border-[#BAE6FD] bg-[#F0F9FF]/90'
                      }`}
                    >
                      <span
                        className={`font-mono tabular-nums text-[9px] font-black px-1.5 py-0.5 rounded truncate border ${
                          isDispatched
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : isDestroyed
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : 'bg-sky-100 text-[#0284C7] border-[#BAE6FD]'
                        }`}
                      >
                        {cell.id} · {cell.shortLabel}
                      </span>
                      <div className="space-y-0.5">
                        <span className="font-mono tabular-nums text-[10px] text-slate-900 font-bold block leading-tight">
                          {cell.canvasStat}
                        </span>
                        {isDispatched && (
                          <span className="font-mono text-[9px] text-emerald-700 font-bold block">
                            UNIT EN ROUTE
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Destroyed Infra (xBD L4)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0284C7] inline-block" /> Flooded Grid (&lt;-18 dB)
                </span>
              </div>
            </div>

            {/* Clipped Overlay Layer: Pre-Landfall Baseline Imagery */}
            <div
              className="absolute inset-0 bg-gradient-to-br from-emerald-50 via-[#F8FAFC] to-slate-100 p-4 flex flex-col justify-between pointer-events-none"
              style={{ clipPath: `inset(0 ${sliderPos}% 0 0)` }}
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-auto">
                {sarGrids.map((cell) => (
                  <div
                    key={cell.id}
                    className="h-28 rounded-lg border border-emerald-200 bg-white/90 p-2 flex flex-col justify-between font-mono text-[10px] text-emerald-800 shadow-xs"
                  >
                    <span className="text-[9px] font-bold text-emerald-700">{cell.id}</span>
                    <span>Baseline Nominal</span>
                  </div>
                ))}
              </div>
              <div className="text-[10px] font-mono font-semibold text-emerald-700">
                Sentinel-2 + SAR T-48h Pre-Event Reference
              </div>
            </div>

            {/* Clean Vertical Split Divider Line */}
            <div
              className="absolute inset-y-0 w-0.5 bg-[#0284C7] shadow-[0_0_8px_rgba(2,132,199,0.5)] pointer-events-none"
              style={{ left: `${100 - sliderPos}%` }}
            />
          </div>

          {/* Comparison Slider Control */}
          <div className="flex items-center gap-3 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <span className="text-[11px] font-mono font-bold text-emerald-700">Pre-Cyclone</span>
            <input
              type="range"
              min={5}
              max={95}
              value={sliderPos}
              onChange={(e) => setSliderPos(Number(e.target.value))}
              className="flex-1 accent-[#0284C7] cursor-pointer"
            />
            <span className="text-[11px] font-mono font-bold text-rose-700">Post-Cyclone CV Mask</span>
          </div>
        </div>

        {/* Right 6 Cols: Actionable SAR Priority Grid Feed */}
        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Prioritized Search &amp; Rescue Target Grids
            </span>
            <div className="flex items-center gap-1.5">
              {(['ALL', 'DESTROYED_INFRA', 'SEVERE_FLOOD'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setSelectedFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-all border ${
                    selectedFilter === f
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f === 'ALL' ? 'All Grids' : f === 'DESTROYED_INFRA' ? 'Destroyed Infra' : 'Flooded Grids'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {filteredGrids.map((cell) => {
              const dispatchedAt = dispatchedCells[cell.id];
              const isDispatched = Boolean(dispatchedAt);
              return (
                <div
                  key={cell.id}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isDispatched
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-slate-200 hover:border-slate-300 bg-slate-50/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-mono text-[10px] font-bold">
                        {cell.id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                          cell.damageClass === 'DESTROYED_INFRA'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        }`}
                      >
                        {cell.damageClass === 'DESTROYED_INFRA' ? 'COLLAPSED STRUCTURES' : 'DEEP FLOOD INUNDATION'}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500">
                        CV Conf: <strong>{cell.confidence}%</strong>
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-slate-900">{cell.sectorCode}</h4>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600">
                      <span className="flex items-center gap-1">
                        <Droplets className="w-3 h-3 text-[#0284C7]" /> Flood: <strong>{cell.floodDepthMeters}m</strong>
                      </span>
                      <span className="flex items-center gap-1">
                        <Building className="w-3 h-3 text-rose-600" /> Collapsed: <strong>{cell.collapsedStructures}</strong>
                      </span>
                      <span className="flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-600" /> Est. Stranded: <strong>{cell.strandedEstimate}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end justify-between gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono tabular-nums text-slate-500">{cell.coords}</span>
                    <button
                      onClick={() => toggleDispatch(cell)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
                        isDispatched
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                          : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 shadow-xs'
                      }`}
                    >
                      {isDispatched ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>DISPATCHED · UNIT EN ROUTE</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Dispatch SAR ({cell.priority.split('_')[0]})</span>
                        </>
                      )}
                    </button>
                    {isDispatched && (
                      <span className="text-[10px] font-mono tabular-nums text-emerald-700 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Dispatched @ {dispatchedAt}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
