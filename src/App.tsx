import React, { useEffect, useRef, useState } from 'react';
import {
  ChakraGlobalProvider,
  useChakraGlobal,
  AppRoutePath
} from './context/ChakraGlobalContext';
import { Header } from './components/Header';
import {
  Sidebar,
  LandslideSectionTarget,
  VolcanoSectionTarget,
  EarthquakeSectionTarget,
  AvalancheSectionTarget
} from './components/Sidebar';
import { GlobalBasinSwitcher } from './components/GlobalBasinSwitcher';
import { DecisionSupportModal } from './components/DecisionSupportModal';
import { LoginPage } from './components/LoginPage';
import { CrisisModeDashboard } from './components/CrisisModeDashboard';
import { MeteorologicalCommandView } from './views/MeteorologicalCommandView';
import { HistoricalCyclonesView } from './views/HistoricalCyclonesView';
import { TacticalEvacuationView } from './views/TacticalEvacuationView';
import { SARRecoveryView } from './views/SARRecoveryView';
import { LandslideWatchView } from './views/LandslideWatchView';
import { VolcanoWatchView } from './views/VolcanoWatchView';
import { EarthquakeRiskView } from './views/EarthquakeRiskView';
import { AvalancheWatchView } from './views/AvalancheWatchView';
import { MediaFeedView } from './views/MediaFeedView';
import { fetchVolcanoCatalog, fetchVolcanoConsensus } from './services/volcanoService';

