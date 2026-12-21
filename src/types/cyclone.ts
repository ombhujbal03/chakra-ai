export type AlertLevel = 'Red' | 'Orange' | 'Yellow' | 'Green';

export type ConsensusStatus = 'VERIFIED_LIVE' | 'LIKELY_ACTIVE' | 'UNCONFIRMED';

export interface ConsensusSourceHealthItem {
  online: boolean;
  latency_ms?: number | null;
  candidate_count?: number;
  verified_count?: number;
  error?: string;
}

export type ConsensusSourceHealth = Record<string, ConsensusSourceHealthItem>;

export type GlobalBasinId = 'nio' | 'natl' | 'wnp' | 'swio' | 'aus';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface TrackMilestone {
  id: string;
  time: string; // e.g. "09 Sep 00:00"
  timestamp: string; // ISO or human readable
  type: 'past' | 'current' | 'forecast';
  lat: number;
  lng: number;
  windSpeedKt: number;
  centralPressureHpa: number;
  category: string;
  isLandfall?: boolean;
}

export interface IntensityDataPoint {
  time: string;
  fullDate: string;
  observed?: number;
  forecast?: number;
  thresholdRI?: number;
  category: string;
}

export interface BlockDirective {
  name: string;
  hazardMetric: string;
  action: string;
  priority: string;
}

export interface DistrictImpact {
  id: string;
  district: string;
  state: string;
  alertLevel: AlertLevel;
  peakGustsKmh: number;
  stormSurgeM: string; // e.g. "3.5–4.2 m"
  surgeMin: number;
  surgeMax: number;
  populationM: number;
  evacuationDirective: string;
  structuralImpact: string;
  coastalZone: boolean;
  blockDirectives?: BlockDirective[];
  criticalInfrastructure?: string[];
}

export interface SensorStatusItem {
  id: string;
  name: string;
  sensorType: string;
  status: 'OBSCURED' | 'NOMINAL' | 'ACTIVE FALLBACK' | 'DEGRADED';
  badgeColor: 'red' | 'green' | 'blue' | 'yellow';
  description: string;
  channel: string;
  resolution: string;
  confidence: number;
}

export interface AttentionHead {
  id: string;
  name: string;
  label: string;
  description: string;
  focalFeature: string;
  temperaturePeak: string;
  weight: number;
}

export interface ClassificationBracket {
  code: string;
  range: string;
  label: string;
  minKt: number;
  maxKt: number;
}

export interface OpenMeteoLiveSnapshot {
  windKt: number;
  gustsKt: number;
  pressureHpa: number;
  windDirDeg: number;
  observedAtIso: string;
}

export interface ArchiveMetadata {
  year: number;
  peakIntensityLabel: string;
  landfallDate: string;
  affectedPopulation: string;
  sarPostMortem: string;
  keyLessons: string;
  autoArchived?: boolean;
  archivedAtIso?: string;
}

export interface CycloneData {
  id: string;
  name: string;
  basinId: GlobalBasinId;
  basinName: string;
  basin?: string;
  continent: string;
  agencyName: string;
  rsmcName: string;
  hemisphere: 'NH' | 'SH'; // Northern vs Southern (determines Coriolis swirl)
  status: string; // "Active system" | "Genesis Watch" | "Historical Archive"
  isLive?: boolean;
  liveGenesisStage?: 'ACTIVE' | 'GENESIS_WATCH';
  eonetId?: string;
  eonetSourceUrl?: string;
  openMeteoLive?: OpenMeteoLiveSnapshot;
  consensusStatus?: ConsensusStatus;
  consensusVotes?: number;
  consensusTotalSources?: number;
  consensusConfidence?: number;
  sourcesReporting?: string[];
  openMeteoVerified?: boolean;
  fixAgeHours?: number;
  lastFixIso?: string;
  isHistorical?: boolean;
  archiveMetadata?: ArchiveMetadata;
  categoryCode: string;
  categoryFull: string;
  patternBadge: string;
  riAlertText: string;
  riDeltaKt: number;
  confidenceScore: number;
  bulletinNo: number;
  regionTypeLabel: string; // "District / State", "County / State", etc.
  civilAgencyLabel: string; // "NDRF / SDMA", "FEMA / State EOC", etc.
  classificationScaleName: string; // "IMD Scale", "Saffir-Simpson", etc.
  classificationBrackets: ClassificationBracket[];
  
  // 5-Card Telemetry
  maxSustainedWindKt: number;
  gustWindKt: number;
  centralPressureHpa: number;
  dvorakRating: string;
  centreCoords: Coordinates;
  movementText: string;
  riProbabilityPercent: number;
  riLeadTimeHours: number;
  landfallWindowText: string;
  landfallLocationText: string;
  
  // Geospatial
  track: TrackMilestone[];
  coneOfUncertainty: Coordinates[];
  
  // Chart
  intensityEvolution: IntensityDataPoint[];
  
  // Sensors & Thermodynamics
  sensors: SensorStatusItem[];
  thermodynamics: {
    sstCelsius: number;
    shearKt: number;
    divergence: number;
    sstAnomalyCelsius: number;
    oceanHeatContentKj: number;
  };
  
  // Explainable AI
  attentionHeads: AttentionHead[];
  
  // District Risk
  districtImpacts: DistrictImpact[];
  
  // Decision Support
  officialAdvisory: {
    bulletinHeader: string;
    cycloneDesignation: string;
    locationSummary: string;
    intensitySummary: string;
    projectedLandfall: string;
    warningsSummary: string;
    portWarnings: string[];
    fishermenAdvisory: string;
  };
}

export interface BasinConfig {
  id: GlobalBasinId;
  name: string;
  continent: string;
  agency: string;
  rsmc: string;
  flag: string;
  satelliteConstellation: string;
  scaleName: string;
  centerCoords: Coordinates;
  defaultZoom: number;
}
