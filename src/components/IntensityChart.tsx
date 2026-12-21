import React, { useMemo } from 'react';
import { CycloneData } from '../types/cyclone';
import { DynamicStormMetrics, TrackVectorShift } from '../hooks/useRealtimeStormMetrics';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  ReferenceArea
} from 'recharts';
import { TrendingUp } from 'lucide-react';

interface IntensityChartProps {
  storm: CycloneData;
  vectorShift?: TrackVectorShift;
  dynamicMetrics?: DynamicStormMetrics;
  selectedTimestamp?: string | null;
  hoveredTimestamp?: string | null;
  onSelectTimestamp?: (timestamp: string) => void;
  onHoverTimestamp?: (timestamp: string | null) => void;
  selectedBracketCode?: string | null;
  onSelectBracket?: (code: string) => void;
}

export const IntensityChart: React.FC<IntensityChartProps> = ({
  storm,
  vectorShift,
  dynamicMetrics,
  selectedTimestamp = null,
  hoveredTimestamp = null,
  onSelectTimestamp,
  onHoverTimestamp,
  selectedBracketCode = null,
  onSelectBracket
}) => {
  const categories = storm.classificationBrackets || [];
  const intensityDelta = vectorShift?.intensityDeltaKt || 0;
  const timelineOffset = vectorShift?.timelineOffsetHours || 0;

  // Apply live intensityDeltaKt to forecast points so Intensity Chart updates immediately with simulation
  const chartData = useMemo(() => {
    return storm.intensityEvolution.map((pt) => {
      const shiftedForecast =
        pt.forecast !== undefined ? Math.max(20, pt.forecast + intensityDelta) : undefined;
      return {
        ...pt,
        forecast: shiftedForecast
      };
    });
  }, [storm.intensityEvolution, intensityDelta]);

  const selectedBracket = useMemo(
    () => categories.find((b) => b.code === selectedBracketCode) || null,
    [categories, selectedBracketCode]
  );

  const forecastPoints = useMemo(
    () => storm.track.filter((m) => m.type === 'current' || m.type === 'forecast'),
    [storm.track]
  );

  // Custom Tooltip for Recharts
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const dataPoint = payload[0].payload;
      return (
        <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-xl text-xs space-y-1 font-sans text-slate-800">
          <div className="font-bold text-sky-700 font-mono border-b border-slate-100 pb-1 flex items-center justify-between gap-2">
            <span>{dataPoint.fullDate || label}</span>
            {timelineOffset !== 0 && dataPoint.forecast !== undefined && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                ETA {timelineOffset > 0 ? `+${timelineOffset}` : timelineOffset}h
              </span>
            )}
          </div>
          {dataPoint.observed !== undefined && (
            <div className="flex items-center justify-between space-x-3 text-sky-800">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-sky-600" />
                Observed Wind:
              </span>
              <span className="font-mono font-bold text-slate-900">
                {dataPoint.observed} kt ({Math.round(dataPoint.observed * 1.852)} km/h)
              </span>
            </div>
          )}
          {dataPoint.forecast !== undefined && (
            <div className="flex items-center justify-between space-x-3 text-red-700">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                Forecast Wind:
              </span>
              <span className="font-mono font-bold text-slate-900">
                {dataPoint.forecast} kt ({Math.round(dataPoint.forecast * 1.852)} km/h)
              </span>
            </div>
          )}
          <div className="text-[10px] text-slate-500 font-mono pt-1 border-t border-slate-100">
            Category: <span className="text-amber-700 font-bold">{dataPoint.category}</span> ({storm.classificationScaleName})
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col space-y-4 text-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center space-x-2">
            <TrendingUp className="w-4 h-4 text-[#0284C7]" />
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              Intensity Evolution Curve &amp; RI Horizon
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-bold">
              {storm.classificationScaleName}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Hover or click any timestamp to highlight on map · Click scale brackets to filter
            {dynamicMetrics && (intensityDelta !== 0 || timelineOffset !== 0)
              ? ` · Sim: ${intensityDelta > 0 ? `+${intensityDelta}` : intensityDelta} kt / T-${dynamicMetrics.estimatedTimeToLandfallHours}h`
              : ''}
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs font-mono text-slate-600 shrink-0">
          <span className="flex items-center gap-1">
            <span className="w-3 h-1 bg-[#0284C7] inline-block rounded-sm" /> Observed
          </span>
          <span className="text-slate-300">|</span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-1 bg-rose-600 border-t border-dashed border-rose-600 inline-block" /> Forecast
          </span>
        </div>
      </div>

      {/* Clickable & Hoverable Forecast Timestamp Strip synced with Map */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <span className="text-[10px] font-mono uppercase text-slate-400 font-bold shrink-0 mr-1">
          Map Sync:
        </span>
        {forecastPoints.map((pt) => {
          const active = selectedTimestamp === pt.time || hoveredTimestamp === pt.time;
          return (
            <button
              key={pt.time}
              type="button"
              onClick={() => onSelectTimestamp?.(pt.time)}
              onMouseEnter={() => onHoverTimestamp?.(pt.time)}
              onMouseLeave={() => onHoverTimestamp?.(null)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-bold border transition-all cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#0284C7] text-white border-[#0284C7] shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#BAE6FD] hover:bg-[#F0F9FF] hover:text-[#0284C7]'
              }`}
            >
              {pt.time}
            </button>
          );
        })}
      </div>

      {/* Chart Area */}
      <div className="w-full h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 12, right: 20, left: -10, bottom: 20 }}
            onMouseMove={(state: any) => {
              if (state && state.activeLabel) {
                onHoverTimestamp?.(String(state.activeLabel));
              }
            }}
            onMouseLeave={() => onHoverTimestamp?.(null)}
            onClick={(state: any) => {
              if (state && state.activeLabel) {
                onSelectTimestamp?.(String(state.activeLabel));
              }
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#64748b" opacity={0.22} />

            <XAxis
              dataKey="time"
              stroke="#94a3b8"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: '#475569' }}
              interval="preserveStartEnd"
              angle={-35}
              textAnchor="end"
              height={45}
            />

            <YAxis
              stroke="#94a3b8"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: '#475569' }}
              domain={[0, 165]}
              ticks={[20, 34, 48, 64, 90, 120, 150]}
              unit=" kt"
            />

            <Tooltip content={<CustomTooltip />} />

            {/* Highlighted Classification Bracket Wind Band */}
            {selectedBracket && (
              <ReferenceArea
                y1={selectedBracket.minKt}
                y2={Math.min(165, selectedBracket.maxKt)}
                fill="#06b6d4"
                fillOpacity={0.14}
                stroke="#22d3ee"
                strokeDasharray="3 3"
              />
            )}

            {/* Hovered or Selected Forecast Timestamp Reference Line */}
            {(hoveredTimestamp || selectedTimestamp) && (
              <ReferenceLine
                x={hoveredTimestamp || selectedTimestamp || undefined}
                stroke="#22d3ee"
                strokeWidth={2}
                strokeDasharray="3 3"
              />
            )}

            {/* Reference Line for Severe / Rapid Intensification Threshold */}
            <ReferenceLine
              y={64}
              stroke="#dc2626"
              strokeDasharray="4 4"
              strokeWidth={1.5}
              label={{
                value: 'Severe / Hurricane (64 kt)',
                fill: '#dc2626',
                fontSize: 10,
                position: 'insideTopRight'
              }}
            />

            {/* Solid blue path for observed history */}
            <Line
              type="monotone"
              dataKey="observed"
              name="Observed Track (kt)"
              stroke="#0284c7"
              strokeWidth={3}
              dot={{ fill: '#0284c7', r: 4, strokeWidth: 1.5, stroke: '#ffffff' }}
              activeDot={{ r: 6, fill: '#0284c7' }}
              connectNulls={false}
            />

            {/* Dashed red curve for forecast continuation */}
            <Line
              type="monotone"
              dataKey="forecast"
              name="Forecast Peak (kt)"
              stroke="#dc2626"
              strokeWidth={3}
              strokeDasharray="6 6"
              dot={{ fill: '#dc2626', r: 4, strokeWidth: 1.5, stroke: '#ffffff' }}
              activeDot={{ r: 6, fill: '#dc2626' }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Interactive Classification Scale Brackets below chart */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 uppercase tracking-wider font-mono">
          <span>{storm.classificationScaleName} Brackets ({storm.rsmcName})</span>
          {selectedBracket && (
            <button
              type="button"
              onClick={() => onSelectBracket?.(selectedBracket.code)}
              className="text-[10px] text-[#0284C7] hover:underline cursor-pointer"
            >
              Clear Filter ({selectedBracket.code})
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-2">
          {categories.map((cat) => {
            const isCurrentCategory =
              storm.categoryCode.toLowerCase().includes(cat.code.toLowerCase()) ||
              storm.categoryFull.toLowerCase().includes(cat.label.toLowerCase());
            const isSelected = selectedBracketCode === cat.code;
            return (
              <button
                type="button"
                key={cat.code}
                onClick={() => onSelectBracket?.(cat.code)}
                className={`p-2.5 rounded-xl text-center border transition-all cursor-pointer flex flex-col justify-center ${
                  isSelected
                    ? 'bg-[#F0F9FF] border-[#0284C7] text-sky-900 shadow-2xs ring-1 ring-[#BAE6FD]'
                    : isCurrentCategory
                    ? 'bg-rose-50 border-rose-200 text-rose-900 shadow-2xs'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-[#BAE6FD] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  <span
                    className={`font-mono tabular-nums font-bold text-xs ${
                      isSelected
                        ? 'text-[#0284C7]'
                        : isCurrentCategory
                        ? 'text-rose-700'
                        : 'text-slate-800'
                    }`}
                  >
                    {cat.code}
                  </span>
                  {isCurrentCategory && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-ping" />
                  )}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">{cat.range}</div>
                <div className="text-[10px] text-slate-600 leading-tight mt-0.5 font-medium">
                  {cat.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
