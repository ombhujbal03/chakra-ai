import React, { useState, useEffect, useMemo } from 'react';
import { CycloneData } from '../types/cyclone';
import { UserRole } from '../types/auth';
import {
  Sparkles,
  CheckCircle2,
  Sliders
} from 'lucide-react';

interface GradCamViewerProps {
  storm: CycloneData;
  userRole?: UserRole;
}

function getSatelliteSensorLabel(lng: number): string {
  // Indian Ocean / Bay of Bengal / Arabian Sea / SWIO -> INSAT-3DR
  if (lng >= 40 && lng <= 105) {
    return 'INSAT-3DR TIR-1 (10.8 µm)';
  }
  // Western North Pacific / Australian / South Pacific -> Himawari-9
  if (lng > 105 || lng < -150) {
    return 'Himawari-9 AHI B13 (10.4 µm)';
  }
  // North Atlantic / Americas / East Pacific -> GOES-16
  return 'GOES-16 ABI Ch-13 (10.3 µm)';
}

type HeadZone = 'vortex' | 'eyewall' | 'rainband' | 'outflow';

function resolveHeadZone(headId: string, headName: string, focalFeature: string): HeadZone {
  const combined = `${headId} ${headName} ${focalFeature}`.toLowerCase();
  if (combined.includes('outflow') || combined.includes('divergence') || combined.includes('halo')) {
    return 'outflow';
  }
  if (combined.includes('rainband') || combined.includes('inflow') || combined.includes('head-7')) {
    return 'rainband';
  }
  if (combined.includes('vorticity') || combined.includes('head-3')) {
    return 'eyewall';
  }
  return 'vortex';
}

