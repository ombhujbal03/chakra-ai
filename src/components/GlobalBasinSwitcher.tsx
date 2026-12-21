import React from 'react';
import { BASINS_CONFIG } from '../data/globalBasins';
import { GlobalBasinId, CycloneData } from '../types/cyclone';
import { formatFixAgeLabel } from '../services/liveGlobalCyclones';
import { Globe, RefreshCw, ShieldAlert, ShieldCheck, Clock } from 'lucide-react';

interface GlobalBasinSwitcherProps {
  selectedBasinFilter: GlobalBasinId | 'all';
  onSelectBasinFilter: (basinId: GlobalBasinId | 'all') => void;
  liveCyclones: CycloneData[];
  archivedStaleCount?: number;
  selectedStormId: string | null;
  onSelectStorm: (stormId: string | null) => void;
  isLoadingLive: boolean;
  lastSyncUtc: string | null;
  onRefresh: () => void;
}

const BASIN_DISPLAY_LABELS: Record<GlobalBasinId, { code: string; shortName: string }> = {
  nio: { code: 'IN', shortName: 'North Indian' },
  natl: { code: 'US', shortName: 'N. Atlantic' },
  wnp: { code: 'JP', shortName: 'W. Pacific' },
  swio: { code: 'FR', shortName: 'SW Indian' },
  aus: { code: 'AU', shortName: 'Aus / S. Pacific' }
};

export const GlobalBasinSwitcher: React.FC<GlobalBasinSwitcherProps> = ({
  selectedBasinFilter,
  onSelectBasinFilter,
  liveCyclones,
  archivedStaleCount = 0,
  selectedStormId,
  onSelectStorm,
  isLoadingLive,
  lastSyncUtc,
  onRefresh
}) => {
  return (
    <div className="bg-slate-50/80 border-b border-slate-200 relative z-20">
      <div className="max-w-7xl mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Clean Wrapping Basin Pills (No horizontal scrollbar or clipping) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono text-slate-500 uppercase tracking-wider font-bold flex items-center gap-1 mr-1 whitespace-nowrap">
            <Globe className="w-3.5 h-3.5 text-[#0284C7]" /> Basins:
          </span>

          <button
            onClick={() => onSelectBasinFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer ${
              selectedBasinFilter === 'all'
                ? 'bg-[#F0F9FF] border-[#BAE6FD] text-sky-900 shadow-2xs'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            All Global
          </button>

          {(Object.keys(BASINS_CONFIG) as GlobalBasinId[]).map((basinKey) => {
            const isSelected = selectedBasinFilter === basinKey;
            const display = BASIN_DISPLAY_LABELS[basinKey];
            return (
              <button
                key={basinKey}
                onClick={() => onSelectBasinFilter(basinKey)}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer ${
                  isSelected
                    ? 'bg-[#F0F9FF] border-[#BAE6FD] text-sky-900 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <span className="text-[10px] font-mono font-bold text-[#0284C7]">{display.code}</span>
                <span className="text-slate-300">·</span>
                <span>{display.shortName}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Single Clean Non-Overlapping Active-Storm Status Cluster */}
        <div className="flex items-center gap-2 flex-wrap">
          {isLoadingLive ? (
            <span className="px-3 py-1.5 rounded-full bg-white text-slate-600 border border-slate-200 text-xs font-mono flex items-center gap-1.5">
              <RefreshCw className="w-3 h-3 animate-spin text-[#0284C7]" />
              <span>Running Multi-Source Consensus...</span>
            </span>
          ) : liveCyclones.length === 0 ? (
            <>
              <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>
                  0 Active Global Cyclones ·{' '}
                  {selectedBasinFilter === 'all' ? 'All Basins Quiet' : `${BASIN_DISPLAY_LABELS[selectedBasinFilter].shortName} Quiet`}
                </span>
              </span>
              {archivedStaleCount > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-mono tabular-nums whitespace-nowrap">
                  {archivedStaleCount} Stale (&gt;36h) Archived
                </span>
              )}
            </>
          ) : (
            <>
              <span className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-mono tabular-nums font-bold flex items-center gap-1.5 whitespace-nowrap">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>
                  {liveCyclones.length} Active {liveCyclones.length === 1 ? 'Global Cyclone' : 'Global Cyclones'}
                </span>
              </span>

              {liveCyclones.map((storm) => {
                const isSelected = selectedStormId === storm.id;
                const isGenesis = storm.liveGenesisStage === 'GENESIS_WATCH';
                const status = storm.consensusStatus || 'UNCONFIRMED';
                const votes = storm.consensusVotes ?? 1;
                const total = storm.consensusTotalSources ?? 4;
                const fixAgeLabel = formatFixAgeLabel(storm.fixAgeHours, storm.lastFixIso);
                const consensusBadgeCls =
                  status === 'VERIFIED_LIVE'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : status === 'LIKELY_ACTIVE'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200';
                const consensusText =
                  status === 'VERIFIED_LIVE'
                    ? `Verified Live · ${votes}/${total}`
                    : status === 'LIKELY_ACTIVE'
                    ? `Likely Active · ${votes}/${total}`
                    : `Unconfirmed · ${votes}/${total}`;

                return (
                  <button
                    key={storm.id}
                    onClick={() => onSelectStorm(storm.id)}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer ${
                      isSelected
                        ? isGenesis
                          ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-2xs'
                          : 'bg-rose-50 border-rose-300 text-rose-900 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        status === 'UNCONFIRMED'
                          ? 'bg-slate-400'
                          : isGenesis
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-rose-500'
                      }`}
                    />
                    <span>{storm.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white text-slate-700 font-mono tabular-nums font-bold border border-slate-200">
                      {storm.maxSustainedWindKt} kt · {storm.categoryCode}
                    </span>
                    <span
                      className={`hidden sm:inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border font-mono tabular-nums font-semibold ${consensusBadgeCls}`}
                    >
                      <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                      <span>{consensusText}</span>
                    </span>
                    <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-slate-500 font-mono tabular-nums">
                      <Clock className="w-2.5 h-2.5 shrink-0" />
                      <span>{fixAgeLabel}</span>
                    </span>
                  </button>
                );
              })}
            </>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoadingLive}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-mono tabular-nums flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title={lastSyncUtc ? `Last live sync: ${lastSyncUtc}` : 'Refresh live global storm feed'}
          >
            <RefreshCw className={`w-3 h-3 ${isLoadingLive ? 'animate-spin' : ''}`} />
            <span>{lastSyncUtc || 'Sync'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
