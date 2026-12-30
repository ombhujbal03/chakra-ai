import React, { useEffect, useState } from 'react';
import { AppRoutePath } from '../context/ChakraGlobalContext';
import { UserRole } from '../types/auth';
import {
  Compass,
  Archive,
  ShieldAlert,
  ScanSearch,
  Mountain,
  Navigation,
  Activity,
  ChevronDown,
  ChevronRight,
  Wind,
  Flame,
  Plane,
  BarChart3,
  ListFilter,
  Snowflake,
  Radio,
  X
} from 'lucide-react';

export type LandslideSectionTarget =
  | 'landslide-warning'
  | 'landslide-archive'
  | 'landslide-matrix'
  | 'landslide-calibration';
export type VolcanoSectionTarget = 'volcano-live' | 'volcano-archive' | 'volcano-matrix';
export type EarthquakeSectionTarget =
  | 'earthquake-live'
  | 'earthquake-verification'
  | 'earthquake-catalog';
export type AvalancheSectionTarget = 'avalanche-live' | 'avalanche-history';

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  currentRoute: AppRoutePath;
  activeLandslideSection: LandslideSectionTarget;
  activeVolcanoSection: VolcanoSectionTarget;
  activeEarthquakeSection: EarthquakeSectionTarget;
  activeAvalancheSection: AvalancheSectionTarget;
  onNavigateCyclone: (route: AppRoutePath) => void;
  onNavigateLandslide: (section: LandslideSectionTarget) => void;
  onNavigateVolcano: (section: VolcanoSectionTarget) => void;
  onNavigateEarthquake: (section: EarthquakeSectionTarget) => void;
  onNavigateAvalanche: (section: AvalancheSectionTarget) => void;
  onNavigateMedia: () => void;
  userRole?: UserRole;
  isCrisisMode: boolean;
  liveCycloneCount: number;
  landslideHazardCount: number;
  activeVolcanoCount: number;
  elevatedEarthquakeCount?: number;
  avalancheElevatedCount?: number;
  avalancheHistoryCount?: number;
  mediaFeedCount?: number;
}

export type SidebarHazardSection = 'cyclone' | 'landslide' | 'volcano' | 'earthquake' | 'avalanche' | 'media';

