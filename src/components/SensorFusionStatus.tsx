import React, { useEffect, useState } from 'react';
import { CycloneData, SensorStatusItem } from '../types/cyclone';
import {
  computeStormThermodynamics,
  deriveThermodynamicMetrics,
  StormThermodynamicState
} from '../services/thermodynamics';
import {
  ArrowRight,
  Workflow,
  Cpu,
  ThermometerSun,
  ShieldCheck
} from 'lucide-react';

interface SensorFusionStatusProps {
  storm: CycloneData;
}

export const SensorFusionStatus: React.FC<SensorFusionStatusProps> = ({ storm }) => {
  const [liveThermo, setLiveThermo] = useState<StormThermodynamicState>(() =>
    deriveThermodynamicMetrics({
      lat: storm.centreCoords.lat,
      sstCelsius: storm.thermodynamics.sstCelsius,
      windKt: storm.maxSustainedWindKt,
      riProbabilityPercent: storm.riProbabilityPercent,
      sstSource: 'climatology-physics'
    })
  );

  useEffect(() => {
    let active = true;
    setLiveThermo(
      deriveThermodynamicMetrics({
        lat: storm.centreCoords.lat,
        sstCelsius: storm.thermodynamics.sstCelsius,
        windKt: storm.maxSustainedWindKt,
        riProbabilityPercent: storm.riProbabilityPercent,
        sstSource: 'climatology-physics'
      })
    );

    computeStormThermodynamics({
      lat: storm.centreCoords.lat,
      lng: storm.centreCoords.lng,
      windKt: storm.maxSustainedWindKt,
      riProbabilityPercent: storm.riProbabilityPercent
    }).then((computed) => {
      if (active) {
        setLiveThermo(computed);
      }
    });

    return () => {
      active = false;
    };
  }, [
    storm.id,
    storm.centreCoords.lat,
    storm.centreCoords.lng,
    storm.maxSustainedWindKt,
    storm.riProbabilityPercent,
    storm.thermodynamics.sstCelsius
  ]);

  const getBadgeStyle = (status: SensorStatusItem['status']) => {
    switch (status) {
      case 'OBSCURED':
        return 'bg-red-100 text-red-800 border-red-300 font-bold';
      case 'ACTIVE FALLBACK':
        return 'bg-sky-100 text-sky-800 border-sky-300 font-bold animate-pulse';
      case 'NOMINAL':
      default:
        return 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold';
    }
  };

  const shearBadge =
    liveThermo.shearKt < 12
      ? { label: 'Low Shear Corridor', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
      : liveThermo.shearKt <= 20
      ? { label: 'Moderate Shear', style: 'bg-amber-50 text-amber-800 border-amber-200' }
      : { label: 'High Shear Disruptive', style: 'bg-rose-50 text-rose-700 border-rose-200' };

  const sstAnomalyPositive = liveThermo.sstAnomalyCelsius >= 0.8;
  const sstAnomalyLabel = sstAnomalyPositive
    ? `+${liveThermo.sstAnomalyCelsius}°C Anomaly`
    : `${liveThermo.sstAnomalyCelsius >= 0 ? '+' : ''}${liveThermo.sstAnomalyCelsius}°C Nominal`;

  const ohcHighFuel = liveThermo.oceanHeatContentKj >= 80;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col justify-between h-full space-y-5 text-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Workflow className="w-4 h-4 text-sky-600 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900">
              Multi-Sensor Fusion &amp; Fallback Matrix
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200 font-bold">
              Auto-Failover Active
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Microwave scatterometer fallback prevents center loss during Central Dense Overcast (CDO) obscuration
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs text-slate-600 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 font-mono font-medium shrink-0">
          <Cpu className="w-3.5 h-3.5 text-sky-600" />
          <span>Inference: 42ms / Nadir crop</span>
        </div>
      </div>

      {/* Sensor Status Cards Grid (balanced 2-column grid to prevent narrow wrapping) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {storm.sensors.map((sensor) => (
          <div
            key={sensor.id}
            className={`rounded-xl p-3.5 border transition-all flex flex-col justify-between min-w-0 ${
              sensor.status === 'OBSCURED'
                ? 'bg-red-50/80 border-red-200 shadow-sm'
                : sensor.status === 'ACTIVE FALLBACK'
                ? 'bg-sky-50/80 border-sky-300 shadow-sm'
                : 'bg-slate-50/80 border-slate-200 hover:border-slate-300'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="min-w-0">
                  <h4 className="font-bold text-xs text-slate-900 leading-snug">
                    {sensor.name}
                  </h4>
                  <span className="text-[10px] font-mono text-slate-500 block mt-0.5">{sensor.sensorType}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wide border uppercase whitespace-nowrap shrink-0 shadow-sm ${getBadgeStyle(
                    sensor.status
                  )}`}
                >
                  {sensor.status}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed mt-1 font-medium">
                "{sensor.description}"
              </p>
            </div>

            <div className="mt-3 pt-2 border-t border-slate-200/80 flex items-center justify-between text-[10px] font-mono text-slate-500">
              <span>{sensor.resolution}</span>
              <span className="text-slate-700 font-bold">Conf: {sensor.confidence}%</span>
            </div>
          </div>
        ))}

        {/* Dynamic Fallback Logic Highlight Card */}
        <div className="bg-gradient-to-br from-white via-sky-50 to-white rounded-xl p-3.5 border border-sky-200 flex flex-col justify-between md:col-span-2 shadow-sm">
          <div>
            <div className="flex items-center space-x-1.5 text-xs font-bold text-sky-800 mb-1">
              <ShieldCheck className="w-4 h-4 text-sky-600" />
              <span>Multi-Source Redundancy Protocol</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              When geostationary IR is blinded by cold cirrus shielding, the system shifts Bayesian centroid weight to Oceansat-3 OSCAT (Ku-band) and MetOp ASCAT (C-band) surface wind vectors, eliminating track drift.
            </p>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-white px-3 py-2 rounded-lg border border-slate-200 text-slate-700 shadow-sm">
            <span className="text-red-600 font-bold whitespace-nowrap">TIR Blinded</span>
            <ArrowRight className="w-3.5 h-3.5 text-sky-600 animate-pulse shrink-0" />
            <span className="text-sky-700 font-bold whitespace-nowrap">OSCAT Wind Lock</span>
            <ArrowRight className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="text-emerald-700 font-bold whitespace-nowrap">0 km Drift</span>
          </div>
        </div>
      </div>

      {/* Dynamic Storm-Specific Thermodynamic Boundary State */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2 text-xs font-bold text-slate-800 uppercase tracking-wider font-mono">
            <ThermometerSun className="w-4 h-4 text-amber-600" />
            <span>Thermodynamic Boundary State · {storm.name}</span>
          </div>
          <span className="text-[10px] font-mono text-slate-500">
            {liveThermo.sstSource === 'open-meteo-marine' ? 'Live Open-Meteo Marine SST' : 'Latitude / Season Physics'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          {/* 1. Dynamic SST */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Sea Surface Temp (SST)</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono tabular-nums font-black text-amber-700 text-lg">
                {liveThermo.sstCelsius} °C
              </span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border font-mono tabular-nums font-bold ${
                  sstAnomalyPositive
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {sstAnomalyLabel}
              </span>
            </div>
          </div>

          {/* 2. Dynamic Vertical Shear */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Vertical Shear (200–850 hPa)</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono tabular-nums font-black text-slate-900 text-lg">
                {liveThermo.shearKt} kt
              </span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full border font-mono font-semibold ${shearBadge.style}`}>
                {shearBadge.label}
              </span>
            </div>
          </div>

          {/* 3. Dynamic Upper Divergence */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Upper Divergence (200 hPa)</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono tabular-nums font-black text-[#0284C7] text-lg">
                +{liveThermo.divergence}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">×10⁻⁵ s⁻¹ Outflow</span>
            </div>
          </div>

          {/* 4. Dynamic Ocean Heat Content */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Ocean Heat Content (OHC)</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono tabular-nums font-black text-indigo-700 text-lg">
                {liveThermo.oceanHeatContentKj} kJ/cm²
              </span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border font-mono font-semibold ${
                  ohcHighFuel
                    ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {ohcHighFuel ? 'High Fuel' : 'Moderate Fuel'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
