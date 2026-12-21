import React from 'react';
import { CycloneData } from '../types/cyclone';
import { DynamicStormMetrics, TrackVectorShift } from '../hooks/useRealtimeStormMetrics';
import { formatFixAgeLabel } from '../services/liveGlobalCyclones';
import {
  Wind,
  Gauge,
  Zap,
  CalendarClock,
  FileText,
  ArrowUpRight,
  Download,
  ShieldCheck,
  Clock
} from 'lucide-react';

interface TelemetryBannerProps {
  storm: CycloneData;
  dynamicMetrics?: DynamicStormMetrics;
  vectorShift?: TrackVectorShift;
  onOpenDSS: () => void;
}

export const TelemetryBanner: React.FC<TelemetryBannerProps> = ({
  storm,
  dynamicMetrics,
  vectorShift,
  onOpenDSS
}) => {
  const sustainedKt = dynamicMetrics ? dynamicMetrics.peakSustainedWindKt : storm.maxSustainedWindKt;
  const gustKt = dynamicMetrics ? dynamicMetrics.peakGustsKt : storm.gustWindKt;
  const pressureHpa = dynamicMetrics ? dynamicMetrics.centralPressureHpa : storm.centralPressureHpa;
  const surgeMeters = dynamicMetrics ? dynamicMetrics.projectedSurgeMeters : 3.8;
  const etaHours = dynamicMetrics ? dynamicMetrics.estimatedTimeToLandfallHours : storm.riLeadTimeHours;

  const handleDownloadTrackCsv = () => {
    const latShift = vectorShift?.latDeltaDeg || 0;
    const lngShift = vectorShift?.lngDeltaDeg || 0;
    const windShift = vectorShift?.intensityDeltaKt || 0;

    const toAtcfLat = (lat: number) => `${Math.round(Math.abs(lat) * 10)}${lat >= 0 ? 'N' : 'S'}`;
    const toAtcfLon = (lng: number) => `${Math.round(Math.abs(lng) * 10)}${lng >= 0 ? 'E' : 'W'}`;

    const header =
      'BASIN,STORM_ID,STORM_NAME,STAGE,TIMESTAMP,LAT_DEG,LON_DEG,ATCF_LAT,ATCF_LON,WIND_KT,PRESSURE_HPA,CATEGORY';

    const milestones = storm.track.length
      ? storm.track
      : [
          {
            time: 'Current',
            lat: storm.centreCoords.lat,
            lng: storm.centreCoords.lng,
            windSpeedKt: sustainedKt,
            centralPressureHpa: pressureHpa,
            category: storm.categoryCode,
            type: 'current' as const
          }
        ];

    const rows = milestones.map((m) => {
      const isForecastOrCurrent = m.type !== 'past';
      const lat = isForecastOrCurrent ? Number((m.lat + latShift).toFixed(2)) : Number(m.lat.toFixed(2));
      const lng = isForecastOrCurrent ? Number((m.lng + lngShift).toFixed(2)) : Number(m.lng.toFixed(2));
      const vmax =
        m.type === 'forecast'
          ? Math.max(25, m.windSpeedKt + windShift)
          : m.type === 'current'
          ? sustainedKt
          : m.windSpeedKt;
      const mslp = m.type === 'current' ? pressureHpa : m.centralPressureHpa;

      return [
        storm.basinId.toUpperCase(),
        storm.id.toUpperCase(),
        `"${storm.name.replace(/"/g, '""')}"`,
        m.type.toUpperCase(),
        `"${m.time.replace(/"/g, '""')}"`,
        lat,
        lng,
        toAtcfLat(lat),
        toAtcfLon(lng),
        vmax,
        mslp,
        `"${m.category.replace(/"/g, '""')}"`
      ].join(',');
    });

    const csvContent = [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${storm.basinId.toUpperCase()}_${storm.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_ATCF_Track.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Compact Storm Title Row */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full border font-mono tabular-nums font-bold text-xs flex items-center gap-1.5 ${
                storm.consensusStatus === 'UNCONFIRMED'
                  ? 'bg-slate-100 text-slate-700 border-slate-300'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {storm.consensusStatus !== 'UNCONFIRMED' && (
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping" />
              )}
              {storm.categoryCode}
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {storm.name}{' '}
              <span className="text-slate-400 font-normal text-base">· {storm.categoryFull}</span>
            </h2>
            {storm.consensusStatus && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-semibold border ${
                  storm.consensusStatus === 'VERIFIED_LIVE'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : storm.consensusStatus === 'LIKELY_ACTIVE'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
                title={`Sources agreeing: ${(storm.sourcesReporting || []).join(', ')} · Confidence ${Math.round((storm.consensusConfidence ?? 0.3) * 100)}%`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {storm.consensusStatus === 'VERIFIED_LIVE'
                    ? `Verified Live · ${storm.consensusVotes ?? 3}/${storm.consensusTotalSources ?? 4} Sources`
                    : storm.consensusStatus === 'LIKELY_ACTIVE'
                    ? `Likely Active · ${storm.consensusVotes ?? 2}/${storm.consensusTotalSources ?? 4}`
                    : `Unconfirmed · ${storm.consensusVotes ?? 1}/${storm.consensusTotalSources ?? 4}`}
                </span>
              </span>
            )}
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-medium bg-slate-50 text-slate-600 border border-slate-200"
              title={storm.lastFixIso ? `Observed fix timestamp: ${storm.lastFixIso}` : 'Latest fix age'}
            >
              <Clock className="w-3 h-3 text-[#0284C7] shrink-0" />
              <span>{formatFixAgeLabel(storm.fixAgeHours, storm.lastFixIso)}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium">
            {storm.basinName} · {storm.patternBadge} · {storm.movementText}
            {storm.sourcesReporting && storm.sourcesReporting.length > 0
              ? ` · Verified by ${storm.sourcesReporting.join(' + ')}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleDownloadTrackCsv}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F0F9FF] text-slate-700 hover:text-[#0284C7] border border-slate-200 hover:border-[#BAE6FD] text-xs font-mono font-semibold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0284C7]" />
            <span>Download Track (CSV / ATCF)</span>
          </button>

          <button
            onClick={onOpenDSS}
            className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Official Bulletin #{storm.bulletinNo}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Core Forecast KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Sustained Wind</span>
            <Wind className="w-4 h-4 text-[#0284C7]" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900 font-mono tabular-nums">{sustainedKt}</span>
            <span className="text-xs font-bold text-[#0284C7]">kt</span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">({Math.round(sustainedKt * 1.852)} km/h)</span>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Peak Gusts: <strong className="text-slate-800">{gustKt} kt</strong>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Central Pressure</span>
            <Gauge className="w-4 h-4 text-[#0284C7]" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900 font-mono tabular-nums">{pressureHpa}</span>
            <span className="text-xs font-bold text-[#0284C7]">hPa</span>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Dvorak: <strong className="text-slate-800">{storm.dvorakRating}</strong> · Confidence {storm.confidenceScore}%
          </div>
        </div>

        <div className="bg-white border border-amber-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-700">
            <span>RI Probability</span>
            <Zap className="w-4 h-4 text-amber-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-amber-700 font-mono tabular-nums">{storm.riProbabilityPercent}%</span>
            <span className="text-xs font-semibold text-amber-700">Rapid Intensification</span>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Projected Surge: <strong className="text-slate-800">+{surgeMeters}m MSL</strong>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Landfall ETA</span>
            <CalendarClock className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-lg font-extrabold text-slate-900 font-mono tabular-nums leading-snug">
            T - {etaHours}h · {storm.landfallWindowText}
          </div>
          <div className="text-xs text-slate-500 truncate" title={storm.landfallLocationText}>
            {storm.landfallLocationText}
          </div>
        </div>
      </div>
    </div>
  );
};
