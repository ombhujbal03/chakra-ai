import React from 'react';
import { CycloneData } from '../types/cyclone';
import { UserSession, UserRole, ROLE_CONFIG } from '../types/auth';
import { AppRoutePath } from '../context/ChakraGlobalContext';
import {
  LandslideSectionTarget,
  VolcanoSectionTarget,
  EarthquakeSectionTarget,
  AvalancheSectionTarget
} from './Sidebar';
import {
  FileSpreadsheet,
  LogOut,
  Siren,
  ShieldCheck,
  AlertTriangle,
  WifiOff,
  Menu,
  ChevronRight
} from 'lucide-react';
import { BackendHealthStatus } from '../services/chakraApi';

interface HeaderProps {
  currentRoute: AppRoutePath;
  activeLandslideSection?: LandslideSectionTarget;
  activeVolcanoSection?: VolcanoSectionTarget;
  activeEarthquakeSection?: EarthquakeSectionTarget;
  activeAvalancheSection?: AvalancheSectionTarget;
  onNavigate: (route: AppRoutePath) => void;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  currentStorm: CycloneData | null;
  isCrisisMode: boolean;
  onToggleCrisisMode: () => void;
  onOpenDSS: () => void;
  userSession: UserSession | null;
  onSignOut: () => void;
  backendHealth?: BackendHealthStatus;
  isOfflineCached?: boolean;
}

const ROUTE_BREADCRUMBS: Record<AppRoutePath, { module: string; page: string }> = {
  '/command': { module: 'Cyclone', page: 'Live Global Watch' },
  '/archive': { module: 'Cyclone', page: 'Past Cyclones Archive' },
  '/tactical': { module: 'Cyclone', page: 'Tactical Evacuation' },
  '/recovery': { module: 'Cyclone', page: 'SAR & Damage Vision' },
  '/landslides': { module: 'Landslide', page: '1–6 Day Slope Early Warning' },
  '/volcanoes': { module: 'Volcano', page: 'Live Global Volcano Watch' },
  '/earthquakes': { module: 'Earthquake Risk', page: 'Live 24h Forecast' },
  '/avalanches': { module: 'Avalanche', page: 'Global Avalanche Watch' },
  '/media': { module: 'Live Media & Social', page: 'Global Hazard Media & Social Feed' }
};

const LANDSLIDE_SECTION_LABELS: Record<LandslideSectionTarget, string> = {
  'landslide-warning': '1–6 Day Slope Early Warning',
  'landslide-archive': 'Past Landslides Archive',
  'landslide-matrix': 'Ghat Blockage Matrix',
  'landslide-calibration': 'Calibration & Field Reports'
};

const VOLCANO_SECTION_LABELS: Record<VolcanoSectionTarget, string> = {
  'volcano-live': 'Live Global Volcano Watch',
  'volcano-archive': 'Historical Eruptions Archive',
  'volcano-matrix': 'Ashfall & Aviation Matrix'
};

const EARTHQUAKE_SECTION_LABELS: Record<EarthquakeSectionTarget, string> = {
  'earthquake-live': 'Live 24h Forecast',
  'earthquake-verification': 'Verification & Backtest',
  'earthquake-catalog': 'Recent M4+ Catalog'
};

const AVALANCHE_SECTION_LABELS: Record<AvalancheSectionTarget, string> = {
  'avalanche-live': 'Global Avalanche Watch',
  'avalanche-history': 'Previous Avalanches'
};

