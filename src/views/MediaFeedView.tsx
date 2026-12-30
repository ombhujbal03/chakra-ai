import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  ExternalLink,
  Flame,
  Globe,
  MessageCircle,
  Mountain,
  Newspaper,
  PlayCircle,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Wind,
  X
} from 'lucide-react';
import {
  fetchMediaFeed,
  getCachedMediaFeed,
  MediaFeedItem,
  MediaFeedPayload,
  MediaHazardType,
  MediaSourceType
} from '../services/mediaFeedService';

interface MediaFeedViewProps {
  onCountChange?: (totalCount: number) => void;
}

const HAZARD_META: Record<
  MediaHazardType,
  {
    label: string;
    pillLabel: string;
    badgeCls: string;
    activePillCls: string;
    activeCountCls: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  cyclone: {
    label: 'CYCLONE',
    pillLabel: 'Cyclones',
    badgeCls: 'bg-sky-50 text-sky-700 border-sky-200',
    activePillCls: 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]',
    activeCountCls: 'bg-sky-100 text-[#0284C7]',
    icon: Wind
  },
  landslide: {
    label: 'LANDSLIDE',
    pillLabel: 'Landslides',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
    activePillCls: 'bg-amber-50 text-amber-800 border-amber-200',
    activeCountCls: 'bg-amber-100 text-amber-800',
    icon: Mountain
  },
  volcano: {
    label: 'VOLCANO',
    pillLabel: 'Volcanoes',
    badgeCls: 'bg-orange-50 text-orange-800 border-orange-200',
    activePillCls: 'bg-orange-50 text-orange-800 border-orange-200',
    activeCountCls: 'bg-orange-100 text-orange-800',
    icon: Flame
  },
  earthquake: {
    label: 'EARTHQUAKE',
    pillLabel: 'Earthquakes',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    activePillCls: 'bg-rose-50 text-rose-700 border-rose-200',
    activeCountCls: 'bg-rose-100 text-rose-700',
    icon: Activity
  },
  avalanche: {
    label: 'AVALANCHE',
    pillLabel: 'Avalanches',
    badgeCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    activePillCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    activeCountCls: 'bg-indigo-100 text-indigo-700',
    icon: Snowflake
  }
};

const SOURCE_META: Record<
  MediaSourceType,
  {
    label: string;
    pillLabel: string;
    badgeCls: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  official: {
    label: 'OFFICIAL',
    pillLabel: 'Official Alerts',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: ShieldCheck
  },
  news: {
    label: 'NEWS',
    pillLabel: 'News',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Newspaper
  },
  youtube: {
    label: 'YOUTUBE',
    pillLabel: 'YouTube',
    badgeCls: 'bg-red-50 text-red-700 border-red-200',
    icon: YoutubeIconFallback
  },
  social: {
    label: 'SOCIAL',
    pillLabel: 'Social',
    badgeCls: 'bg-violet-50 text-violet-700 border-violet-200',
    icon: MessageCircle
  }
};

function YoutubeIconFallback({ className }: { className?: string }) {
  return <PlayCircle className={className} />;
}

const HAZARD_FILTERS: Array<'all' | MediaHazardType> = [
  'all',
  'cyclone',
  'landslide',
  'volcano',
  'earthquake',
  'avalanche'
];

const SOURCE_FILTERS: Array<'all' | MediaSourceType> = [
  'all',
  'official',
  'news',
  'youtube',
  'social'
];

