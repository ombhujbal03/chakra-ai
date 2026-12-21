import { BasinConfig, CycloneData, GlobalBasinId } from '../types/cyclone';

export const BASINS_CONFIG: Record<GlobalBasinId, BasinConfig> = {
  nio: {
    id: 'nio',
    name: 'North Indian Ocean',
    continent: 'Asia',
    agency: 'Ministry of Earth Sciences · IMD',
    rsmc: 'RSMC New Delhi',
    flag: '🇮🇳',
    satelliteConstellation: 'INSAT-3D / INSAT-3DR / INSAT-3DS + Oceansat-3 OSCAT',
    scaleName: 'IMD 7-Tier Scale',
    centerCoords: { lat: 14.5, lng: 84.0 },
    defaultZoom: 5
  },
  natl: {
    id: 'natl',
    name: 'North Atlantic & East Pacific',
    continent: 'North America',
    agency: 'NOAA · National Weather Service',
    rsmc: 'National Hurricane Center (Miami)',
    flag: '🇺🇸',
    satelliteConstellation: 'GOES-16 / GOES-18 ABI + SMAP Scatterometer',
    scaleName: 'Saffir-Simpson Scale',
    centerCoords: { lat: 21.0, lng: -72.0 },
    defaultZoom: 4
  },
  wnp: {
    id: 'wnp',
    name: 'Western North Pacific',
    continent: 'East & SE Asia',
    agency: 'Japan Meteorological Agency (JMA) · PAGASA',
    rsmc: 'RSMC Tokyo - Typhoon Center',
    flag: '🇯🇵',
    satelliteConstellation: 'Himawari-9 AHI + MetOp ASCAT',
    scaleName: 'JMA Typhoon Scale',
    centerCoords: { lat: 18.0, lng: 126.0 },
    defaultZoom: 4
  },
  swio: {
    id: 'swio',
    name: 'South-West Indian Ocean',
    continent: 'Africa & Island Nations',
    agency: 'Météo-France',
    rsmc: 'RSMC La Réunion',
    flag: '🇫🇷',
    satelliteConstellation: 'Meteosat-9 / Meteosat-11 (IODC) + ASCAT',
    scaleName: 'SWIO Intensity Scale',
    centerCoords: { lat: -15.0, lng: 62.0 },
    defaultZoom: 4
  },
  aus: {
    id: 'aus',
    name: 'Australian & South Pacific',
    continent: 'Oceania & Australia',
    agency: 'Australian Bureau of Meteorology (BOM)',
    rsmc: 'BOM TCWC Perth / Darwin',
    flag: '🇦🇺',
    satelliteConstellation: 'Himawari-9 / GOES-18 + MetOp ASCAT',
    scaleName: 'Australian Category Scale',
    centerCoords: { lat: -16.0, lng: 138.0 },
    defaultZoom: 4
  }
};

// Global Scale Brackets
export const SCALE_BRACKETS = {
  imd: [
    { code: 'D', range: '17–27 kt', label: 'Depression', minKt: 17, maxKt: 27 },
    { code: 'DD', range: '28–33 kt', label: 'Deep Depression', minKt: 28, maxKt: 33 },
    { code: 'CS', range: '34–47 kt', label: 'Cyclonic Storm', minKt: 34, maxKt: 47 },
    { code: 'SCS', range: '48–63 kt', label: 'Severe CS', minKt: 48, maxKt: 63 },
    { code: 'VSCS', range: '64–89 kt', label: 'Very Severe CS', minKt: 64, maxKt: 89 },
    { code: 'ESCS', range: '90–119 kt', label: 'Extremely Severe CS', minKt: 90, maxKt: 119 },
    { code: 'SuCS', range: '≥120 kt', label: 'Super Cyclonic Storm', minKt: 120, maxKt: 200 },
  ],
  saffirSimpson: [
    { code: 'TD', range: '<34 kt', label: 'Tropical Depression', minKt: 0, maxKt: 33 },
    { code: 'TS', range: '34–63 kt', label: 'Tropical Storm', minKt: 34, maxKt: 63 },
    { code: 'Cat 1', range: '64–82 kt', label: 'Category 1 Hurricane', minKt: 64, maxKt: 82 },
    { code: 'Cat 2', range: '83–95 kt', label: 'Category 2 Hurricane', minKt: 83, maxKt: 95 },
    { code: 'Cat 3', range: '96–112 kt', label: 'Major Hurricane (Cat 3)', minKt: 96, maxKt: 112 },
    { code: 'Cat 4', range: '113–136 kt', label: 'Major Hurricane (Cat 4)', minKt: 113, maxKt: 136 },
    { code: 'Cat 5', range: '≥137 kt', label: 'Catastrophic (Cat 5)', minKt: 137, maxKt: 200 },
  ],
  jma: [
    { code: 'TD', range: '<34 kt', label: 'Tropical Depression', minKt: 0, maxKt: 33 },
    { code: 'TS', range: '34–47 kt', label: 'Tropical Storm', minKt: 34, maxKt: 47 },
    { code: 'STS', range: '48–63 kt', label: 'Severe Tropical Storm', minKt: 48, maxKt: 63 },
    { code: 'TY', range: '64–84 kt', label: 'Typhoon', minKt: 64, maxKt: 84 },
    { code: 'Very Strong', range: '85–104 kt', label: 'Very Strong Typhoon', minKt: 85, maxKt: 104 },
    { code: 'Violent', range: '≥105 kt', label: 'Violent Typhoon', minKt: 105, maxKt: 200 },
  ],
  swio: [
    { code: 'MTS', range: '34–47 kt', label: 'Moderate Tropical Storm', minKt: 34, maxKt: 47 },
    { code: 'STS', range: '48–63 kt', label: 'Severe Tropical Storm', minKt: 48, maxKt: 63 },
    { code: 'TC', range: '64–89 kt', label: 'Tropical Cyclone', minKt: 64, maxKt: 89 },
    { code: 'ITC', range: '90–114 kt', label: 'Intense Tropical Cyclone', minKt: 90, maxKt: 114 },
    { code: 'VITC', range: '≥115 kt', label: 'Very Intense Tropical Cyclone', minKt: 115, maxKt: 200 },
  ],
  australian: [
    { code: 'Cat 1', range: '34–47 kt', label: 'Category 1 Cyclone', minKt: 34, maxKt: 47 },
    { code: 'Cat 2', range: '48–63 kt', label: 'Category 2 Cyclone', minKt: 48, maxKt: 63 },
    { code: 'Cat 3', range: '64–85 kt', label: 'Category 3 Severe TC', minKt: 64, maxKt: 85 },
    { code: 'Cat 4', range: '86–107 kt', label: 'Category 4 Severe TC', minKt: 86, maxKt: 107 },
    { code: 'Cat 5', range: '≥108 kt', label: 'Category 5 Severe TC', minKt: 108, maxKt: 200 },
  ]
};