function getSectionForRoute(route: AppRoutePath, path?: string): SidebarHazardSection {
  const p = (path || route || '').toLowerCase();
  if (route === '/media' || p.startsWith('/media')) return 'media';
  if (route === '/avalanches' || p.startsWith('/avalanches')) return 'avalanche';
  if (route === '/earthquakes' || p.startsWith('/earthquakes')) return 'earthquake';
  if (route === '/volcanoes' || p.startsWith('/volcanoes')) return 'volcano';
  if (route === '/landslides' || p.startsWith('/landslides')) return 'landslide';
  if (
    p.startsWith('/command') ||
    p.startsWith('/archive') ||
    p.startsWith('/tactical') ||
    p.startsWith('/recovery') ||
    p.startsWith('/sar')
  ) {
    return 'cyclone';
  }
  return 'cyclone';
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onCloseMobile,
  currentRoute,
  activeLandslideSection,
  activeVolcanoSection,
  activeEarthquakeSection,
  activeAvalancheSection,
  onNavigateCyclone,
  onNavigateLandslide,
  onNavigateVolcano,
  onNavigateEarthquake,
  onNavigateAvalanche,
  onNavigateMedia,
  userRole,
  isCrisisMode,
  liveCycloneCount,
  landslideHazardCount,
  activeVolcanoCount,
  avalancheElevatedCount = 0,
  avalancheHistoryCount = 12,
  mediaFeedCount = 0
}) => {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : currentRoute;

  const [openSection, setOpenSection] = useState<SidebarHazardSection | null>(() =>
    getSectionForRoute(currentRoute, pathname)
  );

  const toggleSection = (sectionId: SidebarHazardSection) => {
    setOpenSection((prev) => (prev === sectionId ? null : sectionId));
  };

  useEffect(() => {
    if (isOpen) {
      setOpenSection(getSectionForRoute(currentRoute, pathname));
    }
  }, [currentRoute, pathname, isOpen]);

  const cycloneItems: {
    path: AppRoutePath;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { path: '/command', label: 'Live Global Watch', icon: Compass },
    { path: '/archive', label: 'Past Cyclones Archive', icon: Archive },
    { path: '/tactical', label: 'Tactical Evacuation', icon: ShieldAlert },
    { path: '/recovery', label: 'SAR & Damage Vision', icon: ScanSearch }
  ];

  const visibleCycloneItems = cycloneItems;

  const thirdLandslideLabel =
    userRole === 'NDRF_COMMANDER' ? 'Field Incident Reports' : 'Calibration & Field Reports';

  const landslideItems: {
    section: LandslideSectionTarget;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { section: 'landslide-warning', label: '1–6 Day Slope Early Warning', icon: Mountain },
    { section: 'landslide-archive', label: 'Past Landslides Archive', icon: Archive },
    { section: 'landslide-matrix', label: 'Ghat Blockage Matrix', icon: Navigation },
    { section: 'landslide-calibration', label: thirdLandslideLabel, icon: Activity }
  ];

  const volcanoItems: {
    section: VolcanoSectionTarget;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { section: 'volcano-live', label: 'Live Global Volcano Watch', icon: Flame },
    { section: 'volcano-archive', label: 'Historical Eruptions Archive', icon: Archive },
    { section: 'volcano-matrix', label: 'Ashfall & Aviation Matrix', icon: Plane }
  ];

  const earthquakeItems: {
    section: EarthquakeSectionTarget;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { section: 'earthquake-live', label: 'Live 24h Forecast', icon: Compass },
    { section: 'earthquake-verification', label: 'Verification & Backtest', icon: BarChart3 },
    { section: 'earthquake-catalog', label: 'Recent M4+ Catalog', icon: ListFilter }
  ];

  const renderSidebarNavContent = () => (
    <div className="flex flex-col h-full py-4 px-3 space-y-5 overflow-y-auto">
      {/* Module Section 1: Cyclone */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => toggleSection('cyclone')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Wind className="w-4 h-4 text-[#0284C7]" />
            <span>Cyclone</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-semibold border ${
                liveCycloneCount > 0
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {liveCycloneCount > 0 ? `${liveCycloneCount} Live` : 'Quiet'}
            </span>
            {openSection === 'cyclone' ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </span>
        </button>

        {openSection === 'cyclone' && (
          <div className="space-y-1 pl-1">
            {visibleCycloneItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentRoute === item.path && !isCrisisMode;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    onNavigateCyclone(item.path);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer border ${
                    isActive
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
                      : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Module Section 2: Landslide */}
      <div className="space-y-1.5 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={() => toggleSection('landslide')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Mountain className="w-4 h-4 text-[#0284C7]" />
            <span>Landslide</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-semibold border ${
                landslideHazardCount > 0
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
              }`}
              title="Monitored hill hazards & active corridors"
            >
              {landslideHazardCount}
            </span>
            {openSection === 'landslide' ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </span>
        </button>

        {openSection === 'landslide' && (
          <div className="space-y-1 pl-1">
            {landslideItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                currentRoute === '/landslides' && !isCrisisMode && activeLandslideSection === item.section;
              return (
                <button
                  key={item.section}
                  type="button"
                  onClick={() => {
                    onNavigateLandslide(item.section);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer border ${
                    isActive
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
                      : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Module Section 3: Volcano */}
      <div className="space-y-1.5 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={() => toggleSection('volcano')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#0284C7]" />
            <span>Volcano</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-semibold border ${
                activeVolcanoCount > 0
                  ? 'bg-orange-50 text-orange-800 border-orange-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
              title={
                activeVolcanoCount >= 1
                  ? `${activeVolcanoCount} active volcanic eruption(s)`
                  : 'Quiet global volcanic watch'
              }
            >
              {activeVolcanoCount >= 1 ? activeVolcanoCount.toLocaleString() : 'QUIET'}
            </span>
            {openSection === 'volcano' ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </span>
        </button>

        {openSection === 'volcano' && (
          <div className="space-y-1 pl-1">
            {volcanoItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                currentRoute === '/volcanoes' && !isCrisisMode && activeVolcanoSection === item.section;
              return (
                <button
                  key={item.section}
                  type="button"
                  onClick={() => {
                    onNavigateVolcano(item.section);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer border ${
                    isActive
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
                      : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Module Section 4: Earthquake Risk (QUAKECAST-24) */}
      <div className="space-y-1.5 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={() => toggleSection('earthquake')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <Activity className="w-4 h-4 text-[#0284C7] shrink-0" />
            <span className="whitespace-nowrap">Earthquake</span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span
              className="px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-bold border bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]"
              title="QUAKECAST-24 24-Hour Probabilistic Seismic Model"
            >
              24H
            </span>
            {openSection === 'earthquake' ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </span>
        </button>

        {openSection === 'earthquake' && (
          <div className="space-y-1 pl-1">
            {earthquakeItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                currentRoute === '/earthquakes' && !isCrisisMode && activeEarthquakeSection === item.section;
              return (
                <button
                  key={item.section}
                  type="button"
                  onClick={() => {
                    onNavigateEarthquake(item.section);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer border ${
                    isActive
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
                      : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Module Section 5: Avalanche */}
      <div className="space-y-1.5 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={() => toggleSection('avalanche')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <Snowflake className="w-4 h-4 text-[#0284C7] shrink-0" />
            <span className="whitespace-nowrap">Avalanche</span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-semibold border ${
                avalancheElevatedCount > 0
                  ? 'bg-orange-50 text-orange-800 border-orange-200'
                  : 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
              }`}
              title={
                avalancheElevatedCount > 0
                  ? `${avalancheElevatedCount} global corridor(s) at Considerable+ (Level 3–5) danger`
                  : '18 monitored global avalanche corridors'
              }
            >
              {avalancheElevatedCount > 0 ? `${avalancheElevatedCount} Watch` : '18 Zones'}
            </span>
            {openSection === 'avalanche' ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </span>
        </button>

        {openSection === 'avalanche' && (
          <div className="space-y-1 pl-1">
            {(
              [
                {
                  section: 'avalanche-live' as AvalancheSectionTarget,
                  label: 'Global Avalanche Watch',
                  icon: Snowflake
                },
                {
                  section: 'avalanche-history' as AvalancheSectionTarget,
                  label: 'Previous Avalanches',
                  icon: Archive,
                  count: avalancheHistoryCount
                }
              ]
            ).map((item) => {
              const Icon = item.icon;
              const isActive =
                currentRoute === '/avalanches' &&
                !isCrisisMode &&
                activeAvalancheSection === item.section;
              return (
                <button
                  key={item.section}
                  type="button"
                  onClick={() => {
                    onNavigateAvalanche(item.section);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer border ${
                    isActive
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
                      : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-semibold border shrink-0 ${
                        isActive
                          ? 'bg-sky-100 text-[#0284C7] border-[#BAE6FD]'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Module Section 6: Live Media & Social */}
      <div className="space-y-1.5 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={() => {
            onNavigateMedia();
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border ${
            currentRoute === '/media' && !isCrisisMode
              ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] shadow-2xs'
              : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <Radio className="w-4 h-4 text-[#0284C7] shrink-0" />
            <span className="truncate">Live Media & Social</span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono tabular-nums text-[10px] font-semibold border ${
                currentRoute === '/media' && !isCrisisMode
                  ? 'bg-sky-100 text-[#0284C7] border-[#BAE6FD]'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
              title="Multi-hazard live CAP, news, YouTube & social stream"
            >
              {mediaFeedCount > 0 ? mediaFeedCount : 'LIVE'}
            </span>
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Rail */}
      {isOpen && (
        <aside
          aria-label="CHAKRA-AI Module Navigation"
          className="hidden lg:block w-64 shrink-0 bg-white border-r border-slate-200 h-full overflow-y-auto"
        >
          {renderSidebarNavContent()}
        </aside>
      )}

      {/* Mobile Slide-Over Drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[80vw] bg-white border-r border-slate-200 h-full shadow-2xl flex flex-col pt-14">
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/logo.png"
                  alt="CHAKRA-AI"
                  className="h-5 w-5 rounded-full object-contain shrink-0"
                />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  Operational Modules
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close Sidebar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSidebarNavContent()}
          </aside>
        </div>
      )}
    </>
  );
};
