/**
 * Basin-Specific Civil Response Templates for All Global Cyclone Basins
 * Ensures shelters, evacuation corridors, and SAR target grids always match
 * the active storm's true geographic basin & coordinates.
 */

import { CycloneData, DistrictImpact, GlobalBasinId } from '../types/cyclone';
import { ShelterStateItem } from '../context/ChakraGlobalContext';

export interface RegionalPreset {
  basinId: GlobalBasinId;
  agencyLabel: string;
  regionLabel: string;
  corridors: {
    id: string;
    corridorName: string;
    originSector: string;
    destinationHub: string;
    baseThroughput: number;
    etaMin: number;
  }[];
  sectors: {
    name: string;
    state: string;
    coastlineNote: string;
    infraNote: string;
    basePopM: number;
  }[];
  shelters: {
    id: string;
    name: string;
    block: string;
    capacity: number;
    baseOcc: number;
    power: string;
    elevation: string;
    elevationMeters: number;
    medicalTeam: boolean;
  }[];
  sarSectors: {
    id: string;
    sectorName: string;
    shortLabel: string;
    damageClass: 'DESTROYED_INFRA' | 'SEVERE_FLOOD';
    priority: 'P1_IMMEDIATE_HELI_SAR' | 'P2_BOAT_RESCUE';
    latOffset: number;
    lngOffset: number;
  }[];
}