const RAW_HISTORICAL_CYCLONES: Record<string, CycloneData> = {
  // 1. NORTH INDIAN OCEAN - MAHAVEG (Default Active)
  mahaveg: {
    id: 'mahaveg',
    name: 'MAHAVEG',
    basinId: 'nio',
    basinName: 'Bay of Bengal · North Indian Ocean',
    continent: 'Asia',
    agencyName: 'Ministry of Earth Sciences · IMD',
    rsmcName: 'RSMC New Delhi',
    hemisphere: 'NH',
    status: 'Active system',
    categoryCode: 'VSCS',
    categoryFull: 'Very Severe Cyclonic Storm',
    patternBadge: 'Pattern: Curved Band / Central Dense Overcast (CDO)',
    riAlertText: '⚠ Rapid Intensification alert: +34 kt / 24 h',
    riDeltaKt: 34,
    confidenceScore: 89,
    bulletinNo: 14,
    regionTypeLabel: 'District / State',
    civilAgencyLabel: 'NDRF / Odisha SDMA',
    classificationScaleName: 'IMD Scale',
    classificationBrackets: SCALE_BRACKETS.imd,
    
    maxSustainedWindKt: 82,
    gustWindKt: 95,
    centralPressureHpa: 962,
    dvorakRating: 'T5.5',
    centreCoords: { lat: 17.4, lng: 87.2 },
    movementText: 'NNW at 13 kt (24 km/h)',
    riProbabilityPercent: 71,
    riLeadTimeHours: 18,
    landfallWindowText: '11 Sep, 18:00 - 22:00 IST',
    landfallLocationText: 'Between Puri and Paradip, Odisha',
    
    track: [
      { id: 't-24', time: '10 Sep 00:00', timestamp: '2026-09-10T00:00:00Z', type: 'past', lat: 14.2, lng: 88.6, windSpeedKt: 45, centralPressureHpa: 994, category: 'CS' },
      { id: 't-18', time: '10 Sep 06:00', timestamp: '2026-09-10T06:00:00Z', type: 'past', lat: 15.1, lng: 88.1, windSpeedKt: 55, centralPressureHpa: 986, category: 'SCS' },
      { id: 't-12', time: '10 Sep 12:00', timestamp: '2026-09-10T12:00:00Z', type: 'past', lat: 15.9, lng: 87.7, windSpeedKt: 68, centralPressureHpa: 978, category: 'VSCS' },
      { id: 't-6',  time: '10 Sep 18:00', timestamp: '2026-09-10T18:00:00Z', type: 'past', lat: 16.7, lng: 87.4, windSpeedKt: 76, centralPressureHpa: 970, category: 'VSCS' },
      { id: 't-0',  time: '11 Sep 00:00', timestamp: '2026-09-11T00:00:00Z', type: 'current', lat: 17.4, lng: 87.2, windSpeedKt: 82, centralPressureHpa: 962, category: 'VSCS' },
      { id: 't+6',  time: '11 Sep 06:00', timestamp: '2026-09-11T06:00:00Z', type: 'forecast', lat: 18.2, lng: 86.9, windSpeedKt: 86, centralPressureHpa: 956, category: 'VSCS' },
      { id: 't+12', time: '11 Sep 12:00', timestamp: '2026-09-11T12:00:00Z', type: 'forecast', lat: 19.1, lng: 86.5, windSpeedKt: 84, centralPressureHpa: 958, category: 'VSCS' },
      { id: 't+18', time: '11 Sep 18:00', timestamp: '2026-09-11T18:00:00Z', type: 'forecast', lat: 19.8, lng: 86.0, windSpeedKt: 80, centralPressureHpa: 964, category: 'VSCS', isLandfall: true },
      { id: 't+24', time: '12 Sep 00:00', timestamp: '2026-09-12T00:00:00Z', type: 'forecast', lat: 20.6, lng: 85.6, windSpeedKt: 62, centralPressureHpa: 976, category: 'SCS' },
      { id: 't+36', time: '12 Sep 12:00', timestamp: '2026-09-12T12:00:00Z', type: 'forecast', lat: 21.8, lng: 85.2, windSpeedKt: 40, centralPressureHpa: 990, category: 'CS' }
    ],
    coneOfUncertainty: [
      { lat: 17.4, lng: 87.2 },
      { lat: 18.0, lng: 86.2 },
      { lat: 19.0, lng: 85.5 },
      { lat: 20.2, lng: 84.8 },
      { lat: 21.3, lng: 84.3 },
      { lat: 22.8, lng: 84.1 },
      { lat: 23.4, lng: 85.9 },
      { lat: 21.9, lng: 86.4 },
      { lat: 20.5, lng: 87.1 },
      { lat: 19.4, lng: 87.5 },
      { lat: 18.5, lng: 87.7 },
      { lat: 17.4, lng: 87.2 }
    ],
    
    intensityEvolution: [
      { time: '07 Sep', fullDate: '07 Sep 00:00 UTC', observed: 20, category: 'D' },
      { time: '08 Sep', fullDate: '08 Sep 00:00 UTC', observed: 32, category: 'DD' },
      { time: '09 Sep', fullDate: '09 Sep 00:00 UTC', observed: 48, category: 'SCS' },
      { time: '10 Sep', fullDate: '10 Sep 00:00 UTC', observed: 70, category: 'VSCS' },
      { time: '11 Sep', fullDate: '11 Sep 00:00 UTC', observed: 82, forecast: 82, thresholdRI: 64, category: 'VSCS' },
      { time: '12 Sep', fullDate: '12 Sep 00:00 UTC', forecast: 62, thresholdRI: 64, category: 'SCS' },
      { time: '13 Sep', fullDate: '13 Sep 00:00 UTC', forecast: 24, thresholdRI: 64, category: 'DD' }
    ],
    
    sensors: [
      { id: 'insat-tir', name: 'INSAT-3DR TIR-1', sensorType: 'Thermal IR (10.8 µm)', status: 'OBSCURED', badgeColor: 'red', description: 'Central Dense Overcast (CDO) masks the eye.', channel: 'Ch-4 Thermal IR', resolution: '4 km nadir', confidence: 42 },
      { id: 'insat-wv', name: 'INSAT-3D Water Vapour', sensorType: 'Moisture (6.7 µm)', status: 'NOMINAL', badgeColor: 'green', description: 'Dry-air intrusion on western flank; strong upper-level outflow.', channel: 'Ch-3 WV', resolution: '8 km nadir', confidence: 88 },
      { id: 'oceansat-oscat', name: 'Oceansat-3 OSCAT', sensorType: 'Ku-band Scatterometer', status: 'ACTIVE FALLBACK', badgeColor: 'blue', description: 'Surface circulation center resolved below cloud canopy.', channel: 'Ku-band 13.5 GHz', resolution: '25 km grid', confidence: 96 },
      { id: 'metop-ascat', name: 'MetOp ASCAT', sensorType: 'C-band Scatterometer', status: 'NOMINAL', badgeColor: 'green', description: 'Peak surface winds 79 kt confirmed in northeast quadrant.', channel: 'C-band 5.25 GHz', resolution: '12.5 km swath', confidence: 91 },
      { id: 'era5-thermo', name: 'ERA5 Thermodynamics', sensorType: 'Reanalysis Coupling', status: 'NOMINAL', badgeColor: 'green', description: 'SST anomaly +1.3°C, low vertical wind shear corridor (< 10 kt).', channel: '0.25° Grids', resolution: 'Global 31 km', confidence: 94 }
    ],
    
    thermodynamics: { sstCelsius: 30.4, shearKt: 6.2, divergence: 18.5, sstAnomalyCelsius: 1.3, oceanHeatContentKj: 118 },
    
    attentionHeads: [
      { id: 'head-3', name: 'Head 3 - Primary eyewall', label: 'Eyewall High-Gradient Core', description: 'Neural network localizes highest-gradient inner tangential wind velocity ring.', focalFeature: 'Inner Eyewall Boundary', temperaturePeak: '-84.2°C Cloud Top', weight: 0.44 },
      { id: 'head-7', name: 'Head 7 - Spiral rainband convection', label: 'Outer Convective Bands', description: 'Focuses on moisture-carrying north-eastern feeder band from northern Bay of Bengal.', focalFeature: 'NE Spiral Feeder Arm', temperaturePeak: '-76.0°C Inflow Cluster', weight: 0.32 },
      { id: 'head-2', name: 'Head 2 - Deep convective core', label: 'Central Dense Overcast Core', description: 'Tracks explosive bursts of overshooting tops in CDO.', focalFeature: 'Overshooting Towers', temperaturePeak: '-88.5°C Penetration', weight: 0.24 }
    ],
    
    // STRICT HIERARCHY: Puri is #1 with 165 km/h gusts and 3.5–4.2 m surge
    districtImpacts: [
      { 
        id: 'puri', 
        district: 'Puri', 
        state: 'Odisha', 
        alertLevel: 'Red', 
        peakGustsKmh: 165, 
        stormSurgeM: '3.5–4.2 m', 
        surgeMin: 3.5, 
        surgeMax: 4.2, 
        populationM: 1.70, 
        evacuationDirective: 'Complete evacuation within 5 km of coast; halt religious gatherings.', 
        structuralImpact: 'Kutcha house damage, extensive power grid collapse, uprooting of large trees.', 
        coastalZone: true,
        blockDirectives: [
          {
            name: 'Krushnaprasad Block (Chilika Coast)',
            hazardMetric: '3.8 m Astronomical Surge Inundation',
            action: '100% Mandatory Evacuation to RCC Cyclone Shelters (Priority 1)',
            priority: 'Priority 1 - Immediate'
          },
          {
            name: 'Astaranga Block',
            hazardMetric: '160 km/h Landfall Gusts & Breakers',
            action: 'Fishing jetties shut down; mechanised craft hauled inland',
            priority: 'Priority 1 - Immediate'
          },
          {
            name: 'Satyabadi & Brahmagiri Blocks',
            hazardMetric: '140 km/h Sustained Gale Winds',
            action: 'Pre-position ODRAF chainsaw and tree-clearing rapid teams',
            priority: 'Priority 2 - High'
          }
        ],
        criticalInfrastructure: [
          'Paradip Port: Great Danger Signal 10 (GD-X) hoisted — all marine cargo operations suspended',
          'Biju Patnaik International (BBI) Airport: Civil aviation operations suspended from 14:00 IST',
          'Puri-Khurda Railway Corridor: East Coast Railway suspended express and local traffic',
          'Grid Substation Puri: Pre-emptive power grid trip scheduled 2 hours prior to landfall'
        ]
      },
      { 
        id: 'jagatsinghpur', 
        district: 'Jagatsinghpur', 
        state: 'Odisha', 
        alertLevel: 'Red', 
        peakGustsKmh: 145, 
        stormSurgeM: '2.5–3.0 m', 
        surgeMin: 2.5, 
        surgeMax: 3.0, 
        populationM: 1.14, 
        evacuationDirective: 'Suspend Paradip port operations; stage 6 NDRF battalions in Erasama.', 
        structuralImpact: 'Coastal inundation, saline ingress into farmlands, roof damage.', 
        coastalZone: true,
        blockDirectives: [
          {
            name: 'Erasama Block (Vulnerable Lowland)',
            hazardMetric: '3.0 m Sea Surge Surge',
            action: 'Mass evacuation of coastal hamlets to multi-purpose cyclone shelters',
            priority: 'Priority 1 - Immediate'
          },
          {
            name: 'Kujang Block',
            hazardMetric: '140 km/h Gusts',
            action: 'Securing oil refinery pipelines and chemical storage installations',
            priority: 'Priority 2 - High'
          }
        ],
        criticalInfrastructure: [
          'Paradip Port: Signal 10 active; deep-water vessels instructed to navigate to open sea',
          'IOCL Paradip Refinery: Non-essential process units placed on hot-standby'
        ]
      },
      { id: 'kendrapara', district: 'Kendrapara', state: 'Odisha', alertLevel: 'Orange', peakGustsKmh: 120, stormSurgeM: '1.8–2.4 m', surgeMin: 1.8, surgeMax: 2.4, populationM: 1.44, evacuationDirective: 'Open cyclone shelters, clear low-lying hamlets in Rajnagar block.', structuralImpact: 'Tree fall, intermediate power loss, saline embankment breaches.', coastalZone: true },
      { id: 'khordha', district: 'Khordha', state: 'Odisha', alertLevel: 'Orange', peakGustsKmh: 105, stormSurgeM: '1.0–1.4 m', surgeMin: 1.0, surgeMax: 1.4, populationM: 2.25, evacuationDirective: 'Pre-position urban drainage pumps; keep Bhubaneswar airport on standby.', structuralImpact: 'Urban waterlogging in Bhubaneswar municipal area, broken signboards.', coastalZone: false },
      { id: 'balasore', district: 'Balasore', state: 'Odisha', alertLevel: 'Yellow', peakGustsKmh: 85, stormSurgeM: '< 1.0 m', surgeMin: 0.6, surgeMax: 1.0, populationM: 2.32, evacuationDirective: 'Monitor Subarnarekha river levels; activate control rooms 24x7.', structuralImpact: 'Heavy rain showers, squally winds, localized waterlogging.', coastalZone: true },
      { id: 'purba-medinipur', district: 'Purba Medinipur', state: 'West Bengal', alertLevel: 'Yellow', peakGustsKmh: 75, stormSurgeM: '1.0–1.3 m', surgeMin: 1.0, surgeMax: 1.3, populationM: 5.09, evacuationDirective: 'Enforce fishing ban; restrict tourists from Digha beach promenades.', structuralImpact: 'Rough seas, beach overtopping at high tide in Digha.', coastalZone: true },
      { id: 'srikakulam', district: 'Srikakulam', state: 'Andhra Pradesh', alertLevel: 'Green', peakGustsKmh: 55, stormSurgeM: '< 0.5 m', surgeMin: 0.2, surgeMax: 0.5, populationM: 2.70, evacuationDirective: 'Maintain routine watch; keep bulletins circulating via VHF radios.', structuralImpact: 'Squally surface winds, moderate rainfall, no structural disruption.', coastalZone: true }
    ],
    
    officialAdvisory: {
      bulletinHeader: 'INDIA METEOROLOGICAL DEPARTMENT\nREGIONAL SPECIALISED METEOROLOGICAL CENTRE - TROPICAL CYCLONES, NEW DELHI\nTROPICAL CYCLONE ADVISORY NO. 14',
      cycloneDesignation: 'VERY SEVERE CYCLONIC STORM "MAHAVEG" OVER NORTHWEST AND ADJOINING WESTCENTRAL BAY OF BENGAL',
      locationSummary: 'CYCLONIC STORM MAHAVEG LOCATED NEAR 17.4°N, 87.2°E AT 0600 UTC (11:30 IST), APPROXIMATELY 270 KM SOUTH-SOUTHEAST OF PURI (ODISHA) AND 310 KM SOUTH OF PARADIP.',
      intensitySummary: 'CURRENT MAXIMUM SUSTAINED SURFACE WIND: 82 KT (152 KM/H) GUSTING TO 95 KT (176 KM/H). ESTIMATED CENTRAL PRESSURE: 962 HPA. DVORAK CURRENT INTENSITY: T5.5.',
      projectedLandfall: 'THE SYSTEM IS HIGHLY LIKELY TO MOVE NORTH-NORTHWESTWARDS AND CROSS ODISHA COAST BETWEEN PURI AND PARADIP DURING 11TH SEPTEMBER EVENING (18:00 - 22:00 IST) AS A VERY SEVERE CYCLONIC STORM WITH MAXIMUM SUSTAINED WIND SPEED OF 150-160 KM/H GUSTING TO 175 KM/H.',
      warningsSummary: 'RED WARNING (TAKE ACTION) ISSUED FOR PURI AND JAGATSINGHPUR DISTRICTS. ORANGE WARNING (BE PREPARED) FOR KENDRAPARA AND KHORDHA DISTRICTS. ASTRONOMICAL STORM SURGE OF 3.5 TO 4.2 METRES ABOVE NORMAL TIDE EXPECTED TO INUNDATE LOW LYING AREAS OF PURI AT LANDFALL.',
      portWarnings: [
        'PARADIP PORT: HOIST GREAT DANGER SIGNAL NO. GD-X (TEN)',
        'GOPALPUR PORT: HOIST DANGER SIGNAL NO. D-VIII (EIGHT)',
        'DHAMRA PORT: HOIST DANGER SIGNAL NO. D-VIII (EIGHT)'
      ],
      fishermenAdvisory: 'TOTAL SUSPENSION OF FISHING OPERATIONS OVER NORTH & CENTRAL BAY OF BENGAL UNTIL 13TH SEPTEMBER. FISHERMEN OUT AT DEEP SEAS ARE ADVISED TO RETURN TO HARBOUR IMMEDIATELY.'
    }
  },

  // AMPHAN (NIO Archive)
  amphan: {
    id: 'amphan',
    name: 'AMPHAN',
    basinId: 'nio',
    basinName: 'Bay of Bengal · North Indian Ocean',
    continent: 'Asia',
    agencyName: 'Ministry of Earth Sciences · IMD',
    rsmcName: 'RSMC New Delhi',
    hemisphere: 'NH',
    status: 'Archive replay',
    categoryCode: 'SuCS',
    categoryFull: 'Super Cyclonic Storm',
    patternBadge: 'Pattern: Pin-hole Eye / Symmetrical CDO Ring',
    riAlertText: '⚠ Extreme Rapid Intensification: +70 kt / 24 h (Cat 1 to Cat 5)',
    riDeltaKt: 70,
    confidenceScore: 97,
    bulletinNo: 28,
    regionTypeLabel: 'District / State',
    civilAgencyLabel: 'NDRF / West Bengal SDMA',
    classificationScaleName: 'IMD Scale',
    classificationBrackets: SCALE_BRACKETS.imd,
    
    maxSustainedWindKt: 135,
    gustWindKt: 155,
    centralPressureHpa: 920,
    dvorakRating: 'T6.5',
    centreCoords: { lat: 21.6, lng: 88.3 },
    movementText: 'NNE at 15 kt (28 km/h)',
    riProbabilityPercent: 94,
    riLeadTimeHours: 24,
    landfallWindowText: '20 May 2020, 14:30 - 18:30 IST',
    landfallLocationText: 'Digha to Hatiya Islands across Sundarbans, West Bengal',
    
    track: [
      { id: 'a-48', time: '18 May 00:00', timestamp: '2020-05-18T00:00:00Z', type: 'past', lat: 13.4, lng: 86.4, windSpeedKt: 65, centralPressureHpa: 980, category: 'VSCS' },
      { id: 'a-24', time: '19 May 00:00', timestamp: '2020-05-19T00:00:00Z', type: 'past', lat: 16.0, lng: 86.8, windSpeedKt: 135, centralPressureHpa: 920, category: 'SuCS' },
      { id: 'a-12', time: '19 May 12:00', timestamp: '2020-05-19T12:00:00Z', type: 'past', lat: 17.8, lng: 87.1, windSpeedKt: 125, centralPressureHpa: 930, category: 'ESCS' },
      { id: 'a-0',  time: '20 May 00:00', timestamp: '2020-05-20T00:00:00Z', type: 'current', lat: 19.8, lng: 87.7, windSpeedKt: 105, centralPressureHpa: 950, category: 'ESCS' },
      { id: 'a+6',  time: '20 May 06:00', timestamp: '2020-05-20T06:00:00Z', type: 'forecast', lat: 21.6, lng: 88.3, windSpeedKt: 90, centralPressureHpa: 960, category: 'ESCS', isLandfall: true }
    ],
    coneOfUncertainty: [
      { lat: 19.8, lng: 87.7 }, { lat: 20.4, lng: 87.0 }, { lat: 21.2, lng: 87.4 }, { lat: 22.2, lng: 87.8 }, { lat: 23.5, lng: 88.5 }, { lat: 22.0, lng: 89.2 }, { lat: 20.8, lng: 88.7 }, { lat: 19.8, lng: 87.7 }
    ],
    intensityEvolution: [
      { time: '16 May', fullDate: '16 May 00:00 UTC', observed: 25, category: 'D' },
      { time: '17 May', fullDate: '17 May 00:00 UTC', observed: 45, category: 'CS' },
      { time: '18 May', fullDate: '18 May 00:00 UTC', observed: 70, category: 'VSCS' },
      { time: '19 May', fullDate: '19 May 00:00 UTC', observed: 135, forecast: 135, thresholdRI: 64, category: 'SuCS' },
      { time: '20 May', fullDate: '20 May 00:00 UTC', forecast: 105, thresholdRI: 64, category: 'ESCS' }
    ],
    sensors: [
      { id: 'insat-tir', name: 'INSAT-3DR TIR-1', sensorType: 'Thermal IR (10.8 µm)', status: 'NOMINAL', badgeColor: 'green', description: 'Stadium-effect eyewall resolved with central temperatures -88°C.', channel: 'Ch-4 Thermal IR', resolution: '4 km', confidence: 96 },
      { id: 'insat-wv', name: 'INSAT-3D Water Vapour', sensorType: 'Moisture (6.7 µm)', status: 'NOMINAL', badgeColor: 'green', description: 'Symmetrical radial outflow across all quadrants.', channel: 'Ch-3 WV', resolution: '8 km', confidence: 95 },
      { id: 'oceansat-oscat', name: 'Oceansat-3 OSCAT', sensorType: 'Ku-band Scatterometer', status: 'NOMINAL', badgeColor: 'green', description: 'Full vortex structure measured; hurricane-force winds spanning 180 km.', channel: 'Ku-band', resolution: '25 km', confidence: 98 },
      { id: 'era5-thermo', name: 'ERA5 Thermodynamics', sensorType: 'Reanalysis', status: 'NOMINAL', badgeColor: 'green', description: 'Extreme Bay of Bengal OHC (>130 kJ/cm²), SST 31.0°C.', channel: '0.25° Grids', resolution: '31 km', confidence: 99 }
    ],
    thermodynamics: { sstCelsius: 31.0, shearKt: 4.8, divergence: 22.4, sstAnomalyCelsius: 1.8, oceanHeatContentKj: 135 },
    attentionHeads: [
      { id: 'head-3', name: 'Head 3 - Primary eyewall', label: 'Pin-hole Eye Stadium', description: 'Circular attention ring locked on 18-km diameter super-eyewall.', focalFeature: 'Inner Eyewall', temperaturePeak: '-88.2°C', weight: 0.52 },
      { id: 'head-7', name: 'Head 7 - Spiral rainband convection', label: 'Massive Outer Spiral', description: 'Massive moisture bands reaching Bengal and Bangladesh coasts.', focalFeature: 'Primary Band', temperaturePeak: '-82.0°C', weight: 0.28 },
      { id: 'head-2', name: 'Head 2 - Deep convective core', label: 'Explosive Core Convection', description: 'Vigorous tropopause-penetrating convective tops.', focalFeature: 'Overshooting Tops', temperaturePeak: '-91.4°C', weight: 0.20 }
    ],
    districtImpacts: [
      { id: 'south-24-parganas', district: 'South 24 Parganas', state: 'West Bengal', alertLevel: 'Red', peakGustsKmh: 185, stormSurgeM: '4.5–5.5 m', surgeMin: 4.5, surgeMax: 5.5, populationM: 8.16, evacuationDirective: 'Mandatory evacuation of island dwellers in Gosaba and Sagar Island.', structuralImpact: 'Catastrophic destruction of embankments, mud house collapse.', coastalZone: true },
      { id: 'north-24-parganas', district: 'North 24 Parganas', state: 'West Bengal', alertLevel: 'Red', peakGustsKmh: 160, stormSurgeM: '3.0–4.0 m', surgeMin: 3.0, surgeMax: 4.0, populationM: 10.0, evacuationDirective: 'Move residents along riverine islands to cyclone shelters.', structuralImpact: 'Severe power grid damage, extensive highway tree fall.', coastalZone: true },
      { id: 'kolkata', district: 'Kolkata', state: 'West Bengal', alertLevel: 'Red', peakGustsKmh: 130, stormSurgeM: '1.5–2.0 m', surgeMin: 1.5, surgeMax: 2.0, populationM: 4.50, evacuationDirective: 'Ground all flights at NSCBI airport; suspend metro services.', structuralImpact: 'Widespread urban tree uprooting, power outage, street flooding.', coastalZone: false }
    ],
    officialAdvisory: {
      bulletinHeader: 'INDIA METEOROLOGICAL DEPARTMENT\nREGIONAL SPECIALISED METEOROLOGICAL CENTRE, NEW DELHI\nHISTORICAL REPLAY ADVISORY - AMPHAN',
      cycloneDesignation: 'SUPER CYCLONIC STORM "AMPHAN"',
      locationSummary: 'SYSTEM LOCATED NEAR 21.6°N, 88.3°E CROSSING WEST BENGAL COAST.',
      intensitySummary: 'MAXIMUM SUSTAINED WINDS: 135 KT GUSTING TO 155 KT. CENTRAL PRESSURE 920 HPA.',
      projectedLandfall: 'LANDFALL NEAR SUNDARBANS (DIGHA TO BAKKHALI) ON 20 MAY 2020.',
      warningsSummary: 'MAXIMUM RED WARNING FOR SOUTH 24 PARGANAS, NORTH 24 PARGANAS AND KOLKATA.',
      portWarnings: ['KOLKATA PORT: GD-X', 'HALDIA PORT: GD-X'],
      fishermenAdvisory: 'TOTAL FISHING BAN ENFORCED.'
    }
  },

  // 2. NORTH ATLANTIC - HURRICANE MILTON
  milton: {
    id: 'milton',
    name: 'HURRICANE MILTON',
    basinId: 'natl',
    basinName: 'Gulf of Mexico · North Atlantic Basin',
    continent: 'North America',
    agencyName: 'NOAA · National Weather Service',
    rsmcName: 'National Hurricane Center (RSMC Miami)',
    hemisphere: 'NH',
    status: 'Active / Historic System',
    categoryCode: 'Cat 5',
    categoryFull: 'Category 5 Major Hurricane',
    patternBadge: 'Pattern: Pin-hole Stadium Eyewall / CDO Ring',
    riAlertText: '⚠ Explosive Rapid Intensification: +80 kt / 24 h (Cat 1 to Cat 5)',
    riDeltaKt: 80,
    confidenceScore: 98,
    bulletinNo: 18,
    regionTypeLabel: 'County / State',
    civilAgencyLabel: 'FEMA / Florida DEM',
    classificationScaleName: 'Saffir-Simpson Scale',
    classificationBrackets: SCALE_BRACKETS.saffirSimpson,
    
    maxSustainedWindKt: 155,
    gustWindKt: 180,
    centralPressureHpa: 902,
    dvorakRating: 'T7.5',
    centreCoords: { lat: 23.8, lng: -85.5 },
    movementText: 'ENE at 14 kt (26 km/h) toward Florida West Coast',
    riProbabilityPercent: 96,
    riLeadTimeHours: 24,
    landfallWindowText: '09 Oct, 20:00 - 23:00 EDT',
    landfallLocationText: 'Tampa Bay / Sarasota County Coast, Florida',
    
    track: [
      { id: 'm-36', time: '07 Oct 06:00', timestamp: '2024-10-07T06:00:00Z', type: 'past', lat: 21.8, lng: -92.4, windSpeedKt: 75, centralPressureHpa: 981, category: 'Cat 1' },
      { id: 'm-24', time: '07 Oct 18:00', timestamp: '2024-10-07T18:00:00Z', type: 'past', lat: 22.1, lng: -90.5, windSpeedKt: 150, centralPressureHpa: 905, category: 'Cat 5' },
      { id: 'm-12', time: '08 Oct 06:00', timestamp: '2024-10-08T06:00:00Z', type: 'past', lat: 22.8, lng: -88.0, windSpeedKt: 135, centralPressureHpa: 923, category: 'Cat 4' },
      { id: 'm-0',  time: '08 Oct 18:00', timestamp: '2024-10-08T18:00:00Z', type: 'current', lat: 23.8, lng: -85.5, windSpeedKt: 155, centralPressureHpa: 902, category: 'Cat 5' },
      { id: 'm+12', time: '09 Oct 06:00', timestamp: '2024-10-09T06:00:00Z', type: 'forecast', lat: 25.4, lng: -84.1, windSpeedKt: 130, centralPressureHpa: 925, category: 'Cat 4' },
      { id: 'm+24', time: '09 Oct 18:00', timestamp: '2024-10-09T18:00:00Z', type: 'forecast', lat: 27.2, lng: -82.6, windSpeedKt: 110, centralPressureHpa: 948, category: 'Cat 3', isLandfall: true },
      { id: 'm+36', time: '10 Oct 06:00', timestamp: '2024-10-10T06:00:00Z', type: 'forecast', lat: 28.6, lng: -80.5, windSpeedKt: 75, centralPressureHpa: 975, category: 'Cat 1' }
    ],
    coneOfUncertainty: [
      { lat: 23.8, lng: -85.5 }, { lat: 24.8, lng: -85.2 }, { lat: 26.2, lng: -84.2 }, { lat: 27.9, lng: -83.1 },
      { lat: 29.2, lng: -81.0 }, { lat: 28.0, lng: -79.8 }, { lat: 26.5, lng: -81.4 }, { lat: 25.1, lng: -83.2 },
      { lat: 23.8, lng: -85.5 }
    ],
    intensityEvolution: [
      { time: '06 Oct', fullDate: '06 Oct 00:00 UTC', observed: 45, category: 'TS' },
      { time: '07 Oct', fullDate: '07 Oct 00:00 UTC', observed: 75, category: 'Cat 1' },
      { time: '07 Oct 18:00', fullDate: '07 Oct 18:00 UTC', observed: 155, category: 'Cat 5' },
      { time: '08 Oct', fullDate: '08 Oct 00:00 UTC', observed: 135, category: 'Cat 4' },
      { time: '08 Oct 18:00', fullDate: '08 Oct 18:00 UTC', observed: 155, forecast: 155, thresholdRI: 64, category: 'Cat 5' },
      { time: '09 Oct', fullDate: '09 Oct 00:00 UTC', forecast: 130, thresholdRI: 64, category: 'Cat 4' },
      { time: '10 Oct', fullDate: '10 Oct 00:00 UTC', forecast: 90, thresholdRI: 64, category: 'Cat 2' }
    ],
    sensors: [
      { id: 'goes-abi', name: 'GOES-16 ABI Band 13', sensorType: 'Clean Window IR (10.3 µm)', status: 'NOMINAL', badgeColor: 'green', description: 'Stadium-effect eye with -86°C cloud tops; 1-minute mesoscale scans active.', channel: 'Band 13 Clean IR', resolution: '2 km nadir', confidence: 99 },
      { id: 'smap-scatter', name: 'SMAP Radiometer', sensorType: 'L-band Scatterometry', status: 'NOMINAL', badgeColor: 'green', description: 'Surface winds verified up to 150 kt without rain-saturation clipping.', channel: 'L-band (1.4 GHz)', resolution: '40 km swath', confidence: 97 },
      { id: 'goes-glm', name: 'GOES-16 GLM Lightning', sensorType: 'Optical Lightning Mapper', status: 'NOMINAL', badgeColor: 'green', description: 'High flash density ring in eyewall confirming active intense eyewall convection.', channel: 'Optical 777.4 nm', resolution: '8 km', confidence: 95 },
      { id: 'era5-gulf', name: 'ERA5 / GFS Thermodynamics', sensorType: 'Ocean Coupling', status: 'NOMINAL', badgeColor: 'green', description: 'Gulf Loop Current OHC >120 kJ/cm², SST 30.8°C fueling historic rapid intensification.', channel: 'Coupled GFS', resolution: '13 km', confidence: 98 }
    ],
    thermodynamics: { sstCelsius: 30.8, shearKt: 7.5, divergence: 21.0, sstAnomalyCelsius: 1.6, oceanHeatContentKj: 125 },
    attentionHeads: [
      { id: 'head-3', name: 'Head 3 - Primary eyewall', label: 'Pin-hole Eyewall Core', description: 'Neural network locks onto the compact 12-km diameter pin-hole eye structure.', focalFeature: 'Compact Inner Core', temperaturePeak: '-86.4°C Eye Ring', weight: 0.55 },
      { id: 'head-7', name: 'Head 7 - Spiral rainband convection', label: 'Gulf Inflow Band', description: 'Analyzes extensive southeastern moisture plume drawing warm water across the Yucatan.', focalFeature: 'SE Gulf Inflow Arm', temperaturePeak: '-78.2°C Outer Feeder', weight: 0.25 },
      { id: 'head-2', name: 'Head 2 - Deep convective core', label: 'Overshooting Eyewall Tops', description: 'Identifies deep convection towers piercing into lower stratosphere.', focalFeature: 'Stratospheric Injections', temperaturePeak: '-90.1°C Extreme Top', weight: 0.20 }
    ],
    districtImpacts: [
      { id: 'sarasota', district: 'Sarasota County', state: 'Florida', alertLevel: 'Red', peakGustsKmh: 205, stormSurgeM: '3.5–4.5 m', surgeMin: 3.5, surgeMax: 4.5, populationM: 0.44, evacuationDirective: 'MANDATORY EVACUATION for Zones A, B, and manufactured homes. Curfew enacted.', structuralImpact: 'Catastrophic barrier island wash-over (Siesta Key), complete roof losses, grid destruction.', coastalZone: true },
      { id: 'pinellas', district: 'Pinellas County', state: 'Florida', alertLevel: 'Red', peakGustsKmh: 195, stormSurgeM: '3.0–4.0 m', surgeMin: 3.0, surgeMax: 4.0, populationM: 0.96, evacuationDirective: 'MANDATORY EVACUATION for Zones A, B, C. Barrier island access shut down.', structuralImpact: 'Major storm surge flooding in St. Petersburg and Clearwater, structural wall collapses.', coastalZone: true },
      { id: 'hillsborough', district: 'Hillsborough County', state: 'Florida', alertLevel: 'Red', peakGustsKmh: 175, stormSurgeM: '2.5–3.5 m', surgeMin: 2.5, surgeMax: 3.5, populationM: 1.51, evacuationDirective: 'Evacuate Zone A & B; Tampa emergency shelters activated at full capacity.', structuralImpact: 'Severe storm surge in Tampa Bay & Hillsborough River, fallen cranes, power loss.', coastalZone: true },
      { id: 'manatee', district: 'Manatee County', state: 'Florida', alertLevel: 'Red', peakGustsKmh: 185, stormSurgeM: '3.0–4.0 m', surgeMin: 3.0, surgeMax: 4.0, populationM: 0.41, evacuationDirective: 'Mandatory evacuation for coastal islands Anna Maria & Holmes Beach.', structuralImpact: 'Extensive beach erosion, highway inundation, mobile home park devastation.', coastalZone: true },
      { id: 'pasco', district: 'Pasco County', state: 'Florida', alertLevel: 'Orange', peakGustsKmh: 140, stormSurgeM: '2.0–2.8 m', surgeMin: 2.0, surgeMax: 2.8, populationM: 0.58, evacuationDirective: 'Evacuate Zone A low-lying coastal marshes along Gulf Coast.', structuralImpact: 'Coastal road inundation, tree fall on residential dwellings, localized flooding.', coastalZone: true }
    ],
    officialAdvisory: {
      bulletinHeader: 'NATIONAL HURRICANE CENTER MIAMI FL\nINTERMEDIATE ADVISORY NUMBER 18\nHURRICANE MILTON BULLETIN',
      cycloneDesignation: 'POTENTIALLY CATASTROPHIC CATEGORY 5 HURRICANE MILTON',
      locationSummary: 'MILTON LOCATED NEAR 23.8N 85.5W AT 1800 UTC (2 PM EDT), APPROXIMATELY 480 MILES (770 KM) SW OF TAMPA FLORIDA.',
      intensitySummary: 'MAXIMUM SUSTAINED WINDS: 155 KT (180 MPH / 290 KM/H) GUSTING TO 215 MPH. MINIMUM CENTRAL PRESSURE: 902 MB (26.64 INCHES).',
      projectedLandfall: 'MILTON WILL CROSS THE EASTERN GULF OF MEXICO AND MAKE LANDFALL ALONG THE FLORIDA GULF COAST WEDNESDAY NIGHT NEAR TAMPA BAY OR SARASOTA.',
      warningsSummary: 'STORM SURGE WARNING AND HURRICANE WARNING IN EFFECT FOR FLORIDA WEST COAST FROM FLAMINGO TO YANKEETOWN. LIFE-THREATENING STORM SURGE OF 10 TO 15 FEET EXPECTED IN TAMPA BAY AND CHARLOTTE HARBOR.',
      portWarnings: [
        'PORT TAMPA BAY: PORT CONDITION ZULU (CLOSED TO ALL MARITIME TRAFFIC)',
        'SEAPORT MANATEE: PORT CONDITION ZULU',
        'PORT OF ST. PETERSBURG: SUSPEND ALL OPERATIONS'
      ],
      fishermenAdvisory: 'ALL VESSELS IN EASTERN GULF OF MEXICO MUST SEEK SAFE HARBOR IMMEDIATELY. EXTREMELY DANGEROUS SEAS OVER 45 FEET OBSERVED.'
    }
  },

  // 3. WESTERN NORTH PACIFIC - SUPER TYPHOON YAGI
  yagi: {
    id: 'yagi',
    name: 'SUPER TYPHOON YAGI',
    basinId: 'wnp',
    basinName: 'South China Sea / Philippine Sea · West Pacific',
    continent: 'East & SE Asia',
    agencyName: 'Japan Meteorological Agency (JMA) · PAGASA',
    rsmcName: 'RSMC Tokyo - Typhoon Center',
    hemisphere: 'NH',
    status: 'Active / Historic System',
    categoryCode: 'Violent TY',
    categoryFull: 'Violent Super Typhoon (Cat 5 Eq.)',
    patternBadge: 'Pattern: Concentric Dual Eyewalls / Severe CDO',
    riAlertText: '⚠ Super Typhoon Rapid Intensification: +50 kt / 24 h',
    riDeltaKt: 50,
    confidenceScore: 95,
    bulletinNo: 22,
    regionTypeLabel: 'Province / Prefecture',
    civilAgencyLabel: 'JMA / Vietnam National Disaster Management',
    classificationScaleName: 'JMA Typhoon Scale',
    classificationBrackets: SCALE_BRACKETS.jma,
    
    maxSustainedWindKt: 130,
    gustWindKt: 160,
    centralPressureHpa: 915,
    dvorakRating: 'T6.5',
    centreCoords: { lat: 20.1, lng: 108.6 },
    movementText: 'WNW at 10 kt (19 km/h) toward Northern Vietnam & Hainan',
    riProbabilityPercent: 88,
    riLeadTimeHours: 18,
    landfallWindowText: '07 Sep, 14:00 - 18:00 ICT',
    landfallLocationText: 'Between Quang Ninh and Haiphong, Northern Vietnam',
    
    track: [
      { id: 'y-36', time: '05 Sep 00:00', timestamp: '2024-09-05T00:00:00Z', type: 'past', lat: 19.0, lng: 116.0, windSpeedKt: 95, centralPressureHpa: 950, category: 'TY' },
      { id: 'y-24', time: '05 Sep 12:00', timestamp: '2024-09-05T12:00:00Z', type: 'past', lat: 19.3, lng: 114.2, windSpeedKt: 130, centralPressureHpa: 915, category: 'Violent' },
      { id: 'y-12', time: '06 Sep 06:00', timestamp: '2024-09-06T06:00:00Z', type: 'past', lat: 19.8, lng: 111.0, windSpeedKt: 125, centralPressureHpa: 920, category: 'Violent' },
      { id: 'y-0',  time: '07 Sep 00:00', timestamp: '2024-09-07T00:00:00Z', type: 'current', lat: 20.1, lng: 108.6, windSpeedKt: 115, centralPressureHpa: 935, category: 'Very Strong' },
      { id: 'y+12', time: '07 Sep 12:00', timestamp: '2024-09-07T12:00:00Z', type: 'forecast', lat: 20.8, lng: 106.8, windSpeedKt: 90, centralPressureHpa: 955, category: 'TY', isLandfall: true },
      { id: 'y+24', time: '08 Sep 00:00', timestamp: '2024-09-08T00:00:00Z', type: 'forecast', lat: 21.4, lng: 104.5, windSpeedKt: 45, centralPressureHpa: 988, category: 'TS' }
    ],
    coneOfUncertainty: [
      { lat: 20.1, lng: 108.6 }, { lat: 20.8, lng: 107.8 }, { lat: 21.6, lng: 106.0 }, { lat: 22.3, lng: 104.2 },
      { lat: 21.8, lng: 103.5 }, { lat: 20.5, lng: 105.0 }, { lat: 19.8, lng: 107.0 }, { lat: 20.1, lng: 108.6 }
    ],
    intensityEvolution: [
      { time: '04 Sep', fullDate: '04 Sep 00:00 UTC', observed: 55, category: 'STS' },
      { time: '05 Sep', fullDate: '05 Sep 00:00 UTC', observed: 95, category: 'TY' },
      { time: '06 Sep', fullDate: '06 Sep 00:00 UTC', observed: 130, category: 'Violent' },
      { time: '07 Sep', fullDate: '07 Sep 00:00 UTC', observed: 115, forecast: 115, thresholdRI: 64, category: 'Very Strong' },
      { time: '08 Sep', fullDate: '08 Sep 00:00 UTC', forecast: 50, thresholdRI: 64, category: 'STS' }
    ],
    sensors: [
      { id: 'hima-ahi', name: 'Himawari-9 AHI', sensorType: 'Visible & IR (10.4 µm)', status: 'NOMINAL', badgeColor: 'green', description: 'Dual concentric eyewall cycle observed over Gulf of Tonkin.', channel: 'Band 13 IR', resolution: '2 km nadir', confidence: 97 },
      { id: 'metop-ascat-wnp', name: 'MetOp ASCAT', sensorType: 'C-band Microwave', status: 'NOMINAL', badgeColor: 'green', description: 'Storm force winds extended 140 km from center.', channel: 'C-band', resolution: '12.5 km', confidence: 94 },
      { id: 'era5-wnp', name: 'ERA5 / JMA Global', sensorType: 'Numerical Coupling', status: 'NOMINAL', badgeColor: 'green', description: 'Warm South China Sea pool (30.5°C), upper outflow channeled into subtropical jet.', channel: 'JMA MSM', resolution: '5 km', confidence: 96 }
    ],
    thermodynamics: { sstCelsius: 30.5, shearKt: 6.8, divergence: 19.8, sstAnomalyCelsius: 1.4, oceanHeatContentKj: 115 },
    attentionHeads: [
      { id: 'head-3', name: 'Head 3 - Primary eyewall', label: 'Primary Eyewall Boundary', description: 'Resolves outer contracting eyewall during eyewall replacement.', focalFeature: 'Dual Eyewall Ring', temperaturePeak: '-85.0°C', weight: 0.48 },
      { id: 'head-7', name: 'Head 7 - Spiral rainband convection', label: 'South China Sea Plume', description: 'Dense feeder rainbands causing extreme rainfall in Ha Long Bay.', focalFeature: 'Outer Feeder', temperaturePeak: '-77.5°C', weight: 0.32 },
      { id: 'head-2', name: 'Head 2 - Deep convective core', label: 'Core CDO Convection', description: 'Deep convective towers producing intense lightning bursts.', focalFeature: 'Overshooting Towers', temperaturePeak: '-89.0°C', weight: 0.20 }
    ],
    districtImpacts: [
      { id: 'quang-ninh', district: 'Quang Ninh Province', state: 'Vietnam', alertLevel: 'Red', peakGustsKmh: 185, stormSurgeM: '2.5–3.5 m', surgeMin: 2.5, surgeMax: 3.5, populationM: 1.35, evacuationDirective: 'Evacuate all aquaculture rafts in Ha Long Bay; secure coal mining ports.', structuralImpact: 'Destruction of sea dykes, sinking of tourist vessels, collapsed steel industrial sheds.', coastalZone: true },
      { id: 'hai-phong', district: 'Hai Phong City', state: 'Vietnam', alertLevel: 'Red', peakGustsKmh: 165, stormSurgeM: '2.0–3.0 m', surgeMin: 2.0, surgeMax: 3.0, populationM: 2.05, evacuationDirective: 'Halt all deep-water container terminal operations at Lach Huyen port.', structuralImpact: 'Flooding of economic zone warehouses, widespread tree uprooting, power outages.', coastalZone: true },
      { id: 'hanoi', district: 'Hanoi Capital Region', state: 'Vietnam', alertLevel: 'Orange', peakGustsKmh: 115, stormSurgeM: '< 0.5 m', surgeMin: 0.0, surgeMax: 0.5, populationM: 8.50, evacuationDirective: 'Close all public schools; activate Red River pumping stations.', structuralImpact: 'Severe urban flooding, falling ancient trees in Ba Dinh district, transit halted.', coastalZone: false }
    ],
    officialAdvisory: {
      bulletinHeader: 'JAPAN METEOROLOGICAL AGENCY\nRSMC TOKYO - TYPHOON CENTER\nRSMC TROPICAL CYCLONE ADVISORY',
      cycloneDesignation: 'TYPHOON 2411 YAGI (VIOLENT SUPER TYPHOON)',
      locationSummary: 'CENTER LOCATED NEAR 20.1N 108.6E AT 0000 UTC, MOVING WNW AT 10 KT OVER GULF OF TONKIN.',
      intensitySummary: 'CENTRAL PRESSURE: 935 HPA. MAXIMUM SUSTAINED WINDS: 115 KT GUSTING TO 160 KT.',
      projectedLandfall: 'SYSTEM WILL MAKE LANDFALL NEAR QUANG NINH / HAI PHONG PROVINCES IN NORTHERN VIETNAM AROUND 07/0800Z.',
      warningsSummary: 'RED DISASTER ALERT IN EFFECT FOR COASTAL NORTHERN VIETNAM. CATASTROPHIC STORM SURGE AND FLASH FLOOD WARNING.',
      portWarnings: ['HAIPHONG PORT: SUSPEND SHIP MOVEMENTS', 'CAT LAI / QUANG NINH: HALT OPERATIONS'],
      fishermenAdvisory: 'TOTAL BAN ON MARITIME OPERATIONS OVER NORTHERN GULF OF TONKIN.'
    }
  },

  // 4. SOUTH-WEST INDIAN OCEAN - CYCLONE FREDDY (Southern Hemisphere)
  freddy: {
    id: 'freddy',
    name: 'CYCLONE FREDDY',
    basinId: 'swio',
    basinName: 'Mozambique Channel · South-West Indian Ocean',
    continent: 'Africa & Island Nations',
    agencyName: 'Météo-France',
    rsmcName: 'RSMC La Réunion',
    hemisphere: 'SH', // SOUTHERN HEMISPHERE -> Clockwise swirl!
    status: 'Active / Historic System',
    categoryCode: 'ITC',
    categoryFull: 'Intense Tropical Cyclone',
    patternBadge: 'Pattern: Annular Hurricane / Long-Lived Vortex',
    riAlertText: '⚠ Multi-Loop Record Longevity: Record ACE >85',
    riDeltaKt: 45,
    confidenceScore: 96,
    bulletinNo: 24,
    regionTypeLabel: 'Province / Region',
    civilAgencyLabel: 'BNGRC Madagascar / INGD Mozambique',
    classificationScaleName: 'SWIO Scale',
    classificationBrackets: SCALE_BRACKETS.swio,
    
    maxSustainedWindKt: 115,
    gustWindKt: 140,
    centralPressureHpa: 931,
    dvorakRating: 'T6.0',
    centreCoords: { lat: -18.8, lng: 37.5 },
    movementText: 'NW at 6 kt (11 km/h) toward Zambezia, Mozambique',
    riProbabilityPercent: 82,
    riLeadTimeHours: 18,
    landfallWindowText: '11 Mar, 12:00 - 18:00 CAT',
    landfallLocationText: 'Near Quelimane, Zambezia Province, Mozambique',
    
    track: [
      { id: 'f-36', time: '09 Mar 06:00', timestamp: '2023-03-09T06:00:00Z', type: 'past', lat: -21.2, lng: 40.5, windSpeedKt: 70, centralPressureHpa: 978, category: 'TC' },
      { id: 'f-24', time: '10 Mar 00:00', timestamp: '2023-03-10T00:00:00Z', type: 'past', lat: -20.4, lng: 39.2, windSpeedKt: 95, centralPressureHpa: 955, category: 'ITC' },
      { id: 'f-12', time: '10 Mar 18:00', timestamp: '2023-03-10T18:00:00Z', type: 'past', lat: -19.6, lng: 38.2, windSpeedKt: 115, centralPressureHpa: 931, category: 'ITC' },
      { id: 'f-0',  time: '11 Mar 06:00', timestamp: '2023-03-11T06:00:00Z', type: 'current', lat: -18.8, lng: 37.5, windSpeedKt: 110, centralPressureHpa: 940, category: 'ITC' },
      { id: 'f+12', time: '11 Mar 18:00', timestamp: '2023-03-11T18:00:00Z', type: 'forecast', lat: -17.8, lng: 36.6, windSpeedKt: 90, centralPressureHpa: 960, category: 'TC', isLandfall: true },
      { id: 'f+24', time: '12 Mar 06:00', timestamp: '2023-03-12T06:00:00Z', type: 'forecast', lat: -16.5, lng: 35.8, windSpeedKt: 50, centralPressureHpa: 988, category: 'MTS' }
    ],
    coneOfUncertainty: [
      { lat: -18.8, lng: 37.5 }, { lat: -18.2, lng: 38.2 }, { lat: -17.0, lng: 37.5 }, { lat: -16.0, lng: 36.2 },
      { lat: -16.2, lng: 34.8 }, { lat: -17.5, lng: 35.5 }, { lat: -19.0, lng: 36.8 }, { lat: -18.8, lng: 37.5 }
    ],
    intensityEvolution: [
      { time: '08 Mar', fullDate: '08 Mar 00:00 UTC', observed: 55, category: 'STS' },
      { time: '09 Mar', fullDate: '09 Mar 00:00 UTC', observed: 75, category: 'TC' },
      { time: '10 Mar', fullDate: '10 Mar 00:00 UTC', observed: 100, category: 'ITC' },
      { time: '11 Mar', fullDate: '11 Mar 00:00 UTC', observed: 110, forecast: 110, thresholdRI: 64, category: 'ITC' },
      { time: '12 Mar', fullDate: '12 Mar 00:00 UTC', forecast: 65, thresholdRI: 64, category: 'TC' }
    ],
    sensors: [
      { id: 'meteo-iodc', name: 'Meteosat-11 (IODC)', sensorType: 'Spinning Enhanced Visible & IR', status: 'NOMINAL', badgeColor: 'green', description: 'Long-lived annular eye structure monitored over Mozambique Channel.', channel: 'IR 10.8 µm', resolution: '3 km', confidence: 96 },
      { id: 'metop-ascat-swio', name: 'MetOp ASCAT', sensorType: 'C-band Scatterometer', status: 'NOMINAL', badgeColor: 'green', description: 'Circulation radius confirmed at 160 km with 95 kt surface winds.', channel: 'C-band', resolution: '12.5 km', confidence: 93 },
      { id: 'era5-swio', name: 'ERA5 Thermodynamics', sensorType: 'Coupled Reanalysis', status: 'NOMINAL', badgeColor: 'green', description: 'Mozambique Channel SST 29.8°C, low vertical wind shear.', channel: 'Global 31 km', resolution: '31 km', confidence: 95 }
    ],
    thermodynamics: { sstCelsius: 29.8, shearKt: 7.2, divergence: 16.5, sstAnomalyCelsius: 1.1, oceanHeatContentKj: 95 },
    attentionHeads: [
      { id: 'head-3', name: 'Head 3 - Primary eyewall', label: 'Annular Vortex Eye', description: 'Clockwise rotational attention focus on symmetric annular eyewall.', focalFeature: 'Symmetric Eye Core', temperaturePeak: '-82.5°C', weight: 0.50 },
      { id: 'head-7', name: 'Head 7 - Spiral rainband convection', label: 'Channel Inflow Band', description: 'Warm channel moisture entering eastern and northern quadrants.', focalFeature: 'Mozambique Channel Feeder', temperaturePeak: '-75.0°C', weight: 0.30 },
      { id: 'head-2', name: 'Head 2 - Deep convective core', label: 'Intense Core Overcast', description: 'Sustained convective bursts maintaining cyclone longevity.', focalFeature: 'Core Towers', temperaturePeak: '-86.0°C', weight: 0.20 }
    ],
    districtImpacts: [
      { id: 'zambezia', district: 'Zambezia Province', state: 'Mozambique', alertLevel: 'Red', peakGustsKmh: 175, stormSurgeM: '2.5–3.2 m', surgeMin: 2.5, surgeMax: 3.2, populationM: 5.11, evacuationDirective: 'Evacuate all coastal communities in Quelimane, Chinde and Nicoadala.', structuralImpact: 'Catastrophic river flooding, roof destruction, collapse of mud and masonry houses.', coastalZone: true },
      { id: 'sofala', district: 'Sofala Province', state: 'Mozambique', alertLevel: 'Orange', peakGustsKmh: 130, stormSurgeM: '1.5–2.2 m', surgeMin: 1.5, surgeMax: 2.2, populationM: 2.22, evacuationDirective: 'Open emergency shelters in Beira; stage flood relief rescue boats.', structuralImpact: 'Severe urban waterlogging, power outages, coastal erosion.', coastalZone: true },
      { id: 'mananjary', district: 'Vatovavy-Fitovinany', state: 'Madagascar', alertLevel: 'Yellow', peakGustsKmh: 95, stormSurgeM: '1.0–1.5 m', surgeMin: 1.0, surgeMax: 1.5, populationM: 1.43, evacuationDirective: 'Maintain alert for residual rainbands and river swelling.', structuralImpact: 'Localized agricultural flooding, washaway of temporary bridges.', coastalZone: true }
    ],
    officialAdvisory: {
      bulletinHeader: 'METEO-FRANCE / CENTRE DES CYCLONES TROPICAUX DE LA REUNION\nBULLETIN SPECIAL D\'AVERTISSEMENT CYCLONE',
      cycloneDesignation: 'INTENSE TROPICAL CYCLONE FREDDY (11S)',
      locationSummary: 'CYCLONE LOCATED NEAR 18.8S 37.5E AT 0600 UTC, MOVING NW AT 6 KT TOWARD QUELIMANE.',
      intensitySummary: 'ESTIMATED CENTRAL PRESSURE: 940 HPA. MAXIMUM 10-MINUTE WINDS: 110 KT GUSTING TO 140 KT.',
      projectedLandfall: 'LANDFALL NEAR QUELIMANE (ZAMBEZIA PROVINCE, MOZAMBIQUE) ON 11 MARCH AFTERNOON.',
      warningsSummary: 'RED ALERT FOR ZAMBEZIA PROVINCE. EXTREME FLOODING AND 3 METRE STORM SURGE EXPECTED.',
      portWarnings: ['PORT OF QUELIMANE: SUSPEND ALL OPERATIONS', 'PORT OF BEIRA: ALERT CONDITION 3'],
      fishermenAdvisory: 'TOTAL MARITIME BAN ACROSS ENTIRE MOZAMBIQUE CHANNEL.'
    }
  },

  // 5. AUSTRALIAN REGION - CYCLONE ILSA (Southern Hemisphere)
  ilsa: {
    id: 'ilsa',
    name: 'CYCLONE ILSA',
    basinId: 'aus',
    basinName: 'Timor Sea / Pilbara Coast · Australian Basin',
    continent: 'Oceania & Australia',
    agencyName: 'Australian Bureau of Meteorology (BOM)',
    rsmcName: 'BOM TCWC Perth / RSMC Nadi',
    hemisphere: 'SH', // SOUTHERN HEMISPHERE -> Clockwise swirl!
    status: 'Active / Historic System',
    categoryCode: 'Cat 5 Severe',
    categoryFull: 'Category 5 Severe Tropical Cyclone',
    patternBadge: 'Pattern: Extreme Small Core / Bedout Wind Record',
    riAlertText: '⚠ Record Wind Gust: 289 km/h (156 kt) recorded at Bedout Island',
    riDeltaKt: 55,
    confidenceScore: 98,
    bulletinNo: 21,
    regionTypeLabel: 'Shire / Region',
    civilAgencyLabel: 'DFES Western Australia / State Emergency Service',
    classificationScaleName: 'Australian Scale',
    classificationBrackets: SCALE_BRACKETS.australian,
    
    maxSustainedWindKt: 140,
    gustWindKt: 165,
    centralPressureHpa: 918,
    dvorakRating: 'T6.8',
    centreCoords: { lat: -19.4, lng: 119.5 },
    movementText: 'SSE at 11 kt (20 km/h) toward Pilbara Coast',
    riProbabilityPercent: 92,
    riLeadTimeHours: 18,
    landfallWindowText: '13 Apr, 23:00 - 14 Apr 02:00 AWST',
    landfallLocationText: 'Between Port Hedland and Bidyadanga (near Pardoo)',
    
    track: [
      { id: 'i-36', time: '12 Apr 06:00', timestamp: '2023-04-12T06:00:00Z', type: 'past', lat: -15.5, lng: 120.2, windSpeedKt: 75, centralPressureHpa: 975, category: 'Cat 2' },
      { id: 'i-24', time: '12 Apr 18:00', timestamp: '2023-04-12T18:00:00Z', type: 'past', lat: -16.8, lng: 119.8, windSpeedKt: 105, centralPressureHpa: 948, category: 'Cat 4' },
      { id: 'i-12', time: '13 Apr 06:00', timestamp: '2023-04-13T06:00:00Z', type: 'past', lat: -18.2, lng: 119.6, windSpeedKt: 135, centralPressureHpa: 925, category: 'Cat 5' },
      { id: 'i-0',  time: '13 Apr 18:00', timestamp: '2023-04-13T18:00:00Z', type: 'current', lat: -19.4, lng: 119.5, windSpeedKt: 140, centralPressureHpa: 918, category: 'Cat 5' },
      { id: 'i+12', time: '14 Apr 06:00', timestamp: '2023-04-14T06:00:00Z', type: 'forecast', lat: -21.2, lng: 120.5, windSpeedKt: 85, centralPressureHpa: 965, category: 'Cat 3', isLandfall: true },
      { id: 'i+24', time: '14 Apr 18:00', timestamp: '2023-04-14T18:00:00Z', type: 'forecast', lat: -23.5, lng: 122.8, windSpeedKt: 45, centralPressureHpa: 992, category: 'Cat 1' }
    ],
    coneOfUncertainty: [
      { lat: -19.4, lng: 119.5 }, { lat: -20.2, lng: 120.4 }, { lat: -21.8, lng: 121.2 }, { lat: -23.8, lng: 123.5 },
      { lat: -23.2, lng: 122.0 }, { lat: -21.0, lng: 119.8 }, { lat: -19.6, lng: 118.8 }, { lat: -19.4, lng: 119.5 }
    ],
    intensityEvolution: [
      { time: '11 Apr', fullDate: '11 Apr 00:00 UTC', observed: 45, category: 'Cat 1' },
      { time: '12 Apr', fullDate: '12 Apr 00:00 UTC', observed: 75, category: 'Cat 2' },
      { time: '13 Apr', fullDate: '13 Apr 00:00 UTC', observed: 120, category: 'Cat 4' },
      { time: '13 Apr 18:00', fullDate: '13 Apr 18:00 UTC', observed: 140, forecast: 140, thresholdRI: 64, category: 'Cat 5' },
      { time: '14 Apr', fullDate: '14 Apr 06:00 UTC', forecast: 85, thresholdRI: 64, category: 'Cat 3' }
    ],
    sensors: [
      { id: 'hima-aus', name: 'Himawari-9 AHI', sensorType: 'Geostationary Imager', status: 'NOMINAL', badgeColor: 'green', description: 'Tight circular core with stadium eyewall tracked toward Pilbara iron ore belt.', channel: 'Band 13 Clean IR', resolution: '2 km', confidence: 98 },
      { id: 'metop-ascat-aus', name: 'MetOp ASCAT', sensorType: 'C-band Microwave', status: 'NOMINAL', badgeColor: 'green', description: 'Scatterometer cross-check confirming extreme hurricane core winds >130 kt.', channel: 'C-band', resolution: '12.5 km', confidence: 96 },
      { id: 'era5-aus', name: 'BOM ACCESS-TC / ERA5', sensorType: 'Numerical Prediction', status: 'NOMINAL', badgeColor: 'green', description: 'Timor Sea SST 31.2°C, extremely low shear corridor (<5 kt).', channel: 'ACCESS-TC', resolution: '4 km', confidence: 98 }
    ],
    thermodynamics: { sstCelsius: 31.2, shearKt: 4.5, divergence: 23.5, sstAnomalyCelsius: 1.7, oceanHeatContentKj: 128 },
    attentionHeads: [
      { id: 'head-3', name: 'Head 3 - Primary eyewall', label: 'Compact Severe Eyewall', description: 'Clockwise attention tracking on ultra-compact high-momentum eyewall.', focalFeature: 'Tight 14-km Eyewall', temperaturePeak: '-87.5°C', weight: 0.58 },
      { id: 'head-7', name: 'Head 7 - Spiral rainband convection', label: 'Maritime Feeder Arc', description: 'Feeder arm wrapping from the Timor Sea into eastern flank.', focalFeature: 'Timor Moisture Arc', temperaturePeak: '-79.0°C', weight: 0.24 },
      { id: 'head-2', name: 'Head 2 - Deep convective core', label: 'Extreme Lightning Core', description: 'Deep overshooting core matching 289 km/h Bedout gust.', focalFeature: 'Bedout Overpass Core', temperaturePeak: '-91.0°C', weight: 0.18 }
    ],
    districtImpacts: [
      { id: 'east-pilbara', district: 'Shire of East Pilbara', state: 'Western Australia', alertLevel: 'Red', peakGustsKmh: 240, stormSurgeM: '3.0–4.0 m', surgeMin: 3.0, surgeMax: 4.0, populationM: 0.015, evacuationDirective: 'RED ALERT: Take shelter immediately. Great Northern Highway closed.', structuralImpact: 'Pardoo Roadhouse destroyed, catastrophic damage to pastoral stations and sheds.', coastalZone: true },
      { id: 'port-hedland', district: 'Town of Port Hedland', state: 'Western Australia', alertLevel: 'Red', peakGustsKmh: 195, stormSurgeM: '2.5–3.5 m', surgeMin: 2.5, surgeMax: 3.5, populationM: 0.016, evacuationDirective: 'RED ALERT: Remain indoors in strongest part of house away from windows.', structuralImpact: 'Clearing of Port of Port Hedland berths; damage to fencing, trees and powerlines.', coastalZone: true },
      { id: 'broome', district: 'Shire of Broome', state: 'Western Australia', alertLevel: 'Yellow', peakGustsKmh: 85, stormSurgeM: '< 1.0 m', surgeMin: 0.5, surgeMax: 0.9, populationM: 0.019, evacuationDirective: 'YELLOW ALERT: Prepare emergency kits; tie down loose items.', structuralImpact: 'Gale force coastal winds, heavy swell along Cable Beach.', coastalZone: true }
    ],
    officialAdvisory: {
      bulletinHeader: 'AUSTRALIAN BUREAU OF METEOROLOGY\nTROPICAL CYCLONE WARNING CENTRE PERTH\nTROPICAL CYCLONE ADVICE NUMBER 21',
      cycloneDesignation: 'SEVERE TROPICAL CYCLONE ILSA (CATEGORY 5)',
      locationSummary: 'ILSA LOCATED NEAR 19.4S 119.5E AT 1800 UTC, APPROXIMATELY 120 KM NE OF PORT HEDLAND.',
      intensitySummary: 'SUSTAINED WINDS: 140 KT (260 KM/H) WITH PEAK GUSTS TO 165 KT (315 KM/H). CENTRAL PRESSURE: 918 HPA.',
      projectedLandfall: 'CROSSING PILBARA COASTLINE EAST OF PORT HEDLAND NEAR PARDOO EARLY FRIDAY MORNING AS A DANGEROUS CATEGORY 5 SYSTEM.',
      warningsSummary: 'RED ALERT IN EFFECT FROM BIDYADANGA TO PORT HEDLAND. VERY DESTRUCTIVE WINDS EXCEEDING 250 KM/H AND ABNORMALLY HIGH TIDES WITH DANGEROUS SURGE.',
      portWarnings: ['PORT OF PORT HEDLAND: HARBOUR MASTER SUSPENDS ALL SHIPPING & CLEARS BERTHS'],
      fishermenAdvisory: 'PHENOMENAL SEAS WITH SWELL EXCEEDING 10 METRES. DANGEROUS SURF CONDITIONS.'
    }
  }
};

