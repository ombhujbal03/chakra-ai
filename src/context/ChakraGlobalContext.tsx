import React, { createContext, useContext, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { HISTORICAL_CYCLONES } from '../data/globalBasins';
import { getMergedHistoricalCyclones } from '../services/cycloneArchiveStore';
import { GlobalBasinId, CycloneData, ConsensusSourceHealth } from '../types/cyclone';
import { UserSession, UserRole, ROLE_CONFIG } from '../types/auth';
import { chakraApi, BackendHealthStatus } from '../services/chakraApi';
import { fetchLiveGlobalCyclones } from '../services/liveGlobalCyclones';
import { buildRegionalShelters } from '../data/regionalPresets';
import {
  useRealtimeStormMetrics,
  DynamicStormMetrics,
  TrackVectorShift
} from '../hooks/useRealtimeStormMetrics';

export type AppRoutePath = '/command' | '/archive' | '/landslides' | '/volcanoes' | '/earthquakes' | '/avalanches' | '/media' | '/tactical' | '/recovery';

export function getDefaultRouteForRole(role?: UserRole): AppRoutePath {
  return role === 'NDRF_COMMANDER' ? '/tactical' : '/command';
}

export function isRouteAllowedForRole(_route: AppRoutePath, _role?: UserRole): boolean {
  return true;
}

export interface ActionToastState {
  id: string;
  message: string;
  onUndo?: () => void;
}

export interface ShelterStateItem {
  id: string;
  name: string;
  block: string;
  capacity: number;
  occupied: number;
  power: string;
  elevation: string;
  elevationMeters: number;
  medicalTeam: boolean;
  isRerouted: boolean;
  transferredCount: number;
  receivingCount: number;
}

interface ChakraGlobalContextValue {
  // Routing state
  currentRoute: AppRoutePath;
  navigateTo: (route: AppRoutePath) => void;

  // Theme & Backend Health
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  backendHealth: BackendHealthStatus;

  // Global Bottom-Right Action Toast (with Undo)
  actionToast: ActionToastState | null;
  showActionToast: (message: string, onUndo?: () => void) => void;
  dismissActionToast: () => void;

  // Live Global Cyclones Feed (Multi-Source Consensus + 36h Freshness Cutoff)
  liveCyclones: CycloneData[];
  filteredLiveCyclones: CycloneData[];
  archivedStaleCount: number;
  consensusSourcesHealth: ConsensusSourceHealth | null;
  isLoadingLiveCyclones: boolean;
  lastLiveSyncUtc: string | null;
  isOfflineCached: boolean;
  reportOfflineCache: (cached: boolean) => void;
  refreshLiveCyclones: () => Promise<void>;

  // Basin Filter & Active Selection ('all' = All Global Basins)
  selectedBasinFilter: GlobalBasinId | 'all';
  selectBasinFilter: (basinId: GlobalBasinId | 'all') => void;
  selectedStormId: string | null;
  selectStorm: (stormId: string | null) => void;

  // Optional Historical Drill (only loaded when user picks from Archive)
  drillStormId: string | null;
  loadHistoricalDrill: (stormId: string, targetRoute?: AppRoutePath) => void;
  clearHistoricalDrill: () => void;

  // Effective Storm for current view (Live Map strictly uses live storms only!)
  currentStorm: CycloneData | null;

  // Global Real-Time Streamed Metrics
  dynamicMetrics: DynamicStormMetrics;
  vectorShift: TrackVectorShift;
  applyTrackShift: (patch: Partial<TrackVectorShift>, reason: string) => void;
  resetTrackShift: () => void;

  // Shared Tactical Evacuation & Crisis State
  shelters: ShelterStateItem[];
  rerouteShelterOverflow: (shelterId: string) => { transferred: number; targetName: string } | null;
  undoShelterReroute: (shelterId: string) => void;
  deployedDistricts: Record<string, boolean>;
  toggleDistrictDeployment: (district: string) => void;

  // Tactical Crisis Mode & Modals
  isCrisisMode: boolean;
  setIsCrisisMode: (val: boolean) => void;
  isDSSModalOpen: boolean;
  setIsDSSModalOpen: (val: boolean) => void;

  // RBAC Authentication Session
  userSession: UserSession | null;
  isAuthInitializing: boolean;
  loginUser: (session: UserSession) => void;
  signOutUser: () => void;
}

const ChakraGlobalContext = createContext<ChakraGlobalContextValue | undefined>(undefined);

function getInitialRouteFromPathname(): AppRoutePath {
  if (typeof window === 'undefined') return '/command';
  const path = window.location.pathname;
  if (
    path === '/command' ||
    path === '/archive' ||
    path === '/landslides' ||
    path === '/volcanoes' ||
    path === '/earthquakes' ||
    path === '/avalanches' ||
    path === '/media' ||
    path === '/tactical' ||
    path === '/recovery'
  ) {
    return path;
  }
  if (path === '/developer') {
    window.history.replaceState({}, '', '/command');
  }
  return '/command';
}

export const ChakraGlobalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentRoute, setCurrentRoute] = useState<AppRoutePath>(getInitialRouteFromPathname);
  const [selectedBasinFilter, setSelectedBasinFilter] = useState<GlobalBasinId | 'all'>('all');
  const [selectedStormId, setSelectedStormId] = useState<string | null>(null);
  const [drillStormId, setDrillStormId] = useState<string | null>(null);

  const [liveCyclones, setLiveCyclones] = useState<CycloneData[]>([]);
  const [archivedStaleCount, setArchivedStaleCount] = useState<number>(0);
  const [consensusSourcesHealth, setConsensusSourcesHealth] = useState<ConsensusSourceHealth | null>(null);
  const [isLoadingLiveCyclones, setIsLoadingLiveCyclones] = useState<boolean>(true);
  const [lastLiveSyncUtc, setLastLiveSyncUtc] = useState<string | null>(null);
  const [isOfflineCached, setIsOfflineCached] = useState<boolean>(false);

  const [isCrisisMode, setIsCrisisMode] = useState<boolean>(false);
  const [isDSSModalOpen, setIsDSSModalOpen] = useState<boolean>(false);
  const [userSession, setUserSession] = useState<UserSession | null>(null);
  const [isAuthInitializing, setIsAuthInitializing] = useState<boolean>(true);
  const [reroutedShelterMap, setReroutedShelterMap] = useState<Record<string, number>>({});
  const [deployedDistricts, setDeployedDistricts] = useState<Record<string, boolean>>({});
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus>({
    connected: false,
    storageMode: 'offline_fallback',
    dbEngineLabel: 'Offline'
  });
  const [actionToast, setActionToast] = useState<ActionToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveFeedSeqRef = useRef<number>(0);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const reportOfflineCache = useCallback((cached: boolean) => {
    setIsOfflineCached(cached);
  }, []);

  const refreshLiveCyclones = useCallback(async () => {
    const reqSeq = ++liveFeedSeqRef.current;
    setIsLoadingLiveCyclones(true);
    try {
      const {
        cyclones: liveList,
        archivedStaleCount: staleCnt,
        sourcesHealth,
        isOfflineCached: feedCached,
        syncedAtUtc
      } = await fetchLiveGlobalCyclones();
      if (reqSeq !== liveFeedSeqRef.current) return;
      setLiveCyclones(liveList);
      setArchivedStaleCount(staleCnt ?? 0);
      setConsensusSourcesHealth(sourcesHealth ?? null);
      setIsOfflineCached(feedCached);
      setLastLiveSyncUtc(syncedAtUtc || new Date().toISOString().slice(11, 16) + ' UTC');
      setSelectedStormId((prev) => {
        if (prev && liveList.some((s) => s.id === prev)) return prev;
        return liveList[0]?.id || null;
      });
    } finally {
      if (reqSeq === liveFeedSeqRef.current) {
        setIsLoadingLiveCyclones(false);
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    chakraApi.getHealth().then((health) => {
      if (mounted) setBackendHealth(health);
    });
    chakraApi
      .getMe()
      .then((meResp) => {
        if (!mounted || !meResp?.user) return;
        const rawRole = meResp.user.role;
        if (rawRole !== 'IMD_SCIENTIST' && rawRole !== 'NDRF_COMMANDER') {
          chakraApi.logout();
          return;
        }
        const role: UserRole = rawRole;
        const storedToken = window.localStorage.getItem('chakra_auth_token') || '';
        setUserSession({
          isLoggedIn: true,
          userId: meResp.user.id,
          email: meResp.user.email,
          role,
          userName: meResp.user.full_name,
          agencyLabel: ROLE_CONFIG[role].agency,
          badgeLabel: ROLE_CONFIG[role].label,
          token: storedToken,
          expiresAtUtc: meResp.expires_at_utc
        });
      })
      .finally(() => {
        if (mounted) setIsAuthInitializing(false);
      });

    refreshLiveCyclones();

    return () => {
      mounted = false;
    };
  }, [refreshLiveCyclones]);

  const filteredLiveCyclones = useMemo(() => {
    if (selectedBasinFilter === 'all') return liveCyclones;
    return liveCyclones.filter((c) => c.basinId === selectedBasinFilter);
  }, [liveCyclones, selectedBasinFilter]);

  // Strict separation:
  // - On Live Global Watch (/command), ONLY show live storms in the active filter (never historical fallbacks!)
  // - On Evacuation / SAR / API Sandbox, use explicit historical drill if loaded, else active live storm.
  const currentStorm: CycloneData | null = useMemo(() => {
    if (currentRoute === '/command') {
      if (!filteredLiveCyclones.length) return null;
      return (
        filteredLiveCyclones.find((c) => c.id === selectedStormId) ||
        filteredLiveCyclones[0] ||
        null
      );
    }

    const mergedArchive = getMergedHistoricalCyclones();
    if (drillStormId && mergedArchive[drillStormId]) {
      return mergedArchive[drillStormId];
    }

    if (filteredLiveCyclones.length) {
      return (
        filteredLiveCyclones.find((c) => c.id === selectedStormId) ||
        filteredLiveCyclones[0]
      );
    }

    return null;
  }, [currentRoute, filteredLiveCyclones, selectedStormId, drillStormId]);

  const activeStorageStormId = currentStorm?.id || 'quiet';

  useEffect(() => {
    let mounted = true;
    if (!currentStorm) {
      setReroutedShelterMap({});
      setDeployedDistricts({});
      return;
    }
    Promise.all([
      chakraApi.getShelterReroutes(activeStorageStormId),
      chakraApi.getDistrictDeployments(activeStorageStormId)
    ]).then(([shelterResp, districtResp]) => {
      if (!mounted) return;
      setReroutedShelterMap(shelterResp?.reroutes || {});
      setDeployedDistricts(districtResp?.deployments || {});
    });
    return () => {
      mounted = false;
    };
  }, [activeStorageStormId, currentStorm]);

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => !prev);
  }, []);

  const dismissActionToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActionToast(null);
  }, []);

  const showActionToast = useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const id = `toast-${Date.now()}`;
    setActionToast({ id, message, onUndo });
    toastTimerRef.current = setTimeout(() => {
      setActionToast((curr) => (curr?.id === id ? null : curr));
    }, 6000);
  }, []);

  const {
    metrics: baseDynamicMetrics,
    vectorShift,
    applyTrackShift,
    resetTrackShift
  } = useRealtimeStormMetrics(currentStorm);

  const deployedEvacBonus = useMemo(() => {
    if (!currentStorm) return 0;
    const activeCount = Object.values(deployedDistricts).filter(Boolean).length;
    if (activeCount === 0) return 0;
    const perDistrictTotal = (currentStorm.districtImpacts || []).reduce(
      (sum, d) => (deployedDistricts[d.district] ? sum + Math.round(d.populationM * 42000) : sum),
      0
    );
    return perDistrictTotal || activeCount * 35000;
  }, [deployedDistricts, currentStorm]);

  const dynamicMetrics: DynamicStormMetrics = useMemo(() => {
    if (!currentStorm) return baseDynamicMetrics;
    const updatedEvac = Math.min(
      baseDynamicMetrics.totalPopulationAtRisk,
      baseDynamicMetrics.evacuatedCount + deployedEvacBonus
    );
    return {
      ...baseDynamicMetrics,
      evacuatedCount: updatedEvac
    };
  }, [baseDynamicMetrics, deployedEvacBonus, currentStorm]);

  const shelters: ShelterStateItem[] = useMemo(
    () =>
      buildRegionalShelters(
        currentStorm,
        dynamicMetrics.shelterOccupancyPercent,
        reroutedShelterMap
      ),
    [currentStorm, dynamicMetrics.shelterOccupancyPercent, reroutedShelterMap]
  );

  const undoShelterReroute = useCallback(
    (shelterId: string) => {
      setReroutedShelterMap((prev) => {
        const next = { ...prev };
        delete next[shelterId];
        return next;
      });
      chakraApi.persistShelterReroute(activeStorageStormId, shelterId, 0, true);
    },
    [activeStorageStormId]
  );

  const rerouteShelterOverflow = useCallback(
    (shelterId: string) => {
      const source = shelters.find((s) => s.id === shelterId);
      const target = shelters.find((s) => s.id === 'MCS-103');
      if (!source || !target || source.isRerouted) return null;

      const desiredTransfer = Math.max(250, source.occupied - Math.round(source.capacity * 0.76));
      const availableTargetSpace = Math.max(0, target.capacity - target.occupied);
      const transfer = Math.min(desiredTransfer, availableTargetSpace);
      if (transfer <= 0) return null;

      setReroutedShelterMap((prev) => ({
        ...prev,
        [shelterId]: transfer
      }));
      chakraApi.persistShelterReroute(activeStorageStormId, shelterId, transfer, false);

      showActionToast(
        `Rerouted ${transfer.toLocaleString()} evacuees from ${source.name} → ${target.name}`,
        () => undoShelterReroute(shelterId)
      );
      return { transferred: transfer, targetName: target.name };
    },
    [shelters, activeStorageStormId, showActionToast, undoShelterReroute, userSession?.role]
  );

  const toggleDistrictDeployment = useCallback(
    (district: string) => {
      setDeployedDistricts((prev) => {
        const nextVal = !prev[district];
        chakraApi.persistDistrictDeployment(activeStorageStormId, district, nextVal);
        return {
          ...prev,
          [district]: nextVal
        };
      });
    },
    [activeStorageStormId]
  );

  const navigateTo = useCallback((route: AppRoutePath) => {
    setCurrentRoute(route);
    if (typeof window !== 'undefined' && window.location.pathname !== route) {
      window.history.pushState({}, '', route);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, []);

  useEffect(() => {
    if (userSession?.role !== 'NDRF_COMMANDER' && isCrisisMode) {
      setIsCrisisMode(false);
    }
  }, [userSession?.role, isCrisisMode]);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentRoute(getInitialRouteFromPathname());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const selectBasinFilter = (basinId: GlobalBasinId | 'all') => {
    setSelectedBasinFilter(basinId);
    const matching =
      basinId === 'all' ? liveCyclones : liveCyclones.filter((c) => c.basinId === basinId);
    setSelectedStormId(matching[0]?.id || null);
  };

  const selectStorm = (stormId: string | null) => {
    setSelectedStormId(stormId);
    setReroutedShelterMap({});
    setDeployedDistricts({});
  };

  const loadHistoricalDrill = (stormId: string, targetRoute: AppRoutePath = '/tactical') => {
    const merged = getMergedHistoricalCyclones();
    if (!merged[stormId]) return;
    setDrillStormId(stormId);
    navigateTo(targetRoute);
    showActionToast(`Loaded historical drill: ${merged[stormId].name}`);
  };

  const clearHistoricalDrill = () => {
    setDrillStormId(null);
  };

  const loginUser = (session: UserSession) => {
    setUserSession(session);
    const defaultRoute = getDefaultRouteForRole(session.role);
    setCurrentRoute(defaultRoute);
    if (typeof window !== 'undefined' && window.location.pathname !== defaultRoute) {
      window.history.pushState({}, '', defaultRoute);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
    showActionToast(`Signed in as ${ROLE_CONFIG[session.role].label}`);
  };

  const signOutUser = () => {
    chakraApi.logout();
    setUserSession(null);
    setIsCrisisMode(false);
  };

  return (
    <ChakraGlobalContext.Provider
      value={{
        currentRoute,
        navigateTo,
        isDarkMode,
        toggleDarkMode,
        backendHealth,
        actionToast,
        showActionToast,
        dismissActionToast,
        liveCyclones,
        filteredLiveCyclones,
        archivedStaleCount,
        consensusSourcesHealth,
        isLoadingLiveCyclones,
        lastLiveSyncUtc,
        isOfflineCached,
        reportOfflineCache,
        refreshLiveCyclones,
        selectedBasinFilter,
        selectBasinFilter,
        selectedStormId,
        selectStorm,
        drillStormId,
        loadHistoricalDrill,
        clearHistoricalDrill,
        currentStorm,
        dynamicMetrics,
        vectorShift,
        applyTrackShift,
        resetTrackShift,
        shelters,
        rerouteShelterOverflow,
        undoShelterReroute,
        deployedDistricts,
        toggleDistrictDeployment,
        isCrisisMode,
        setIsCrisisMode,
        isDSSModalOpen,
        setIsDSSModalOpen,
        userSession,
        isAuthInitializing,
        loginUser,
        signOutUser
      }}
    >
      {children}
    </ChakraGlobalContext.Provider>
  );
};

export function useChakraGlobal(): ChakraGlobalContextValue {
  const ctx = useContext(ChakraGlobalContext);
  if (!ctx) {
    throw new Error('useChakraGlobal must be used inside a ChakraGlobalProvider');
  }
  return ctx;
}