export const REGIONAL_PRESETS: Record<GlobalBasinId, RegionalPreset> = {
  nio: {
    basinId: 'nio',
    agencyLabel: 'IMD / NDRF · Odisha SDMA',
    regionLabel: 'District / State',
    corridors: [
      {
        id: 'R-01',
        corridorName: 'NH-316 Coastal Evacuation Corridor (Lanes 1-4 Inbound)',
        originSector: 'Puri Low-Lying Wards (0–5 km HTL)',
        destinationHub: 'Bhubaneswar / Khordha High-Ground Staging',
        baseThroughput: 4850,
        etaMin: 38
      },
      {
        id: 'R-02',
        corridorName: 'SH-60 Marine Drive Bypass → Konark Elevated Link',
        originSector: 'Krushnaprasad & Brahmagiri Estuarine Belt',
        destinationHub: 'Nimapara Multi-Purpose Cyclone Mega-Shelters',
        baseThroughput: 1920,
        etaMin: 64
      },
      {
        id: 'R-03',
        corridorName: 'NH-55 Port Logistics Expressway (NDRF Convoy)',
        originSector: 'Paradip Port & Jagatsinghpur Industrial Belt',
        destinationHub: 'Cuttack Inland Relief Depot',
        baseThroughput: 5400,
        etaMin: 32
      }
    ],
    sectors: [
      {
        name: 'Puri',
        state: 'Odisha',
        coastlineNote: 'Evacuate low-lying marine drive & Chilika mouth settlements.',
        infraNote: 'Puri coastal power feeders & fishing jetties placed under storm shutdown.',
        basePopM: 0.45
      },
      {
        name: 'Jagatsinghpur',
        state: 'Odisha',
        coastlineNote: 'Clear Erasama & Paradip port fringe wards to RCC shelters.',
        infraNote: 'Paradip Port berths cleared; oil terminal isolation active.',
        basePopM: 0.32
      },
      {
        name: 'Kendrapara',
        state: 'Odisha',
        coastlineNote: 'Move Rajnagar & Mahakalapada estuarine blocks inland.',
        infraNote: 'Saline embankment sluice gates locked ahead of high tide.',
        basePopM: 0.28
      }
    ],
    shelters: [
      {
        id: 'MCS-101',
        name: 'Puri Mega Cyclone Shelter #14',
        block: 'Puri Coastal Block',
        capacity: 3500,
        baseOcc: 3150,
        power: 'DG Backup Online',
        elevation: '+18.5m MSL',
        elevationMeters: 18.5,
        medicalTeam: true
      },
      {
        id: 'MCS-102',
        name: 'Kendrapara High-Elevation RCC Bunker',
        block: 'Mahakalapada Estuarine Belt',
        capacity: 2800,
        baseOcc: 2560,
        power: 'DG Backup Online',
        elevation: '+14.2m MSL',
        elevationMeters: 14.2,
        medicalTeam: true
      },
      {
        id: 'MCS-103',
        name: 'Jagatsinghpur Nodal Flood Relief Complex',
        block: 'Jagatsinghpur Relief Hub',
        capacity: 4000,
        baseOcc: 2400,
        power: 'Solar + Microgrid',
        elevation: '+16.0m MSL',
        elevationMeters: 16.0,
        medicalTeam: true
      },
      {
        id: 'MCS-104',
        name: 'Paradip Port Reinforced School Hub',
        block: 'Paradip Staging Block',
        capacity: 2200,
        baseOcc: 1540,
        power: 'DG Backup Online',
        elevation: '+12.8m MSL',
        elevationMeters: 12.8,
        medicalTeam: false
      }
    ],
    sarSectors: [
      {
        id: 'GRID-A04',
        sectorName: 'Puri · Estuarine Marine Grid A04',
        shortLabel: 'DESTROYED',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: 0.42,
        lngOffset: -0.28
      },
      {
        id: 'GRID-B09',
        sectorName: 'Kendrapara · Saline Embankment B09',
        shortLabel: 'FLOOD',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: 0.68,
        lngOffset: -0.15
      },
      {
        id: 'GRID-C12',
        sectorName: 'Paradip Port · Terminal Approach C12',
        shortLabel: 'SUBSTATION',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: 0.55,
        lngOffset: 0.14
      },
      {
        id: 'GRID-D02',
        sectorName: 'Jagatsinghpur · NH-316 Culvert D02',
        shortLabel: 'CULVERT',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: 0.34,
        lngOffset: -0.09
      }
    ]
  },

  aus: {
    basinId: 'aus',
    agencyLabel: 'BOM / Vanuatu NDMO · Australian EMA',
    regionLabel: 'Province / Council',
    corridors: [
      {
        id: 'R-01',
        corridorName: 'Efate Ring Road Evacuation Highway',
        originSector: 'Port Vila Harbor & Mele Bay Coastline',
        destinationHub: 'Tagabe / Teouma High-Ground Staging',
        baseThroughput: 3400,
        etaMin: 28
      },
      {
        id: 'R-02',
        corridorName: 'Luganville Canal–Saraktata Ridge Bypass',
        originSector: 'Espiritu Santo Lowland & Wharf Precinct',
        destinationHub: 'Chapuis Reinforced Relief Complex',
        baseThroughput: 2150,
        etaMin: 42
      },
      {
        id: 'R-03',
        corridorName: 'Bruce Highway Coral Coast Emergency Corridor',
        originSector: 'Townsville / Cairns Low-Lying Tidal Suburbs',
        destinationHub: 'Charters Towers Inland Staging Depot',
        baseThroughput: 4900,
        etaMin: 35
      }
    ],
    sectors: [
      {
        name: 'Port Vila (Shefa)',
        state: 'Vanuatu · South Pacific',
        coastlineNote: 'Evacuate Mele Bay & Erakor Lagoon waterfronts ahead of destructive gusts.',
        infraNote: 'Bauerfield International Airport & Port Vila wharf closed.',
        basePopM: 0.09
      },
      {
        name: 'Luganville (Espiritu Santo)',
        state: 'Sanma Province',
        coastlineNote: 'Clear Segond Channel low-lying settlements to upland schools.',
        infraNote: 'Pekoa airstrip & Santo main wharf secured under Red Alert.',
        basePopM: 0.06
      },
      {
        name: 'Townsville / Cairns',
        state: 'Queensland · Australia',
        coastlineNote: 'Secure tidal creek zones and activate Cyclone Shelter Network.',
        infraNote: 'Port of Townsville berths cleared; Coral Sea shipping diverted.',
        basePopM: 0.24
      }
    ],
    shelters: [
      {
        id: 'MCS-101',
        name: 'Port Vila Civic Cyclone Shelter',
        block: 'Shefa Coastal Sector',
        capacity: 2400,
        baseOcc: 2180,
        power: 'DG Backup Online',
        elevation: '+19.0m MSL',
        elevationMeters: 19.0,
        medicalTeam: true
      },
      {
        id: 'MCS-102',
        name: 'Luganville High-Elevation Sanctuary',
        block: 'Espiritu Santo Coastal Belt',
        capacity: 1800,
        baseOcc: 1640,
        power: 'DG Backup Online',
        elevation: '+15.4m MSL',
        elevationMeters: 15.4,
        medicalTeam: true
      },
      {
        id: 'MCS-103',
        name: 'Townsville / Cairns Nodal Relief Complex',
        block: 'Coral Sea Staging Hub',
        capacity: 3500,
        baseOcc: 2050,
        power: 'Solar + Microgrid',
        elevation: '+17.2m MSL',
        elevationMeters: 17.2,
        medicalTeam: true
      },
      {
        id: 'MCS-104',
        name: 'Espiritu Santo College Reinforced Hall',
        block: 'Sanma Upland Ward',
        capacity: 1600,
        baseOcc: 1080,
        power: 'DG Backup Online',
        elevation: '+14.0m MSL',
        elevationMeters: 14.0,
        medicalTeam: false
      }
    ],
    sarSectors: [
      {
        id: 'GRID-A04',
        sectorName: 'Port Vila · Mele Bay Coastal Grid A04',
        shortLabel: 'DESTROYED',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: -0.35,
        lngOffset: 0.24
      },
      {
        id: 'GRID-B09',
        sectorName: 'Espiritu Santo · Segond Channel B09',
        shortLabel: 'FLOOD',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: -0.62,
        lngOffset: -0.18
      },
      {
        id: 'GRID-C12',
        sectorName: 'Luganville · Wharf Approach C12',
        shortLabel: 'SUBSTATION',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: -0.48,
        lngOffset: 0.12
      },
      {
        id: 'GRID-D02',
        sectorName: 'Coral Coast · Ring Bridge Span D02',
        shortLabel: 'BRIDGE',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: -0.22,
        lngOffset: -0.26
      }
    ]
  },

  swio: {
    basinId: 'swio',
    agencyLabel: 'Météo-France · BNGRC Madagascar',
    regionLabel: 'District / Region',
    corridors: [
      {
        id: 'R-01',
        corridorName: 'RN2 Toamasina–Antananarivo Relief Highway',
        originSector: 'Toamasina Port & Pangalanes Canal Wards',
        destinationHub: 'Moramanga Highland Staging Depot',
        baseThroughput: 4200,
        etaMin: 44
      },
      {
        id: 'R-02',
        corridorName: 'RN25 Mananjary–Ranomafana Inland Corridor',
        originSector: 'Mananjary River Mouth & Coastal Plain',
        destinationHub: 'Fianarantsoa Elevated Relief Hub',
        baseThroughput: 2100,
        etaMin: 58
      },
      {
        id: 'R-03',
        corridorName: 'Saint-Denis Route du Littoral Protected Viaduct',
        originSector: 'Réunion North Littoral Flood Zones',
        destinationHub: 'Le Port / Plaine des Cafres Bunkers',
        baseThroughput: 5100,
        etaMin: 26
      }
    ],
    sectors: [
      {
        name: 'Toamasina',
        state: 'Atsinanana · Madagascar',
        coastlineNote: 'Evacuate Pangalanes canal shores and low-lying port neighborhoods.',
        infraNote: 'Port of Toamasina operations suspended; RN2 landslide teams staged.',
        basePopM: 0.38
      },
      {
        name: 'Mananjary',
        state: 'Vatovavy · Madagascar',
        coastlineNote: 'Relocate riverine settlements to reinforced masonry school halls.',
        infraNote: 'Mananjary coastal bridge & telecom relays on emergency diesel.',
        basePopM: 0.22
      },
      {
        name: 'Saint-Denis / Antalaha',
        state: 'La Réunion / Sava',
        coastlineNote: 'Activate Red Alert coastal lock-down across northern littoral.',
        infraNote: 'Roland Garros Airport & Antalaha vanilla port secured.',
        basePopM: 0.29
      }
    ],
    shelters: [
      {
        id: 'MCS-101',
        name: 'Toamasina Port Cyclone Complex #1',
        block: 'Atsinanana Coastal Ward',
        capacity: 3200,
        baseOcc: 2910,
        power: 'DG Backup Online',
        elevation: '+16.5m MSL',
        elevationMeters: 16.5,
        medicalTeam: true
      },
      {
        id: 'MCS-102',
        name: 'Mananjary Reinforced River Sanctuary',
        block: 'Vatovavy Estuarine Belt',
        capacity: 2400,
        baseOcc: 2190,
        power: 'DG Backup Online',
        elevation: '+13.8m MSL',
        elevationMeters: 13.8,
        medicalTeam: true
      },
      {
        id: 'MCS-103',
        name: 'Saint-Denis / Antalaha Nodal Relief Hub',
        block: 'Highland Staging Hub',
        capacity: 3800,
        baseOcc: 2220,
        power: 'Solar + Microgrid',
        elevation: '+18.2m MSL',
        elevationMeters: 18.2,
        medicalTeam: true
      },
      {
        id: 'MCS-104',
        name: 'Antalaha Civic Concrete Shelter',
        block: 'Sava North Ward',
        capacity: 1900,
        baseOcc: 1320,
        power: 'DG Backup Online',
        elevation: '+13.0m MSL',
        elevationMeters: 13.0,
        medicalTeam: false
      }
    ],
    sarSectors: [
      {
        id: 'GRID-A04',
        sectorName: 'Toamasina · Pangalanes Basin A04',
        shortLabel: 'DESTROYED',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: -0.38,
        lngOffset: -0.22
      },
      {
        id: 'GRID-B09',
        sectorName: 'Mananjary · River Estuary B09',
        shortLabel: 'FLOOD',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: -0.64,
        lngOffset: -0.14
      },
      {
        id: 'GRID-C12',
        sectorName: 'Antalaha · Port Terminal C12',
        shortLabel: 'SUBSTATION',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: -0.45,
        lngOffset: 0.16
      },
      {
        id: 'GRID-D02',
        sectorName: 'RN2 · Brickaville Span D02',
        shortLabel: 'CULVERT',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: -0.24,
        lngOffset: -0.31
      }
    ]
  },

  natl: {
    basinId: 'natl',
    agencyLabel: 'NOAA NHC · FEMA Region IV',
    regionLabel: 'County / State',
    corridors: [
      {
        id: 'R-01',
        corridorName: 'I-75 Northbound Contraflow Evacuation Corridor',
        originSector: 'Tampa Bay & Pinellas Zone A/B',
        destinationHub: 'Ocala / Gainesville Inland Staging',
        baseThroughput: 6400,
        etaMin: 40
      },
      {
        id: 'R-02',
        corridorName: 'I-4 Eastbound Surge Bypass Corridor',
        originSector: 'Sarasota & Manatee Barrier Islands',
        destinationHub: 'Orlando Orange County Mega-Shelters',
        baseThroughput: 5200,
        etaMin: 52
      },
      {
        id: 'R-03',
        corridorName: 'US-1 / Card Sound Keys Evacuation Route',
        originSector: 'Key West & Monroe Lower Keys',
        destinationHub: 'Homestead / Miami Inland Relief Depot',
        baseThroughput: 3900,
        etaMin: 48
      }
    ],
    sectors: [
      {
        name: 'Tampa Bay / Sarasota',
        state: 'Florida',
        coastlineNote: 'Mandatory Zone A & B coastal barrier island evacuation.',
        infraNote: 'Tampa International Airport & Port Tampa Bay closed to maritime traffic.',
        basePopM: 1.45
      },
      {
        name: 'Fort Myers (Lee)',
        state: 'Florida',
        coastlineNote: 'Clear Sanibel, Fort Myers Beach, and Caloosahatchee surge zones.',
        infraNote: 'Causeway bridges locked prior to 45-kt sustained gale onset.',
        basePopM: 0.62
      },
      {
        name: 'Key West (Monroe)',
        state: 'Florida',
        coastlineNote: 'Evacuate low-elevation Keys residential corridors via US-1.',
        infraNote: 'Naval Air Station Key West hurricane sorties complete.',
        basePopM: 0.08
      }
    ],
    shelters: [
      {
        id: 'MCS-101',
        name: 'Tampa Bay Dome Hurricane Shelter',
        block: 'Hillsborough Zone C',
        capacity: 4500,
        baseOcc: 4120,
        power: 'DG Backup Online',
        elevation: '+17.5m MSL',
        elevationMeters: 17.5,
        medicalTeam: true
      },
      {
        id: 'MCS-102',
        name: 'Sarasota Reinforced Civic Arena',
        block: 'Sarasota Inland Corridor',
        capacity: 3000,
        baseOcc: 2740,
        power: 'DG Backup Online',
        elevation: '+14.8m MSL',
        elevationMeters: 14.8,
        medicalTeam: true
      },
      {
        id: 'MCS-103',
        name: 'Fort Myers / Orlando Nodal Relief Complex',
        block: 'FEMA Region IV Hub',
        capacity: 5000,
        baseOcc: 2950,
        power: 'Solar + Microgrid',
        elevation: '+19.5m MSL',
        elevationMeters: 19.5,
        medicalTeam: true
      },
      {
        id: 'MCS-104',
        name: 'Key West High-Deck Concrete Hub',
        block: 'Monroe Sector',
        capacity: 2200,
        baseOcc: 1480,
        power: 'DG Backup Online',
        elevation: '+13.2m MSL',
        elevationMeters: 13.2,
        medicalTeam: false
      }
    ],
    sarSectors: [
      {
        id: 'GRID-A04',
        sectorName: 'Tampa Bay · Old Tampa Estuarine Grid A04',
        shortLabel: 'DESTROYED',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: 0.38,
        lngOffset: -0.22
      },
      {
        id: 'GRID-B09',
        sectorName: 'Sarasota · Siesta Barrier Belt B09',
        shortLabel: 'FLOOD',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: 0.55,
        lngOffset: -0.14
      },
      {
        id: 'GRID-C12',
        sectorName: 'Fort Myers · Caloosahatchee Port C12',
        shortLabel: 'SUBSTATION',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: 0.25,
        lngOffset: 0.16
      },
      {
        id: 'GRID-D02',
        sectorName: 'Key West · Overseas Causeway Span D02',
        shortLabel: 'CAUSEWAY',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: -0.18,
        lngOffset: -0.11
      }
    ]
  },

  wnp: {
    basinId: 'wnp',
    agencyLabel: 'JMA · PAGASA · China CMA',
    regionLabel: 'Province / Prefecture',
    corridors: [
      {
        id: 'R-01',
        corridorName: 'G98 Hainan Island Ring Evacuation Expressway',
        originSector: 'Wenchang & Haikou Coastal Districts',
        destinationHub: 'Qiongzhong Mountain Staging Hub',
        baseThroughput: 5800,
        etaMin: 36
      },
      {
        id: 'R-02',
        corridorName: 'CT04 Haiphong–Hanoi Flood Evacuation Highway',
        originSector: 'Do Son & Cat Ba Island Wards',
        destinationHub: 'Hai Duong Inland Relief Depots',
        baseThroughput: 4600,
        etaMin: 48
      },
      {
        id: 'R-03',
        corridorName: 'Okinawa Expressway Route 58 Bunker Link',
        originSector: 'Naha Harbor & Cagayan Coastal Strip',
        destinationHub: 'Central Highland Typhoon Shelters',
        baseThroughput: 5100,
        etaMin: 29
      }
    ],
    sectors: [
      {
        name: 'Hainan (Wenchang)',
        state: 'South China Sea',
        coastlineNote: 'Evacuate aquaculture & harbor wards ahead of typhoon eye passage.',
        infraNote: 'Qiongzhou Strait ferries & Haikou Meilan flights suspended.',
        basePopM: 0.95
      },
      {
        name: 'Haiphong / Quang Ninh',
        state: 'Northern Vietnam',
        coastlineNote: 'Clear Cat Ba island and Red River dike settlements.',
        infraNote: 'Lach Huyen Deep Port cranes locked in storm tie-down.',
        basePopM: 0.78
      },
      {
        name: 'Naha Okinawa / Cagayan',
        state: 'Ryukyu / Luzon Strait',
        coastlineNote: 'Activate concrete storm shutters & Signal #5 evacuations.',
        infraNote: 'Naha Airport & Cagayan coastal bridges placed on storm closure.',
        basePopM: 0.54
      }
    ],
    shelters: [
      {
        id: 'MCS-101',
        name: 'Hainan Wenchang Mega Typhoon Shelter',
        block: 'Hainan Coastal Ward',
        capacity: 4200,
        baseOcc: 3840,
        power: 'DG Backup Online',
        elevation: '+18.0m MSL',
        elevationMeters: 18.0,
        medicalTeam: true
      },
      {
        id: 'MCS-102',
        name: 'Haiphong Reinforced River Dike Hub',
        block: 'Red River Delta Belt',
        capacity: 3100,
        baseOcc: 2820,
        power: 'DG Backup Online',
        elevation: '+14.5m MSL',
        elevationMeters: 14.5,
        medicalTeam: true
      },
      {
        id: 'MCS-103',
        name: 'Naha Okinawa / Cagayan Nodal Complex',
        block: 'Regional Relief Hub',
        capacity: 4600,
        baseOcc: 2740,
        power: 'Solar + Microgrid',
        elevation: '+17.8m MSL',
        elevationMeters: 17.8,
        medicalTeam: true
      },
      {
        id: 'MCS-104',
        name: 'Cagayan Provincial Gymnasium Bunker',
        block: 'Luzon North Sector',
        capacity: 2400,
        baseOcc: 1620,
        power: 'DG Backup Online',
        elevation: '+13.6m MSL',
        elevationMeters: 13.6,
        medicalTeam: false
      }
    ],
    sarSectors: [
      {
        id: 'GRID-A04',
        sectorName: 'Hainan · Wenchang Bay Grid A04',
        shortLabel: 'DESTROYED',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: 0.41,
        lngOffset: -0.25
      },
      {
        id: 'GRID-B09',
        sectorName: 'Haiphong · Red River Estuary B09',
        shortLabel: 'FLOOD',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: 0.62,
        lngOffset: -0.18
      },
      {
        id: 'GRID-C12',
        sectorName: 'Naha Okinawa · Port Approach C12',
        shortLabel: 'SUBSTATION',
        damageClass: 'DESTROYED_INFRA',
        priority: 'P1_IMMEDIATE_HELI_SAR',
        latOffset: 0.35,
        lngOffset: 0.19
      },
      {
        id: 'GRID-D02',
        sectorName: 'Cagayan · Coastal Highway Culvert D02',
        shortLabel: 'CULVERT',
        damageClass: 'SEVERE_FLOOD',
        priority: 'P2_BOAT_RESCUE',
        latOffset: 0.22,
        lngOffset: -0.14
      }
    ]
  }
};

