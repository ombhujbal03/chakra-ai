import React from 'react';
import { LivePointForecast } from '../services/liveWeatherApi';
import { classifyWindThreshold } from '../services/liveGlobalCyclones';
import {
  Navigation,
  CloudRain,
  Gauge,
  Waves,
  Thermometer,
  Droplets,
  X,
  Loader2,
  MapPin
} from 'lucide-react';

interface LivePointWeatherCardProps {
  point: { lat: number; lng: number } | null;
  forecast: LivePointForecast | null;
  hourOffset: number;
  loading: boolean;
  onClose: () => void;
}

export const LivePointWeatherCard: React.FC<LivePointWeatherCardProps> = ({
  point,
  forecast,
  hourOffset,
  loading,
  onClose
}) => {
  if (!point) return null;

  const formatCoord = (lat: number, lng: number) =>
    `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`;

  const clampedIdx = forecast?.hourly.length
    ? Math.max(0, Math.min(forecast.hourly.length - 1, Math.round(hourOffset)))
    : 0;
  const current = forecast?.hourly[clampedIdx] || null;
  const windClass = current ? classifyWindThreshold(current.windSpeedKt, current.pressureHpa) : null;

  // Build 24h sparkline series from clampedIdx .. clampedIdx + 23 (or sliding window starting near current)
  const windowStart = forecast?.hourly.length
    ? Math.min(Math.max(0, clampedIdx), Math.max(0, forecast.hourly.length - 24))
    : 0;
  const sparkSlice = forecast?.hourly.slice(windowStart, windowStart + 24) || [];

  const maxWind = Math.max(20, ...sparkSlice.map((h) => h.windSpeedKt));
  const maxRain = Math.max(4, ...sparkSlice.map((h) => h.precipitationMmH));
  const svgW = 280;
  const svgH = 44;

  const windPoints = sparkSlice
    .map((h, i) => {
      const x = sparkSlice.length > 1 ? (i / (sparkSlice.length - 1)) * svgW : 0;
      const y = svgH - 4 - (h.windSpeedKt / maxWind) * (svgH - 10);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const activeSparkIdx = Math.max(0, Math.min(sparkSlice.length - 1, clampedIdx - windowStart));
  const activeSparkPoint = sparkSlice[activeSparkIdx];
  const activeX =
    sparkSlice.length > 1 ? (activeSparkIdx / (sparkSlice.length - 1)) * svgW : 0;
  const activeY = activeSparkPoint
    ? svgH - 4 - (activeSparkPoint.windSpeedKt / maxWind) * (svgH - 10)
    : svgH / 2;

  return (
    <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-3.5 shadow-[0_10px_30px_-4px_rgba(15,23,42,0.14)] w-[308px] sm:w-[332px] text-slate-900 space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {forecast?.fromOfflineCache ? (
              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-mono text-[9px] font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                OFFLINE CACHED
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[9px] font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                LIVE OPEN-METEO
              </span>
            )}
            {forecast && (
              <span className="px-1.5 py-0.5 rounded bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-mono text-[9px] font-bold">
                {forecast.modelUsed} · +{Math.round(hourOffset)}h
              </span>
            )}
          </div>
          <div className="text-xs font-extrabold text-slate-900 truncate mt-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
            <span className="truncate">{forecast?.stationLabel || formatCoord(point.lat, point.lng)}</span>
          </div>
          <div className="text-[10px] font-mono tabular-nums text-slate-500">
            {formatCoord(point.lat, point.lng)}
            {current?.timeIso ? ` · ${current.timeIso.slice(11, 16)} UTC` : ''}
          </div>
          {windClass && (
            <div className="mt-1">
              <span
                className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border ${
                  windClass === 'ACTIVE'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : windClass === 'GENESIS_WATCH'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {windClass === 'ACTIVE'
                  ? '≥34 kt Active Gale / Cyclone'
                  : windClass === 'GENESIS_WATCH'
                  ? '28–33 kt Genesis Watch (<1004 hPa)'
                  : '<28 kt Quiet Ocean / Trade Winds'}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          aria-label="Close telemetry card"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {loading && !current ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs font-mono text-[#0284C7]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Fetching Open-Meteo live telemetry...</span>
        </div>
      ) : !current ? (
        <div className="py-4 text-center text-xs text-slate-500">
          Telemetry unavailable for this coordinate. Click another location on the map.
        </div>
      ) : (
        <>
          {/* 2x3 Live Weather Grid */}
          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
            {/* 1. Wind & Gusts */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-0.5">
              <div className="text-[9px] text-slate-500 uppercase flex items-center justify-between">
                <span>Wind</span>
                <Navigation
                  className="w-3 h-3 text-[#0284C7] transition-transform duration-300"
                  style={{ transform: `rotate(${current.windDirectionDeg}deg)` }}
                />
              </div>
              <div className="font-extrabold text-slate-900 text-xs">
                {current.windSpeedKt} kt
              </div>
              <div className="text-[9px] text-amber-700 font-semibold">
                G {current.windGustsKt} kt · {current.windDirectionDeg}°
              </div>
            </div>

            {/* 2. Rain Rate */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-0.5">
              <div className="text-[9px] text-slate-500 uppercase flex items-center justify-between">
                <span>Rain</span>
                <CloudRain className="w-3 h-3 text-indigo-600" />
              </div>
              <div className="font-extrabold text-slate-900 text-xs">
                {current.precipitationMmH.toFixed(1)} mm/h
              </div>
              <div className="text-[9px] text-slate-500">
                {current.precipitationMmH >= 7.5
                  ? 'Heavy Band'
                  : current.precipitationMmH > 0.3
                  ? 'Light Rain'
                  : 'Dry'}
              </div>
            </div>

            {/* 3. Pressure */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-0.5">
              <div className="text-[9px] text-slate-500 uppercase flex items-center justify-between">
                <span>Pressure</span>
                <Gauge className="w-3 h-3 text-[#0284C7]" />
              </div>
              <div className="font-extrabold text-slate-900 text-xs">
                {current.pressureHpa !== null ? `${Math.round(current.pressureHpa)} hPa` : '—'}
              </div>
              <div className="text-[9px] text-slate-500">MSL Isobar</div>
            </div>

            {/* 4. Wave Height */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-0.5">
              <div className="text-[9px] text-slate-500 uppercase flex items-center justify-between">
                <span>Waves</span>
                <Waves className="w-3 h-3 text-sky-600" />
              </div>
              <div className="font-extrabold text-slate-900 text-xs">
                {current.waveHeightM !== null ? `${current.waveHeightM} m` : 'Inland'}
              </div>
              <div className="text-[9px] text-slate-500">
                {current.swellHeightM !== null ? `Swell ${current.swellHeightM}m` : 'Land grid'}
              </div>
            </div>

            {/* 5. Sea Temp / Air Temp */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-0.5">
              <div className="text-[9px] text-slate-500 uppercase flex items-center justify-between">
                <span>{current.seaSurfaceTempC !== null ? 'Sea Temp' : 'Air Temp'}</span>
                <Thermometer className="w-3 h-3 text-rose-600" />
              </div>
              <div className="font-extrabold text-slate-900 text-xs">
                {current.seaSurfaceTempC !== null
                  ? `${current.seaSurfaceTempC}°C`
                  : current.temperatureC !== null
                  ? `${current.temperatureC}°C`
                  : '—'}
              </div>
              <div className="text-[9px] text-slate-500">
                {current.seaSurfaceTempC !== null && current.temperatureC !== null
                  ? `Air ${current.temperatureC}°C`
                  : '2m Surface'}
              </div>
            </div>

            {/* 6. Cloud Cover + Low / Mid / High Layers */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-0.5">
              <div className="text-[9px] text-slate-500 uppercase flex items-center justify-between">
                <span>Cloud Cover</span>
                <Droplets className="w-3 h-3 text-teal-600" />
              </div>
              <div className="font-extrabold text-slate-900 text-xs">
                {current.cloudCoverPct !== null ? `${Math.round(current.cloudCoverPct)}%` : '—'}
              </div>
              <div className="text-[9px] text-slate-500 truncate" title="Low / Mid / High cloud layers (%)">
                L{current.cloudCoverLowPct ?? 0} · M{current.cloudCoverMidPct ?? 0} · H{current.cloudCoverHighPct ?? 0}%
              </div>
            </div>
          </div>

          {/* Explicit Cloud Altitude Layers + Relative Humidity Pill */}
          <div className="bg-[#F0F9FF]/70 border border-[#BAE6FD] rounded-xl px-2.5 py-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-700">
            <span>
              Clouds L/M/H:{' '}
              <strong className="text-[#0284C7]">
                {current.cloudCoverLowPct ?? 0}% / {current.cloudCoverMidPct ?? 0}% / {current.cloudCoverHighPct ?? 0}%
              </strong>
            </span>
            <span>
              RH <strong>{current.humidityPct !== null ? `${Math.round(current.humidityPct)}%` : '—'}</strong>
            </span>
          </div>

          {/* 24-Hour Wind & Rain Sparkline */}
          {sparkSlice.length > 1 && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                <span className="font-bold text-slate-700">24h Wind (kt) &amp; Rain Trend</span>
                <span className="text-[#0284C7] font-semibold">
                  Peak {Math.max(...sparkSlice.map((h) => h.windSpeedKt))} kt
                </span>
              </div>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-11 overflow-visible">
                {/* Rain Bars */}
                {sparkSlice.map((h, i) => {
                  const barH = Math.max(0, (h.precipitationMmH / maxRain) * (svgH - 8));
                  const barX = (i / Math.max(1, sparkSlice.length - 1)) * (svgW - 6);
                  return (
                    <rect
                      key={i}
                      x={barX}
                      y={svgH - barH}
                      width={Math.max(4, svgW / sparkSlice.length - 2)}
                      height={barH}
                      rx={1.5}
                      fill="#6366f1"
                      opacity={0.28}
                    />
                  );
                })}
                {/* Wind Trend Line */}
                <polyline
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={windPoints}
                />
                {/* Active Timeline Indicator Dot */}
                <circle
                  cx={activeX}
                  cy={activeY}
                  r={3.5}
                  fill="#0284C7"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              </svg>
            </div>
          )}
        </>
      )}
    </div>
  );
};