const DashboardShell: React.FC = () => {
  const {
    currentRoute,
    navigateTo,
    selectedBasinFilter,
    selectBasinFilter,
    liveCyclones,
    filteredLiveCyclones,
    archivedStaleCount,
    selectedStormId,
    selectStorm,
    isLoadingLiveCyclones,
    lastLiveSyncUtc,
    isOfflineCached,
    refreshLiveCyclones,
    currentStorm,
    dynamicMetrics,
    isCrisisMode,
    setIsCrisisMode,
    isDSSModalOpen,
    setIsDSSModalOpen,
    userSession,
    isAuthInitializing,
    loginUser,
    signOutUser,
    backendHealth,
    actionToast,
    showActionToast,
    dismissActionToast
  } = useChakraGlobal();

  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [landslideSection, setLandslideSection] = useState<LandslideSectionTarget>('landslide-warning');
  const [landslideHazardCount, setLandslideHazardCount] = useState<number>(8);
  const [volcanoSection, setVolcanoSection] = useState<VolcanoSectionTarget>('volcano-live');
  const [activeVolcanoCount, setActiveVolcanoCount] = useState<number>(0);
  const [earthquakeSection, setEarthquakeSection] = useState<EarthquakeSectionTarget>('earthquake-live');
  const [elevatedEarthquakeCount, setElevatedEarthquakeCount] = useState<number>(0);
  const [avalancheSection, setAvalancheSection] = useState<AvalancheSectionTarget>('avalanche-live');
  const [avalancheElevatedCount, setAvalancheElevatedCount] = useState<number>(0);
  const [avalancheHistoryCount, setAvalancheHistoryCount] = useState<number>(12);
  const [mediaFeedCount, setMediaFeedCount] = useState<number>(0);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userSession?.isLoggedIn) return;
    let cancelled = false;
    Promise.allSettled([fetchVolcanoCatalog(), fetchVolcanoConsensus(false)]).then(
      ([catResult, consensusResult]) => {
        if (cancelled) return;
        const catRes = catResult.status === 'fulfilled' ? catResult.value : null;
        const consensusRes = consensusResult.status === 'fulfilled' ? consensusResult.value : null;
        if (catRes) {
          setActiveVolcanoCount(catRes.activeCount);
        } else if (consensusRes) {
          setActiveVolcanoCount(consensusRes.activeVolcanoes.length);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [userSession?.isLoggedIn]);

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTo({ top: 0 });
    }
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [currentRoute, landslideSection, volcanoSection, earthquakeSection, avalancheSection, isCrisisMode]);

  const handleToggleSidebar = () => {
    setIsSidebarOpen((prev) => !prev);
    setTimeout(() => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('resize'));
      }
    }, 220);
  };

  const handleNavigateCyclone = (route: AppRoutePath) => {
    setIsCrisisMode(false);
    navigateTo(route);
  };

  const handleNavigateLandslide = (section: LandslideSectionTarget) => {
    setIsCrisisMode(false);
    setLandslideSection(section);
    if (currentRoute !== '/landslides') {
      navigateTo('/landslides');
    } else if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  const handleNavigateVolcano = (section: VolcanoSectionTarget) => {
    setIsCrisisMode(false);
    setVolcanoSection(section);
    if (currentRoute !== '/volcanoes') {
      navigateTo('/volcanoes');
    } else if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  const handleNavigateEarthquake = (section: EarthquakeSectionTarget | string) => {
    setIsCrisisMode(false);
    const normalized: EarthquakeSectionTarget =
      section === 'earthquake-verification' || section === 'earthquake-catalog'
        ? section
        : 'earthquake-live';
    setEarthquakeSection(normalized);
    if (currentRoute !== '/earthquakes') {
      navigateTo('/earthquakes');
    } else if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  const handleNavigateAvalanche = (section: AvalancheSectionTarget) => {
    setIsCrisisMode(false);
    setAvalancheSection(section);
    if (currentRoute !== '/avalanches') {
      navigateTo('/avalanches');
    } else if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  const handleNavigateMedia = () => {
    setIsCrisisMode(false);
    if (currentRoute !== '/media') {
      navigateTo('/media');
    } else if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  if (isAuthInitializing) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex items-center gap-3 text-xs font-mono text-slate-600">
          <img
            src="/logo.png"
            alt="CHAKRA-AI"
            className="h-8 w-8 rounded-full object-contain shrink-0"
          />
          <span className="w-2.5 h-2.5 rounded-full bg-[#0284C7] animate-ping shrink-0" />
          <span>Verifying CHAKRA-AI Agency Session...</span>
        </div>
      </div>
    );
  }

  if (!userSession?.isLoggedIn) {
    return <LoginPage onLoginSuccess={loginUser} />;
  }

  const renderRoutedView = () => {
    if (isCrisisMode && currentStorm && userSession.role === 'NDRF_COMMANDER') {
      return (
        <CrisisModeDashboard
          storm={currentStorm}
          metrics={dynamicMetrics}
          onExitCrisisMode={() => setIsCrisisMode(false)}
          onOpenDSS={() => setIsDSSModalOpen(true)}
        />
      );
    }

    switch (currentRoute) {
      case '/command':
        return <MeteorologicalCommandView />;
      case '/archive':
        return <HistoricalCyclonesView />;
      case '/landslides':
        return (
          <LandslideWatchView
            activeSection={landslideSection}
            onNavigateSection={handleNavigateLandslide}
            onHazardCountChange={setLandslideHazardCount}
          />
        );
      case '/volcanoes':
        return (
          <VolcanoWatchView
            activeSection={volcanoSection}
            onNavigateSection={handleNavigateVolcano}
            onVolcanoCountChange={setActiveVolcanoCount}
          />
        );
      case '/earthquakes':
        return (
          <EarthquakeRiskView
            activeSection={earthquakeSection}
            onNavigateSection={handleNavigateEarthquake}
            onElevatedCountChange={setElevatedEarthquakeCount}
          />
        );
      case '/avalanches':
        return (
          <AvalancheWatchView
            activeSection={avalancheSection}
            onElevatedCountChange={setAvalancheElevatedCount}
            onHistoryCountChange={setAvalancheHistoryCount}
          />
        );
      case '/media':
        return <MediaFeedView onCountChange={setMediaFeedCount} />;
      case '/tactical':
        return <TacticalEvacuationView />;
      case '/recovery':
        return <SARRecoveryView />;
      default:
        return <MeteorologicalCommandView />;
    }
  };

  return (
    <div className="h-screen flex flex-col bg-slate-50 w-full text-slate-900 antialiased selection:bg-sky-500 selection:text-white overflow-hidden">
      {/* Sticky Top Bar Anchored Strictly Above Scrollable Workspace */}
      <Header
        currentRoute={currentRoute}
        activeLandslideSection={landslideSection}
        activeVolcanoSection={volcanoSection}
        activeEarthquakeSection={earthquakeSection}
        activeAvalancheSection={avalancheSection}
        onNavigate={handleNavigateCyclone}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={handleToggleSidebar}
        currentStorm={currentStorm}
        isCrisisMode={isCrisisMode}
        onToggleCrisisMode={() => {
          if (userSession.role !== 'NDRF_COMMANDER') return;
          if (currentStorm?.consensusStatus === 'UNCONFIRMED') {
            showActionToast(
              'Unconfirmed single-source signal (1/4) — awaiting multi-source verification before Crisis Mode.'
            );
            return;
          }
          setIsCrisisMode(!isCrisisMode);
        }}
        onOpenDSS={() => setIsDSSModalOpen(true)}
        userSession={userSession}
        onSignOut={signOutUser}
        backendHealth={backendHealth}
        isOfflineCached={isOfflineCached}
      />

      {/* Collapsible Left Sidebar + Independently Scrollable Content Area */}
      <div className="flex flex-1 min-h-0 min-w-0 bg-slate-50 overflow-hidden">
        <Sidebar
          isOpen={isSidebarOpen}
          onCloseMobile={() => {
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              setIsSidebarOpen(false);
            }
          }}
          currentRoute={currentRoute}
          activeLandslideSection={landslideSection}
          activeVolcanoSection={volcanoSection}
          activeEarthquakeSection={earthquakeSection}
          activeAvalancheSection={avalancheSection}
          onNavigateCyclone={handleNavigateCyclone}
          onNavigateLandslide={handleNavigateLandslide}
          onNavigateVolcano={handleNavigateVolcano}
          onNavigateEarthquake={handleNavigateEarthquake}
          onNavigateAvalanche={handleNavigateAvalanche}
          onNavigateMedia={handleNavigateMedia}
          userRole={userSession?.role}
          isCrisisMode={isCrisisMode}
          liveCycloneCount={liveCyclones.length}
          landslideHazardCount={landslideHazardCount}
          activeVolcanoCount={activeVolcanoCount}
          elevatedEarthquakeCount={elevatedEarthquakeCount}
          avalancheElevatedCount={avalancheElevatedCount}
          avalancheHistoryCount={avalancheHistoryCount}
          mediaFeedCount={mediaFeedCount}
        />

        <div ref={mainScrollRef} className="flex-1 min-w-0 flex flex-col overflow-y-auto">
          {/* Live Global Basin & Active-Storm Sub-Bar */}
          {currentRoute === '/command' && (
            <GlobalBasinSwitcher
              selectedBasinFilter={selectedBasinFilter}
              onSelectBasinFilter={selectBasinFilter}
              liveCyclones={filteredLiveCyclones}
              archivedStaleCount={archivedStaleCount}
              selectedStormId={selectedStormId}
              onSelectStorm={selectStorm}
              isLoadingLive={isLoadingLiveCyclones}
              lastSyncUtc={lastLiveSyncUtc}
              onRefresh={refreshLiveCyclones}
            />
          )}

          {/* Clean Centered Operational Viewport (isolated stacking context below sticky top bar) */}
          <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-8 relative z-0 isolate">
            {renderRoutedView()}
          </main>

          {/* Minimal Institutional Footer */}
          <footer className="border-t border-slate-200 bg-white px-4 py-4 mt-auto text-center text-xs text-slate-500 font-mono">
            <span className="inline-flex items-center justify-center gap-2 flex-wrap">
              <img
                src="/logo.png"
                alt="CHAKRA-AI"
                className="h-5 w-5 rounded-full object-contain shrink-0"
              />
              <span>
                CHAKRA-AI · Multi-Hazard Monitoring Platform (Cyclone · Landslide · Volcano · Earthquake · Avalanche) · Backend:{' '}
                {backendHealth.connected ? 'Self-Hosted FastAPI + SQLite' : 'Local Physics Engine'}
              </span>
            </span>
          </footer>
        </div>
      </div>

      {/* Bottom-Right White Action Toast with 1-Click Undo */}
      {actionToast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md bg-white/95 backdrop-blur-md text-slate-900 border border-slate-200 rounded-2xl px-4 py-3 shadow-[0_12px_32px_-4px_rgba(15,23,42,0.12)] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 animate-ping" />
            <span className="font-semibold text-slate-800 leading-snug">{actionToast.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {actionToast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  actionToast.onUndo?.();
                  dismissActionToast();
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] font-mono font-bold text-[11px] cursor-pointer transition-colors"
              >
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={dismissActionToast}
              className="text-slate-400 hover:text-slate-700 font-mono text-xs px-1 cursor-pointer"
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Official Automated Decision Support Modal */}
      {currentStorm && (
        <DecisionSupportModal
          isOpen={isDSSModalOpen}
          onClose={() => setIsDSSModalOpen(false)}
          storm={currentStorm}
          userRole={userSession?.role}
        />
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ChakraGlobalProvider>
      <DashboardShell />
    </ChakraGlobalProvider>
  );
};

export default App;