export function getRegionalPreset(basinId?: GlobalBasinId): RegionalPreset {
  return REGIONAL_PRESETS[basinId || 'nio'] || REGIONAL_PRESETS.nio;
}

export function buildDynamicRegionalDistricts(storm: CycloneData): DistrictImpact[] {
  const preset = getRegionalPreset(storm.basinId);
  const scale = Math.max(0.4, storm.maxSustainedWindKt / 85);

  return preset.sectors.map((sec, idx) => {
    const gustKmh = Math.round(storm.gustWindKt * 1.852 * (idx === 0 ? 1.0 : idx === 1 ? 0.84 : 0.68));
    const surgeMin = Number((1.2 * scale * (idx === 0 ? 1.0 : 0.72)).toFixed(1));
    const surgeMax = Number((surgeMin + 0.8).toFixed(1));
    const alertLevel: DistrictImpact['alertLevel'] =
      idx === 0 && storm.maxSustainedWindKt >= 48
        ? 'Red'
        : storm.maxSustainedWindKt >= 34
        ? 'Orange'
        : 'Yellow';

    return {
      id: `${storm.basinId}-sec-${idx}`,
      district: sec.name,
      state: sec.state,
      alertLevel,
      peakGustsKmh: gustKmh,
      stormSurgeM: `${surgeMin}–${surgeMax} m`,
      surgeMin,
      surgeMax,
      populationM: Number((sec.basePopM * Math.min(1.4, Math.max(0.6, scale))).toFixed(2)),
      evacuationDirective: `${alertLevel.toUpperCase()} ALERT: ${sec.coastlineNote}`,
      structuralImpact: sec.infraNote,
      coastalZone: true
    };
  });
}