export const MediaFeedView: React.FC<MediaFeedViewProps> = ({ onCountChange }) => {
  const [payload, setPayload] = useState<MediaFeedPayload | null>(() => getCachedMediaFeed());
  const [isLoading, setIsLoading] = useState<boolean>(() => !getCachedMediaFeed());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedHazard, setSelectedHazard] = useState<'all' | MediaHazardType>('all');
  const [selectedSource, setSelectedSource] = useState<'all' | MediaSourceType>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadFeed = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setIsRefreshing(true);
      } else if (!payload) {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetchMediaFeed({ limit: 200, forceRefresh });
        setPayload(res);
        onCountChange?.(res.items.length);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach Live Media & Social feed.';
        setErrorMessage(msg);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [onCountChange, payload]
  );

  useEffect(() => {
    loadFeed(false);
    const interval = setInterval(() => {
      loadFeed(false);
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (payload?.items) {
      onCountChange?.(payload.items.length);
    }
  }, [payload, onCountChange]);

  const allItems = useMemo(() => payload?.items || [], [payload]);

  const countsByHazard = useMemo(() => {
    if (payload?.counts_by_hazard) return payload.counts_by_hazard;
    const counts: Record<MediaHazardType, number> = {
      cyclone: 0,
      landslide: 0,
      volcano: 0,
      earthquake: 0,
      avalanche: 0
    };
    allItems.forEach((item) => {
      counts[item.hazard_type] = (counts[item.hazard_type] || 0) + 1;
    });
    return counts;
  }, [allItems, payload]);

  const countsBySource = useMemo(() => {
    if (payload?.counts_by_source) return payload.counts_by_source;
    const counts: Record<MediaSourceType, number> = {
      official: 0,
      news: 0,
      youtube: 0,
      social: 0
    };
    allItems.forEach((item) => {
      counts[item.source_type] = (counts[item.source_type] || 0) + 1;
    });
    return counts;
  }, [allItems, payload]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (selectedHazard !== 'all' && item.hazard_type !== selectedHazard) return false;
      if (selectedSource !== 'all' && item.source_type !== selectedSource) return false;
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.source_name} ${item.region} ${item.hazard_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, selectedHazard, selectedSource, searchQuery]);

  const newsAndYoutubeCount = (countsBySource.news || 0) + (countsBySource.youtube || 0);

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                <Radio className="w-3.5 h-3.5" />
                <span>Multi-Hazard Media & Social Stream</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>SACHET · GDACS · USGS · GVP · RSS · YouTube · Mastodon</span>
              </span>
              {payload?.last_synced_utc && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200">
                  <Clock className="w-3 h-3 text-slate-400" />
                  <span>Last synced: {payload.last_synced_utc}</span>
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              Global Hazard Media & Social Feed
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
              Live, deduplicated situational stream combining official CAP alerts, verified global & Indian newsrooms,
              YouTube video briefings, and public social reports across Cyclones, Landslides, Volcanoes, Earthquakes, and Avalanches.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => loadFeed(true)}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Syncing Feed...' : 'Refresh Feed'}</span>
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 flex items-center justify-between gap-3">
            <span>Live sync notice: {errorMessage}</span>
            {payload && <span className="font-mono text-[11px] shrink-0">Showing cached feed</span>}
          </div>
        )}
      </section>

      {/* Compact KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Updates
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
            {isLoading && !payload ? '—' : allItems.length.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Deduplicated across all 5 hazards
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Official Alerts
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {isLoading && !payload ? '—' : (countsBySource.official || 0).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            SACHET CAP · GDACS · USGS · GVP
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            News & YouTube
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#0284C7] tabular-nums">
            {isLoading && !payload ? '—' : newsAndYoutubeCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {(countsBySource.news || 0).toLocaleString()} news · {(countsBySource.youtube || 0).toLocaleString()} video briefs
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Social Posts
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-violet-700 tabular-nums">
            {isLoading && !payload ? '—' : (countsBySource.social || 0).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Public hazard hashtag streams
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)] space-y-3">
        {/* Row 1: Hazard Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
            Hazard:
          </span>
          {HAZARD_FILTERS.map((haz) => {
            const isSelected = selectedHazard === haz;
            const count = haz === 'all' ? allItems.length : countsByHazard[haz] || 0;
            if (haz === 'all') {
              return (
                <button
                  key="all-hazards"
                  type="button"
                  onClick={() => setSelectedHazard('all')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>All Hazards</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none ${
                      isSelected ? 'bg-sky-100 text-[#0284C7]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count.toLocaleString()}
                  </span>
                </button>
              );
            }
            const meta = HAZARD_META[haz];
            const Icon = meta.icon;
            return (
              <button
                key={haz}
                type="button"
                onClick={() => setSelectedHazard(haz)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  isSelected
                    ? meta.activePillCls
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{meta.pillLabel}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none ${
                    isSelected ? meta.activeCountCls : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>

        {/* Row 2: Source Pills + Search */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
              Source:
            </span>
            {SOURCE_FILTERS.map((src) => {
              const isSelected = selectedSource === src;
              const count = src === 'all' ? allItems.length : countsBySource[src] || 0;
              if (src === 'all') {
                return (
                  <button
                    key="all-sources"
                    type="button"
                    onClick={() => setSelectedSource('all')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>All Sources</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none ${
                        isSelected ? 'bg-sky-100 text-[#0284C7]' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {count.toLocaleString()}
                    </span>
                  </button>
                );
              }
              const meta = SOURCE_META[src];
              const Icon = meta.icon;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSelectedSource(src)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{meta.pillLabel}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none ${
                      isSelected ? 'bg-sky-100 text-[#0284C7]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search keyword, location, or outlet..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#0284C7] text-xs text-slate-800 placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Results Summary Bar */}
      <div className="flex items-center justify-between px-1 text-xs text-slate-500">
        <span>
          Showing <strong className="text-slate-800 tabular-nums">{filteredItems.length}</strong> of{' '}
          <strong className="text-slate-800 tabular-nums">{allItems.length}</strong> live updates
        </span>
        {(selectedHazard !== 'all' || selectedSource !== 'all' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setSelectedHazard('all');
              setSelectedSource('all');
              setSearchQuery('');
            }}
            className="text-[#0284C7] hover:text-[#0369A1] font-semibold cursor-pointer"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Card Grid */}
      {isLoading && allItems.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="bg-white border border-slate-200 rounded-2xl p-5 animate-pulse space-y-3"
            >
              <div className="flex gap-2">
                <div className="h-5 w-20 bg-slate-200 rounded-full" />
                <div className="h-5 w-16 bg-slate-100 rounded-full" />
              </div>
              <div className="h-4 w-5/6 bg-slate-200 rounded" />
              <div className="h-3 w-full bg-slate-100 rounded" />
              <div className="h-3 w-2/3 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Radio className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">No matching hazard updates found</p>
          <p className="text-xs text-slate-500">
            Try switching hazard or source filters, clearing your search query, or refreshing the live feed.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredItems.map((item: MediaFeedItem) => {
            const hazardMeta = HAZARD_META[item.hazard_type] || HAZARD_META.cyclone;
            const sourceMeta = SOURCE_META[item.source_type] || SOURCE_META.news;
            const HazardIcon = hazardMeta.icon;
            const SourceIcon = sourceMeta.icon;

            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)] hover:border-sky-300 hover:shadow-[0_10px_28px_-4px_rgba(2,132,199,0.10)] transition-all flex flex-col"
              >
                {item.thumbnail_url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative block aspect-video bg-slate-100 overflow-hidden group"
                  >
                    <img
                      src={item.thumbnail_url}
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    {item.source_type === 'youtube' && (
                      <div className="absolute inset-0 bg-slate-900/20 flex items-center justify-center">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/80 text-white text-[11px] font-bold shadow">
                          <PlayCircle className="w-4 h-4 text-red-400" />
                          <span>Watch Video Brief</span>
                        </span>
                      </div>
                    )}
                  </a>
                )}

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2.5">
                    {/* Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${hazardMeta.badgeCls}`}
                        >
                          <HazardIcon className="w-3 h-3" />
                          <span>{hazardMeta.label}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${sourceMeta.badgeCls}`}
                        >
                          <SourceIcon className="w-3 h-3" />
                          <span>{sourceMeta.label}</span>
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-50 text-slate-600 border border-slate-200">
                        <Globe className="w-2.5 h-2.5 text-slate-400" />
                        <span>{item.region}</span>
                      </span>
                    </div>

                    {/* Source & Timestamp */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700 truncate">{item.source_name}</span>
                      <span className="font-mono text-[10px] shrink-0">{item.published_display}</span>
                    </div>

                    {/* Headline */}
                    <h2 className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[#0284C7] transition-colors"
                      >
                        {item.title}
                      </a>
                    </h2>

                    {/* Summary */}
                    {item.summary && item.summary !== item.title && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                        {item.summary}
                      </p>
                    )}
                  </div>

                  {/* External Action Link */}
                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284C7] hover:text-[#0369A1] transition-colors"
                    >
                      <span>
                        {item.source_type === 'youtube'
                          ? 'Open on YouTube'
                          : item.source_type === 'official'
                          ? 'View Official Bulletin'
                          : item.source_type === 'social'
                          ? 'View Original Post'
                          : 'Read Full Story'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
