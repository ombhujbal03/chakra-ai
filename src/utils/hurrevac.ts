import { CycloneData, DistrictImpact } from '../types/cyclone';
import { DynamicStormMetrics } from '../hooks/useRealtimeStormMetrics';
import { getRegionalPreset } from '../data/regionalPresets';

export type EvacuationWindowTier = 'SAFE' | 'CRITICAL' | 'CLOSED';

export interface HurrevacSectorTiming {
  galeOnsetHours: number;
  clearanceHoursNeeded: number;
  marginHours: number;
  tier: EvacuationWindowTier;
  countdownLabel: string;
  exposedPopulationEst: number;
}

export function formatHoursMinutes(hoursVal: number): string {
  const absMins = Math.max(0, Math.round(Math.abs(hoursVal) * 60));
  const h = Math.floor(absMins / 60);
  const m = absMins % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

/**
 * Computes HURREVAC-inspired Latest Evacuation Start & Clearance timing
 * per coastal district/sector based on 34-kt gale field arrival vs. clearance hours.
 */
export function computeHurrevacTiming(
  storm: CycloneData,
  district: DistrictImpact,
  sectorIndex: number,
  metrics?: DynamicStormMetrics,
  corridorThroughputPerHour?: number
): HurrevacSectorTiming {
  const landfallEtaHours = metrics?.estimatedTimeToLandfallHours ?? storm.riLeadTimeHours ?? 24;
  const sustainedKt = metrics?.peakSustainedWindKt ?? storm.maxSustainedWindKt;

  // 34-kt gale radius arrives ahead of the eye center (typically 3–11 hours prior)
  const galeLeadHours = Math.min(
    Math.max(2, landfallEtaHours * 0.45),
    Math.max(3, Math.round(sustainedKt / 14) + (district.coastalZone ? 1.5 : 0))
  );

  // Stagger downstream sectors slightly after the primary strike zone
  const galeOnsetHours = Math.max(
    0.25,
    Number((landfallEtaHours - galeLeadHours + sectorIndex * 1.25).toFixed(2))
  );

  // Exposed coastal-zone evacuee population fraction requiring transit
  const evacFraction =
    district.alertLevel === 'Red' ? 0.14 : district.alertLevel === 'Orange' ? 0.08 : 0.04;
  const exposedPopulationEst = Math.max(
    12000,
    Math.round(district.populationM * 1_000_000 * evacFraction)
  );

  const presetCorridorFlow =
    getRegionalPreset(storm.basinId).corridors[sectorIndex]?.baseThroughput;
  const flowPaxPerHour = Math.max(
    2800,
    corridorThroughputPerHour || presetCorridorFlow || (district.coastalZone ? 6400 : 4800)
  );
  const clearanceHoursNeeded = Number(
    Math.max(1.75, Math.min(20, exposedPopulationEst / flowPaxPerHour)).toFixed(2)
  );

  const marginHours = Number((galeOnsetHours - clearanceHoursNeeded).toFixed(2));

  let tier: EvacuationWindowTier;
  let countdownLabel: string;

  if (marginHours >= 2.5) {
    tier = 'SAFE';
    countdownLabel = `Safe Margin: +${formatHoursMinutes(marginHours)}`;
  } else if (marginHours > 0) {
    tier = 'CRITICAL';
    countdownLabel = `Critical: Start Within ${formatHoursMinutes(marginHours)}`;
  } else {
    tier = 'CLOSED';
    countdownLabel = 'Window Closed: Shelter-in-Place';
  }

  return {
    galeOnsetHours,
    clearanceHoursNeeded,
    marginHours,
    tier,
    countdownLabel,
    exposedPopulationEst
  };
}