export function buildRegionalShelters(
  storm: CycloneData | null,
  occupancyPercent: number,
  reroutedMap: Record<string, number>
): ShelterStateItem[] {
  const preset = getRegionalPreset(storm?.basinId);
  const scale = Math.max(0.6, (occupancyPercent || 55) / 68);
  const out101 = reroutedMap['MCS-101'] || 0;
  const out102 = reroutedMap['MCS-102'] || 0;
  const totalTransferredTo103 = out101 + out102;

  return preset.shelters.map((s) => {
    const baseScaled = Math.min(s.capacity - 20, Math.round(s.baseOcc * scale));
    if (s.id === 'MCS-101') {
      return {
        ...s,
        occupied: Math.max(0, baseScaled - out101),
        isRerouted: out101 > 0,
        transferredCount: out101,
        receivingCount: 0
      };
    }
    if (s.id === 'MCS-102') {
      return {
        ...s,
        occupied: Math.max(0, baseScaled - out102),
        isRerouted: out102 > 0,
        transferredCount: out102,
        receivingCount: 0
      };
    }
    if (s.id === 'MCS-103') {
      return {
        ...s,
        occupied: Math.min(s.capacity, baseScaled + totalTransferredTo103),
        isRerouted: false,
        transferredCount: 0,
        receivingCount: totalTransferredTo103
      };
    }
    return {
      ...s,
      occupied: baseScaled,
      isRerouted: false,
      transferredCount: 0,
      receivingCount: 0
    };
  });
}