const ARCHIVE_METADATA_MAP: Record<string, CycloneData['archiveMetadata']> = {
  mahaveg: {
    year: 2026,
    peakIntensityLabel: '115 kt · ESCS/VSCS Benchmark Drill',
    landfallDate: 'Odisha Benchmark Scenario (Puri–Paradip)',
    affectedPopulation: '1.66M Coastal Residents',
    sarPostMortem: 'Oceansat-3 OSCAT fallback resolved CDO-obscured eye 18h ahead of Odisha coastal crossing; Sentinel-1 SAR flagged Puri & Krushnaprasad inundation grids.',
    keyLessons: 'Multi-sensor scatterometer lock prevents Dvorak track drift under dense cloud canopies.'
  },
  amphan: {
    year: 2020,
    peakIntensityLabel: '130 kt · Super Cyclonic Storm (SuCS)',
    landfallDate: '20 May 2020 · Sundarbans (West Bengal)',
    affectedPopulation: '4.9M Evacuated / Exposed',
    sarPostMortem: 'Extreme 130 kJ/cm² Bay of Bengal OHC drove 18h rapid intensification; Sentinel-1 flood masks mapped 1,400+ km² embankment breaches across South 24 Parganas.',
    keyLessons: 'Ocean Heat Content thresholds + dual-pol SAR mapping are vital for estuarine dike breach response.'
  },
  milton: {
    year: 2024,
    peakIntensityLabel: '155 kt · Category 5 Hurricane',
    landfallDate: '09 Oct 2024 · Siesta Key, Florida',
    affectedPopulation: '5.5M Gulf Coast Evacuation Zones',
    sarPostMortem: 'Explosive Loop Current intensification (+80 kt in 24h) verified via SMAP L-band radiometry without rain-attenuation clipping.',
    keyLessons: 'L-band microwave + GOES 1-minute mesoscale scans capture extreme RI onset over warm ocean eddies.'
  },
  yagi: {
    year: 2024,
    peakIntensityLabel: '130 kt · Super Typhoon',
    landfallDate: '07 Sep 2024 · Hainan & Haiphong, Vietnam',
    affectedPopulation: '4.1M Across Hainan & Red River Delta',
    sarPostMortem: 'Dual eyewall replacement cycle maintained destructive core winds across Gulf of Tonkin; Red River basin flood extent persisted 9 days post-landfall.',
    keyLessons: 'Post-landfall inland flood routing matters as much as coastal storm surge warnings.'
  },
  freddy: {
    year: 2023,
    peakIntensityLabel: '125 kt · Very Intense Tropical Cyclone',
    landfallDate: '11 Mar 2023 · Quelimane, Mozambique',
    affectedPopulation: '1.8M Across Mozambique & Malawi',
    sarPostMortem: '37-day trans-Indian Ocean track with 7 separate RI cycles; prolonged stalled rainfall caused catastrophic Malawi mudslides.',
    keyLessons: 'Clock-wise Southern Hemisphere inflow and lingering inland precipitation demand extended river-basin SAR monitoring.'
  },
  ilsa: {
    year: 2023,
    peakIntensityLabel: '140 kt · Category 5 Severe Tropical Cyclone',
    landfallDate: '13 Apr 2023 · Pardoo, Western Australia',
    affectedPopulation: '50,000 Pilbara Coast & Mining Corridor',
    sarPostMortem: 'Ultra-compact 14-km eyewall set an Australian sustained wind record (118 kt 10-min mean at Bedout Island) prior to remote Pilbara crossing.',
    keyLessons: 'Compact pinhole cores require high-resolution IR (<2 km) to avoid NWP peak wind underestimation.'
  }
};

export const HISTORICAL_CYCLONES: Record<string, CycloneData> = Object.fromEntries(
  Object.entries(RAW_HISTORICAL_CYCLONES).map(([id, storm]) => [
    id,
    {
      ...storm,
      status: 'Historical Archive',
      isHistorical: true,
      isLive: false,
      archiveMetadata: ARCHIVE_METADATA_MAP[id]
    }
  ])
);