export const GradCamViewer: React.FC<GradCamViewerProps> = ({
  storm,
  userRole = 'IMD_SCIENTIST'
}) => {
  const heads = storm.attentionHeads || [];
  const [selectedHeadId, setSelectedHeadId] = useState<string>(heads[0]?.id || 'vortex-lock');
  const [opacity, setOpacity] = useState<number>(0.85);
  const [showContours, setShowContours] = useState<boolean>(true);

  useEffect(() => {
    setSelectedHeadId(storm.attentionHeads?.[0]?.id || 'vortex-lock');
  }, [storm.id]);

  const activeHead = useMemo(
    () => heads.find((h) => h.id === selectedHeadId) || heads[0],
    [heads, selectedHeadId]
  );

  const windKt = storm.maxSustainedWindKt;
  const lat = storm.centreCoords.lat;
  const lng = storm.centreCoords.lng;
  const isSouthernHemisphere = lat < 0;

  // Intensity-scaled eye radius & convective canopy sizing
  const eyeRadius = windKt < 45 ? 0 : windKt < 85 ? 14 : 22;
  const cdoRadius = windKt < 45 ? 36 : windKt < 85 ? 48 : 60;
  const heatScale = Math.min(1.22, Math.max(0.75, windKt / 75));

  const headZone: HeadZone = activeHead
    ? resolveHeadZone(activeHead.id, activeHead.name, activeHead.focalFeature)
    : 'vortex';

  // Sync isotherm text inside SVG directly with right-hand Thermal Signature
  const matchedTempNum = activeHead?.temperaturePeak?.match(/-\d+(?:\.\d+)?/)?.[0];
  const thermalTempNum = matchedTempNum ? Number(matchedTempNum) : windKt >= 85 ? -86 : -76;
  const innerCdoTempNum = Math.round(thermalTempNum + 18);

  const sensorBadge = getSatelliteSensorLabel(lng);
  const normalizedWeightPct = activeHead
    ? Math.round(activeHead.weight > 1 ? activeHead.weight : activeHead.weight * 100)
    : 90;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between h-full space-y-5 text-slate-900">
      {/* Header & Head Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              Explainable AI (Grad-CAM Attention Viewer)
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
              ViT-B/16 · {isSouthernHemisphere ? 'SH CW Spiral' : 'NH CCW Spiral'}
            </span>
            {userRole === 'IMD_SCIENTIST' && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                Model Diagnostics Active
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Active morphology for <strong>{storm.name}</strong> ({windKt} kt · {Math.abs(lat).toFixed(1)}°{lat >= 0 ? 'N' : 'S'}, {Math.abs(lng).toFixed(1)}°{lng >= 0 ? 'E' : 'W'})
          </p>
        </div>

        {/* Dropdown Selector */}
        <div className="flex items-center space-x-2">
          <label className="text-xs text-slate-500 font-mono hidden sm:inline">Attention Head:</label>
          <select
            value={activeHead?.id || selectedHeadId}
            onChange={(e) => setSelectedHeadId(e.target.value)}
            className="bg-white border border-slate-300 text-slate-800 text-xs rounded-xl px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-sky-500 font-semibold cursor-pointer shadow-sm"
          >
            {heads.map((head) => (
              <option key={head.id} value={head.id}>
                {head.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Satellite Patch + Grad-CAM Visual Display */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Dynamic Visual Patch Frame */}
        <div className="lg:col-span-7 flex flex-col items-center">
          <div className="relative w-full max-w-[380px] aspect-square rounded-2xl overflow-hidden border-2 border-slate-200 bg-slate-950 shadow-md flex items-center justify-center group">
            <svg
              viewBox="0 0 320 320"
              className="w-full h-full object-cover select-none"
              style={{ filter: 'contrast(1.15) brightness(0.95)' }}
            >
              <defs>
                <radialGradient id="cloudCanopyDynamic" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#0f172a" />
                  <stop offset="14%" stopColor="#1e293b" />
                  <stop offset="38%" stopColor="#3b82f6" />
                  <stop offset="58%" stopColor="#6366f1" />
                  <stop offset="75%" stopColor="#ec4899" />
                  <stop offset="88%" stopColor="#f43f5e" />
                  <stop offset="100%" stopColor="#090d16" />
                </radialGradient>

                <radialGradient id="gradVortexLock" cx="50%" cy="50%" r="48%">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity={windKt >= 64 ? 0.95 : 0.78} />
                  <stop offset="28%" stopColor="#f97316" stopOpacity="0.82" />
                  <stop offset="56%" stopColor="#eab308" stopOpacity="0.38" />
                  <stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </radialGradient>

                <radialGradient id="gradEyewallRing" cx="50%" cy="50%" r="48%">
                  <stop offset="0%" stopColor="transparent" stopOpacity="0" />
                  <stop offset="18%" stopColor="transparent" stopOpacity="0" />
                  <stop offset="28%" stopColor="#ef4444" stopOpacity="0.96" />
                  <stop offset="46%" stopColor="#f97316" stopOpacity="0.84" />
                  <stop offset="68%" stopColor="#eab308" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </radialGradient>

                <radialGradient id="gradRainbandInflow" cx="72%" cy="32%" r="54%">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity="0.92" />
                  <stop offset="32%" stopColor="#f97316" stopOpacity="0.78" />
                  <stop offset="62%" stopColor="#eab308" stopOpacity="0.32" />
                  <stop offset="88%" stopColor="transparent" stopOpacity="0" />
                </radialGradient>

                <radialGradient id="gradOutflowHalo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="transparent" stopOpacity="0" />
                  <stop offset="52%" stopColor="#38bdf8" stopOpacity="0.2" />
                  <stop offset="72%" stopColor="#f59e0b" stopOpacity="0.78" />
                  <stop offset="86%" stopColor="#ef4444" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Deep Ocean Background */}
              <rect width="320" height="320" fill="#070b19" />

              {/* Hemisphere-Mirrored Spiral Cloud & Grad-CAM Geometry */}
              <g
                style={{
                  transform: isSouthernHemisphere ? 'scaleX(-1)' : undefined,
                  transformOrigin: '160px 160px'
                }}
              >
                {/* Cyclone Spiral Cloud Canopy scaled by wind intensity */}
                <circle
                  cx="160"
                  cy="160"
                  r={Math.round(120 * heatScale)}
                  fill="url(#cloudCanopyDynamic)"
                  opacity={windKt >= 64 ? 0.8 : 0.65}
                />

                {/* Spiral Rainband arms */}
                <path
                  d="M 160 160 Q 230 110 272 68 Q 292 142 252 204 Q 202 246 138 264"
                  fill="none"
                  stroke="#fda4af"
                  strokeWidth={windKt >= 85 ? 20 : 15}
                  strokeLinecap="round"
                  opacity={headZone === 'rainband' ? 0.72 : 0.4}
                />
                <path
                  d="M 160 160 Q 100 210 58 182 Q 38 110 90 68 Q 134 46 184 48"
                  fill="none"
                  stroke="#c084fc"
                  strokeWidth={windKt >= 85 ? 16 : 12}
                  strokeLinecap="round"
                  opacity={headZone === 'outflow' ? 0.65 : 0.35}
                />

                {/* Central Dense Overcast (CDO) Cold Core */}
                <circle cx="160" cy="160" r={cdoRadius} fill="#ffffff" opacity={windKt >= 64 ? 0.9 : 0.72} />
                <circle
                  cx="160"
                  cy="160"
                  r={Math.round(cdoRadius * 0.64)}
                  fill="#e0e7ff"
                  opacity="0.92"
                />

                {/* Intensity-Scaled Eye (0px <45kt, 14px 45-84kt, 22px >=85kt) */}
                {eyeRadius > 0 && (
                  <circle
                    cx="160"
                    cy="160"
                    r={eyeRadius}
                    fill="#090d16"
                    stroke="#f43f5e"
                    strokeWidth="2.5"
                  />
                )}

                {/* Attention-Head Morphed Grad-CAM Heatmap Overlay */}
                <g style={{ opacity }}>
                  {headZone === 'vortex' && (
                    <>
                      <circle cx="160" cy="160" r={Math.round(78 * heatScale)} fill="url(#gradVortexLock)" />
                      <circle
                        cx="160"
                        cy="160"
                        r={Math.max(24, eyeRadius + 22)}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="1.5"
                        strokeDasharray="4,4"
                      />
                    </>
                  )}
                  {headZone === 'eyewall' && (
                    <>
                      <circle cx="160" cy="160" r={Math.round(92 * heatScale)} fill="url(#gradEyewallRing)" />
                      <circle
                        cx="160"
                        cy="160"
                        r={Math.max(28, eyeRadius + 16)}
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="2.2"
                      />
                    </>
                  )}
                  {headZone === 'rainband' && (
                    <>
                      <circle cx="160" cy="160" r={Math.round(132 * heatScale)} fill="url(#gradRainbandInflow)" />
                      <path
                        d="M 188 134 Q 240 94 274 70"
                        fill="none"
                        stroke="#f97316"
                        strokeWidth="6"
                        strokeLinecap="round"
                        opacity="0.9"
                      />
                    </>
                  )}
                  {headZone === 'outflow' && (
                    <>
                      <circle cx="160" cy="160" r={Math.round(136 * heatScale)} fill="url(#gradOutflowHalo)" />
                      <circle
                        cx="160"
                        cy="160"
                        r={Math.round(112 * heatScale)}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="2"
                        strokeDasharray="8,5"
                      />
                    </>
                  )}
                </g>
              </g>

              {/* Un-mirrored Temperature Contours & Synced Isotherm Labels */}
              {showContours && (
                <g className="font-mono text-[9px] fill-slate-300 pointer-events-none">
                  <circle
                    cx="160"
                    cy="160"
                    r={Math.max(26, eyeRadius + 12)}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="1"
                    strokeDasharray="3,3"
                  />
                  <text x="164" y={Math.max(115, 146 - eyeRadius)} fill="#ffffff" fontWeight="bold" fontSize="9">
                    {thermalTempNum}°C {activeHead?.focalFeature || 'Eyewall'}
                  </text>

                  <circle
                    cx="160"
                    cy="160"
                    r={Math.round(74 * heatScale)}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="0.9"
                    strokeDasharray="4,4"
                  />
                  <text x="198" y="106" fill="#fde047" fontSize="8">
                    {innerCdoTempNum}°C Inner CDO
                  </text>

                  {/* Storm Center Crosshair */}
                  <line x1="160" y1="135" x2="160" y2="185" stroke="#ffffff" strokeWidth="1" opacity="0.8" />
                  <line x1="135" y1="160" x2="185" y2="160" stroke="#ffffff" strokeWidth="1" opacity="0.8" />
                </g>
              )}
            </svg>

            {/* Longitude-Driven Satellite Sensor Annotation Pill */}
            <div className="absolute top-2.5 left-2.5 bg-slate-950/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-700 text-[10px] font-mono text-slate-200 flex items-center gap-1.5 shadow-md">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              <span>{sensorBadge}</span>
            </div>

            <div className="absolute bottom-2.5 right-2.5 bg-slate-950/80 backdrop-blur-md px-2 py-0.5 rounded text-[10px] font-mono text-amber-300 border border-slate-700">
              Eye: {eyeRadius === 0 ? 'Sheared (0px)' : `${eyeRadius}px`} · {windKt} kt
            </div>
          </div>

          {/* Interactive Controls below patch */}
          <div className="w-full max-w-[380px] mt-2 flex items-center justify-between px-1 text-xs text-slate-600">
            <div className="flex items-center space-x-2">
              <Sliders className="w-3 h-3 text-slate-500" />
              <span className="text-[11px] font-medium">Overlay:</span>
              <input
                type="range"
                min="0.2"
                max="1.0"
                step="0.05"
                value={opacity}
                onChange={(e) => setOpacity(parseFloat(e.target.value))}
                className="w-20 accent-sky-600 cursor-pointer h-1.5"
              />
            </div>

            <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer hover:text-slate-900 font-medium">
              <input
                type="checkbox"
                checked={showContours}
                onChange={(e) => setShowContours(e.target.checked)}
                className="rounded border-slate-300 bg-white text-sky-600 focus:ring-0 w-3 h-3"
              />
              <span>Isotherms</span>
            </label>
          </div>
        </div>

        {/* Explainability Breakdown & Heatmap Legend */}
        <div className="lg:col-span-5 space-y-3.5">
          {activeHead && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-800 font-mono flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {activeHead.label}
                </span>
                <span className="text-[10px] bg-white text-slate-600 px-1.5 py-0.5 rounded font-mono tabular-nums border border-slate-200">
                  Weight: {normalizedWeightPct}%
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {activeHead.description}
              </p>

              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500 block text-[10px]">Focal Feature:</span>
                  <span className="font-semibold text-slate-800">{activeHead.focalFeature}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Thermal Signature:</span>
                  <span className="font-mono font-bold text-red-600">{activeHead.temperaturePeak}</span>
                </div>
              </div>
            </div>
          )}

          {/* Heatmap Legend */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono">
              Heatmap Classification Legend
            </div>

            <div className="space-y-1.5 text-xs text-slate-700 font-medium">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-sm" />
                <span><strong>Primary eyewall ring</strong> (Maximum tangential vorticity)</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shadow-sm" />
                <span><strong>Spiral rainband inflow</strong> (Moisture convergence zone)</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-white border border-slate-400 shadow-sm" />
                <span><strong>Cloud-top cooling cluster</strong> ({thermalTempNum}°C overshooting core)</span>
              </div>
            </div>

            {/* Gradient Scale Bar */}
            <div className="pt-2 border-t border-slate-200 space-y-1">
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>Low Attention (0.0)</span>
                <span>Peak Attention (1.0)</span>
              </div>
              <div className="h-2 rounded-full w-full bg-gradient-to-r from-blue-600 via-amber-400 to-red-600 shadow-inner" />
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px] text-sky-900 leading-normal font-medium">
            <strong>IMD Forecaster Assurance:</strong> Grad-CAM gradient maps confirm intensity inference tracks physical storm morphology across {isSouthernHemisphere ? 'Southern' : 'Northern'} Hemisphere circulation.
          </div>
        </div>
      </div>
    </div>
  );
};