export function buildRegionalSarGrids(storm: CycloneData) {
  const preset = getRegionalPreset(storm.basinId);
  const intensityScale = Math.max(0.5, storm.maxSustainedWindKt / 85);

  return preset.sarSectors.map((sec, idx) => {
    const gLat = storm.centreCoords.lat + sec.latOffset;
    const gLng = storm.centreCoords.lng + sec.lngOffset;
    const coords = `${Math.abs(gLat).toFixed(3)}°${gLat >= 0 ? 'N' : 'S'}, ${Math.abs(gLng).toFixed(3)}°${gLng >= 0 ? 'E' : 'W'}`;
    const collapsed = Math.round((sec.damageClass === 'DESTROYED_INFRA' ? 42 : 14) * intensityScale);
    const floodDepth = Number(((idx % 2 === 1 ? 3.8 : 2.6) * intensityScale).toFixed(1));
    const stranded = Math.round((idx % 2 === 1 ? 420 : 210) * intensityScale);

    return {
      id: sec.id,
      sectorCode: sec.sectorName,
      shortLabel: sec.shortLabel,
      canvasStat:
        sec.damageClass === 'DESTROYED_INFRA'
          ? `${collapsed} Roofs Impacted`
          : `${stranded} Stranded Pax`,
      coords,
      damageClass: sec.damageClass,
      floodDepthMeters: floodDepth,
      collapsedStructures: collapsed,
      strandedEstimate: stranded,
      confidence: Number((96.2 - idx * 1.1).toFixed(1)),
      priority: sec.priority
    };
  });
}
