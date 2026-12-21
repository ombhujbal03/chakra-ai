import React, { useMemo, useState } from 'react';
import { HISTORICAL_CYCLONES } from '../data/globalBasins';
import { getMergedHistoricalCyclones } from '../services/cycloneArchiveStore';
import { CycloneData, GlobalBasinId } from '../types/cyclone';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { GISMap } from '../components/GISMap';
import {
  Archive,
  Wind,
  Gauge,
  Users,
  Calendar,
  MapPin,
  ArrowLeft,
  ShieldAlert,
  ScanSearch,
  BookOpen,
  Satellite
} from 'lucide-react';

const BASIN_FILTERS: { id: GlobalBasinId | 'all'; label: string }[] = [
  { id: 'all', label: 'All Basins' },
  { id: 'nio', label: 'IN · North Indian' },
  { id: 'natl', label: 'US · N. Atlantic' },
  { id: 'wnp', label: 'JP · W. Pacific' },
  { id: 'swio', label: 'FR · SW Indian' },
  { id: 'aus', label: 'AU · Australian' }
];

export const HistoricalCyclonesView: React.FC = () => {
  const { loadHistoricalDrill, liveCyclones } = useChakraGlobal();
  const allHistorical = useMemo(
    () => Object.values(getMergedHistoricalCyclones(liveCyclones)),
    [liveCyclones, HISTORICAL_CYCLONES]
  );

  const [basinFilter, setBasinFilter] = useState<GlobalBasinId | 'all'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedStorm, setSelectedStorm] = useState<CycloneData | null>(null);

  const years = useMemo(() => {
    const set = new Set<number>();
    allHistorical.forEach((s) => {
      if (s.archiveMetadata?.year) set.add(s.archiveMetadata.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [allHistorical]);

  const filteredList = useMemo(() => {
    return allHistorical.filter((storm) => {
      if (basinFilter !== 'all' && storm.basinId !== basinFilter) return false;
      if (yearFilter !== 'all' && String(storm.archiveMetadata?.year) !== yearFilter) return false;
      if (categoryFilter === 'extreme' && storm.maxSustainedWindKt < 120) return false;
      if (categoryFilter === 'major' && (storm.maxSustainedWindKt < 85 || storm.maxSustainedWindKt >= 120)) return false;
      return true;
    });
  }, [allHistorical, basinFilter, yearFilter, categoryFilter]);

  if (selectedStorm) {
    const meta = selectedStorm.archiveMetadata;
    return (
      <div className="space-y-6">
        {/* Back & Drill Action Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setSelectedStorm(null)}
              className="text-xs font-bold text-[#0284C7] hover:underline flex items-center gap-1.5 mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Past Cyclones Archive</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-bold">
                ARCHIVE · {meta?.year || 'BENCHMARK'}
              </span>
              {meta?.autoArchived && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-bold">
                  Auto-Archived · Live Feed
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-mono text-[10px] font-bold">
                {selectedStorm.categoryCode} · {selectedStorm.basinName}
              </span>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              {selectedStorm.name} — Historical Case Study &amp; Track Replay
            </h2>
            <p className="text-xs text-slate-500">
              {meta?.landfallDate} · {selectedStorm.agencyName} ({selectedStorm.rsmcName})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadHistoricalDrill(selectedStorm.id, '/tactical')}
              className="px-4 py-2.5 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-2 shadow-2xs transition-all cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Run Evacuation Drill</span>
            </button>
            <button
              type="button"
              onClick={() => loadHistoricalDrill(selectedStorm.id, '/recovery')}
              className="px-4 py-2.5 rounded-xl bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
            >
              <ScanSearch className="w-4 h-4" />
              <span>Inspect SAR Post-Mortem</span>
            </button>
          </div>
        </div>

        {/* 4 Case Study Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1">
            <div className="text-[11px] font-mono font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Peak Sustained Wind</span>
              <Wind className="w-4 h-4 text-[#0284C7]" />
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-slate-900">
              {selectedStorm.maxSustainedWindKt} kt
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Gusts {selectedStorm.gustWindKt} kt ({selectedStorm.dvorakRating})
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1">
            <div className="text-[11px] font-mono font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Min Central Pressure</span>
              <Gauge className="w-4 h-4 text-[#0284C7]" />
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-slate-900">
              {selectedStorm.centralPressureHpa} hPa
            </div>
            <div className="text-xs text-slate-500">
              {selectedStorm.classificationScaleName}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1">
            <div className="text-[11px] font-mono font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Affected Population</span>
              <Users className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-xl font-black font-mono tabular-nums text-rose-700">
              {meta?.affectedPopulation || 'N/A'}
            </div>
            <div className="text-xs text-slate-500">
              {selectedStorm.districtImpacts.length} Coastal Districts / Counties
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1">
            <div className="text-[11px] font-mono font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Landfall Corridor</span>
              <MapPin className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-sm font-bold text-slate-900 leading-snug">
              {selectedStorm.landfallLocationText}
            </div>
            <div className="text-xs text-slate-500 font-mono">
              {selectedStorm.landfallWindowText}
            </div>
          </div>
        </div>

        {/* Historical Track Replay Map + Post-Mortem Insights */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <GISMap storm={selectedStorm} heightClass="h-[480px]" />
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-5">
            <div className="space-y-1.5">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Satellite className="w-4 h-4 text-[#0284C7]" />
                <span>Post-Storm Satellite &amp; SAR Report</span>
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {meta?.sarPostMortem}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] space-y-1.5">
              <div className="text-[11px] font-mono font-bold text-[#0284C7] uppercase flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" /> Operational Case Lesson
              </div>
              <p className="text-xs text-slate-800 leading-relaxed font-medium">
                {meta?.keyLessons}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono font-bold text-slate-500 uppercase">
                Peak Recorded Sector Impacts
              </div>
              {selectedStorm.districtImpacts.slice(0, 3).map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{d.district}</div>
                    <div className="text-[11px] text-slate-500">{d.state}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-bold text-rose-700">{d.peakGustsKmh} km/h</div>
                    <div className="text-[10px] text-slate-500">Surge {d.stormSurgeM}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                PAST CYCLONES ARCHIVE
              </span>
              <span className="text-xs font-mono text-slate-500">
                Historical Case Studies &amp; Evacuation Drills
              </span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight mt-1 flex items-center gap-2">
              <Archive className="w-5 h-5 text-[#0284C7]" />
              <span>Historical Benchmark Cyclones (2020–2026)</span>
            </h2>
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-500 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 self-start sm:self-auto">
            Showing {filteredList.length} of {allHistorical.length} archived storms
          </span>
        </div>

        {/* Basin + Year + Category Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {BASIN_FILTERS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBasinFilter(b.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                  basinFilter === b.id
                    ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-mono text-xs cursor-pointer"
            >
              <option value="all">All Years</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-mono text-xs cursor-pointer"
            >
              <option value="all">All Categories</option>
              <option value="extreme">Cat 5 / SuCS (≥120 kt)</option>
              <option value="major">Major (85–119 kt)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Historical Cyclone Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredList.map((storm) => {
          const meta = storm.archiveMetadata;
          return (
            <div
              key={storm.id}
              onClick={() => setSelectedStorm(storm)}
              className="bg-white border border-slate-200 hover:border-[#BAE6FD] rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between space-y-4 transition-all cursor-pointer group"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-bold flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-500" />
                    {meta?.year || 'Archive'}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-mono text-[10px] font-bold">
                    {storm.categoryCode} · {storm.maxSustainedWindKt} kt
                  </span>
                </div>

                {meta?.autoArchived && (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-bold">
                    Auto-Archived · Live Feed
                  </span>
                )}

                <h3 className="text-lg font-extrabold text-slate-900 group-hover:text-[#0284C7] transition-colors">
                  {storm.name}
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  {storm.basinName} · {meta?.landfallDate}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                  {meta?.sarPostMortem}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase">Min Pressure</span>
                  <strong className="text-slate-900">{storm.centralPressureHpa} hPa</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase">Exposure</span>
                  <strong className="text-rose-700">{meta?.affectedPopulation}</strong>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