export const Header: React.FC<HeaderProps> = ({
  currentRoute,
  activeLandslideSection = 'landslide-warning',
  activeVolcanoSection = 'volcano-live',
  activeEarthquakeSection = 'earthquake-live',
  activeAvalancheSection = 'avalanche-live',
  onNavigate,
  isSidebarOpen,
  onToggleSidebar,
  currentStorm,
  isCrisisMode,
  onToggleCrisisMode,
  onOpenDSS,
  userSession,
  onSignOut,
  isOfflineCached = false
}) => {
  const userRole: UserRole = userSession?.role || 'IMD_SCIENTIST';
  const canShowDSS = userRole === 'IMD_SCIENTIST' || userRole === 'NDRF_COMMANDER';
  const canShowCrisisMode =
    userRole === 'NDRF_COMMANDER' && currentStorm?.consensusStatus !== 'UNCONFIRMED';

  const getLandslideCrumbLabel = (section: LandslideSectionTarget): string => {
    if (section === 'landslide-calibration') {
      return userRole === 'NDRF_COMMANDER' ? 'Field Incident Reports' : 'Calibration & Field Reports';
    }
    return LANDSLIDE_SECTION_LABELS[section];
  };

  const baseCrumb = ROUTE_BREADCRUMBS[currentRoute] || ROUTE_BREADCRUMBS['/command'];
  const activePageLabel =
    currentRoute === '/landslides'
      ? getLandslideCrumbLabel(activeLandslideSection)
      : currentRoute === '/volcanoes'
      ? VOLCANO_SECTION_LABELS[activeVolcanoSection]
      : currentRoute === '/earthquakes'
      ? EARTHQUAKE_SECTION_LABELS[activeEarthquakeSection]
      : currentRoute === '/avalanches'
      ? AVALANCHE_SECTION_LABELS[activeAvalancheSection]
      : baseCrumb.page;

  return (
    <header className="sticky top-0 z-50 shrink-0 w-full bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-2.5">
      <div className="w-full flex items-center justify-between gap-3">
        {/* Left: Hamburger Menu Button (≡) + CHAKRA-AI LIVE + Active Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle Navigation Sidebar"
            aria-expanded={isSidebarOpen}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isSidebarOpen
                ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] hover:bg-sky-100/70'
                : 'bg-white text-[#0284C7] border-slate-200 hover:bg-[#F0F9FF] hover:border-[#BAE6FD]'
            }`}
            title={isSidebarOpen ? 'Collapse navigation sidebar' : 'Open navigation sidebar'}
          >
            <Menu className="w-4 h-4 stroke-[2.2]" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/command')}
            className="flex items-center gap-2 shrink-0 cursor-pointer text-left"
          >
            <img
              src="/logo.png"
              alt="CHAKRA-AI"
              className="h-8 w-8 rounded-full object-contain shrink-0"
            />
            <div className="flex items-center gap-1.5">
              <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
                CHAKRA-AI
              </span>
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                LIVE
              </span>
            </div>
          </button>

          {/* Active Breadcrumb */}
          <div className="hidden sm:flex items-center gap-1.5 pl-3 border-l border-slate-200 text-xs min-w-0">
            <span className="font-semibold text-slate-500 whitespace-nowrap">
              {isCrisisMode ? 'Crisis Command' : baseCrumb.module}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-bold text-slate-900 truncate">
              {isCrisisMode ? 'Emergency Override' : activePageLabel}
            </span>
          </div>
        </div>

        {/* Right: Advisory (DSS) + Crisis Mode + Role Badge + Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          {isOfflineCached && (
            <span
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap"
              title="Live network unreachable — serving last verified local telemetry snapshot"
            >
              <WifiOff className="w-3 h-3 shrink-0" />
              <span>Offline Cache</span>
            </span>
          )}

          {currentStorm && canShowDSS && (
            <button
              type="button"
              onClick={onOpenDSS}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#0284C7] hover:bg-sky-700 text-white transition-all shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Advisory (DSS)</span>
            </button>
          )}

          {currentStorm && canShowCrisisMode && !isCrisisMode && (
            <button
              type="button"
              onClick={onToggleCrisisMode}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap"
            >
              <Siren className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Crisis Mode</span>
            </button>
          )}

          {userSession?.isLoggedIn && (
            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
              <span
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap select-none ${ROLE_CONFIG[userRole].badgeColor}`}
                title={`${userSession.userName} (${userSession.email}) — ${ROLE_CONFIG[userRole].description}`}
              >
                {userRole === 'IMD_SCIENTIST' && <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
                {userRole === 'NDRF_COMMANDER' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                <span>{userRole === 'IMD_SCIENTIST' ? 'IMD - RSMC' : 'NDRF / SDMA'}</span>
              </span>

              <button
                type="button"
                onClick={onSignOut}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer whitespace-nowrap"
                title="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
