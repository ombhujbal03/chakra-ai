import React, { useState, useMemo, useEffect } from 'react';
import { CycloneData, AlertLevel } from '../types/cyclone';
import { DynamicStormMetrics } from '../hooks/useRealtimeStormMetrics';
import {
  AlertOctagon,
  ShieldAlert,
  Users,
  Waves,
  Search,
  CheckCircle2,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Anchor,
  Plane,
  Building,
  AlertTriangle,
  Radio,
  FileCheck,
  Shield,
  Clock
} from 'lucide-react';
import { computeHurrevacTiming, formatHoursMinutes } from '../utils/hurrevac';

import { UserRole } from '../types/auth';

interface DistrictRiskTableProps {
  storm: CycloneData;
  dynamicMetrics?: DynamicStormMetrics;
  userRole?: UserRole;
}

export const DistrictRiskTable: React.FC<DistrictRiskTableProps> = ({
  storm,
  dynamicMetrics,
  userRole = 'IMD_SCIENTIST'
}) => {
  const [selectedTier, setSelectedTier] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortField, setSortField] = useState<'gusts' | 'surge' | 'population'>('gusts');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [expandedDistrictId, setExpandedDistrictId] = useState<string | null>(
    storm.districtImpacts[0]?.id || null
  );

  useEffect(() => {
    setExpandedDistrictId(storm.districtImpacts[0]?.id || null);
    setSelectedTier('All');
    setSearchTerm('');
  }, [storm.id]);

  const regionLabel = storm.regionTypeLabel || 'District / State';
  const agencyLabel = storm.civilAgencyLabel || 'Civil Emergency Management';

  // Filter & Sort Logic
  const filteredDistricts = useMemo(() => {
    return (storm.districtImpacts || [])
      .filter((item) => {
        const matchesTier = selectedTier === 'All' || item.alertLevel === selectedTier;
        const matchesSearch =
          item.district.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.state.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.evacuationDirective.toLowerCase().includes(searchTerm.toLowerCase());
        return matchesTier && matchesSearch;
      })
      .sort((a, b) => {
        let valA = 0;
        let valB = 0;
        if (sortField === 'gusts') {
          valA = a.peakGustsKmh;
          valB = b.peakGustsKmh;
        } else if (sortField === 'surge') {
          valA = a.surgeMax;
          valB = b.surgeMax;
        } else if (sortField === 'population') {
          valA = a.populationM;
          valB = b.populationM;
        }
        return sortAsc ? valA - valB : valB - valA;
      });
  }, [storm.districtImpacts, selectedTier, searchTerm, sortField, sortAsc]);

  // Synchronized with Global State so Pop. at Risk & Surge never drift across tabs
  const syncedPopMillions = dynamicMetrics
    ? (dynamicMetrics.totalPopulationAtRisk / 1000000).toFixed(2)
    : (storm.districtImpacts || []).reduce((acc, curr) => acc + curr.populationM, 0).toFixed(2);

  const maxSurgeItem = useMemo(() => {
    if (!storm.districtImpacts || storm.districtImpacts.length === 0) return null;
    return [...storm.districtImpacts].sort((a, b) => b.surgeMax - a.surgeMax)[0];
  }, [storm.districtImpacts]);

  const redAlertCount = useMemo(() => {
    return (storm.districtImpacts || []).filter((d) => d.alertLevel === 'Red').length;
  }, [storm.districtImpacts]);

  const getAlertBadge = (level: AlertLevel) => {
    switch (level) {
      case 'Red':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-ping" />
            Red · Take Action
          </span>
        );
      case 'Orange':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
            Orange · Be Prepared
          </span>
        );
      case 'Yellow':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-50/70 text-amber-700 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Yellow · Be Updated
          </span>
        );
      case 'Green':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
            Green · No Action
          </span>
        );
    }
  };

  const toggleSort = (field: 'gusts' | 'surge' | 'population') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] flex flex-col space-y-4 text-slate-900">
      {/* Header & Impact Summary Cards */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              {regionLabel} Risk &amp; Civil Impact Forecast Matrix
            </h3>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
              {agencyLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Granular evacuation directives, peak surface gusts, and astronomical storm surge inundation levels
          </p>
        </div>

        {/* Aggregated Impact Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 flex items-center space-x-2 text-xs">
            <Users className="w-3.5 h-3.5 text-[#0284C7]" />
            <span className="text-slate-500">Pop. at Risk:</span>
            <span className="font-mono tabular-nums font-bold text-slate-900">{syncedPopMillions} M</span>
          </div>
          {maxSurgeItem && (
            <div className="bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200 flex items-center space-x-2 text-xs">
              <Waves className="w-3.5 h-3.5 text-rose-600" />
              <span className="text-rose-700">Peak Surge:</span>
              <span className="font-mono tabular-nums font-bold text-rose-800">
                {dynamicMetrics ? `+${dynamicMetrics.projectedSurgeMeters}m MSL` : maxSurgeItem.stormSurgeM} ({maxSurgeItem.district})
              </span>
            </div>
          )}
          <div className="bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200 flex items-center space-x-2 text-xs">
            <AlertOctagon className="w-3.5 h-3.5 text-rose-600" />
            <span className="text-rose-700">Red Alert Zones:</span>
            <span className="font-mono tabular-nums font-bold text-rose-800">{redAlertCount}</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
        {/* Alert Level Tabs */}
        <div className="flex items-center space-x-1 overflow-x-auto">
          {['All', 'Red', 'Orange', 'Yellow', 'Green'].map((tier) => (
            <button
              key={tier}
              onClick={() => setSelectedTier(tier)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                selectedTier === tier
                  ? 'bg-[#F0F9FF] text-[#0284C7] border-[#BAE6FD] font-bold'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white'
              }`}
            >
              {tier === 'All' ? `All ${regionLabel.split('/')[0].trim()}s` : `${tier} Alert`}
            </button>
          ))}
        </div>

        {/* Search Field */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={`Search ${regionLabel.toLowerCase()}...`}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-slate-200 text-slate-900 text-xs rounded-xl pl-8 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20 focus:border-[#0284C7] placeholder-slate-400"
          />
        </div>
      </div>

      {/* 
        Sticky First Column in Table:
        `sticky left-0 bg-white z-10` maintains visibility during horizontal scroll.
      */}
      <div className="w-full overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px] font-mono uppercase tracking-wider">
              <th className="py-3 px-3.5 sticky left-0 bg-white z-10 border-r border-slate-200 min-w-[150px] sm:min-w-[180px] text-slate-900 font-bold">
                {regionLabel}
              </th>
              <th className="py-3 px-3 min-w-[150px]">Warning Tier</th>
              <th 
                className="py-3 px-3 min-w-[130px] cursor-pointer hover:text-slate-900"
                onClick={() => toggleSort('gusts')}
              >
                <div className="flex items-center gap-1">
                  <span>Peak Gusts</span>
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </div>
              </th>
              <th 
                className="py-3 px-3 min-w-[130px] cursor-pointer hover:text-slate-900"
                onClick={() => toggleSort('surge')}
              >
                <div className="flex items-center gap-1">
                  <span>Storm Surge</span>
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </div>
              </th>
              <th className="py-3 px-3 min-w-[120px] cursor-pointer hover:text-slate-900"
                onClick={() => toggleSort('population')}
              >
                <div className="flex items-center gap-1">
                  <span>Population</span>
                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                </div>
              </th>
              <th className="py-3 px-3 min-w-[205px]">Latest Evac Start (HURREVAC)</th>
              <th className="py-3 px-3 min-w-[240px]">Evacuation Directive</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredDistricts.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  No zones match the selected criteria.
                </td>
              </tr>
            ) : (
              filteredDistricts.map((item) => {
              const isExpanded = expandedDistrictId === item.id;
              const canonicalIdx = Math.max(
                0,
                (storm.districtImpacts || []).findIndex((d) => d.id === item.id)
              );
              const hurrevac = computeHurrevacTiming(storm, item, canonicalIdx, dynamicMetrics);
              return (
                <React.Fragment key={item.id}>
                  <tr
                    onClick={() => setExpandedDistrictId(isExpanded ? null : item.id)}
                    className={`cursor-pointer transition-colors ${
                      isExpanded 
                        ? 'bg-[#F0F9FF] border-b border-[#BAE6FD]' 
                        : item.alertLevel === 'Red' 
                          ? 'bg-rose-50/35 hover:bg-rose-50/60' 
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    {/* Sticky First Column */}
                    <td className="py-3 px-3.5 sticky left-0 bg-white z-10 border-r border-slate-200 text-slate-900">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="font-bold flex items-center gap-1.5 text-sm">
                          <span>{item.district}</span>
                          {item.coastalZone && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-bold">
                              Coast
                            </span>
                          )}
                        </div>
                        <span className="p-1 rounded text-slate-400 hover:text-[#0284C7]">
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 text-[#0284C7]" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium flex items-center justify-between">
                        <span>{item.state}</span>
                        <span className="text-[10px] text-[#0284C7] hover:underline">
                          {isExpanded ? 'Hide blocks' : 'Block SOP'}
                        </span>
                      </div>
                    </td>

                    {/* Warning Tier */}
                    <td className="py-3 px-3">{getAlertBadge(item.alertLevel)}</td>

                    {/* Peak Gusts */}
                    <td className="py-3 px-3">
                      <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                        {item.peakGustsKmh} <span className="text-xs font-normal text-slate-500">km/h</span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                        ~{Math.round(item.peakGustsKmh * 0.539957)} kt
                      </div>
                    </td>

                    {/* Storm Surge */}
                    <td className="py-3 px-3">
                      <div className={`font-mono tabular-nums font-bold text-sm ${item.surgeMin >= 2.5 ? 'text-rose-700' : 'text-amber-700'}`}>
                        {item.stormSurgeM}
                      </div>
                      <div className="text-[10px] text-slate-500">Above astronomical tide</div>
                    </td>

                    {/* Population */}
                    <td className="py-3 px-3">
                      <div className="font-mono tabular-nums font-semibold text-slate-800">
                        {item.populationM.toFixed(2)} M
                      </div>
                      <div className="text-[10px] text-slate-500">Census baseline</div>
                    </td>

                    {/* HURREVAC Evacuation Start & Clearance Math */}
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono tabular-nums font-bold border ${
                          hurrevac.tier === 'SAFE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : hurrevac.tier === 'CRITICAL'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{hurrevac.countdownLabel}</span>
                      </span>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-1">
                        34kt Onset: {formatHoursMinutes(hurrevac.galeOnsetHours)} · Clear: {formatHoursMinutes(hurrevac.clearanceHoursNeeded)}
                      </div>
                    </td>

                    {/* Evacuation Directive */}
                    <td className="py-3 px-3 text-slate-700 leading-snug">
                      <span className="font-medium">{item.evacuationDirective}</span>
                    </td>
                  </tr>

                  {/* Expandable Granular Block-Level Detail Row */}
                  {isExpanded && (
                    <tr className="bg-slate-50 border-b border-[#BAE6FD]">
                      <td colSpan={7} className="p-4">
                        <div className="bg-white border border-[#BAE6FD] rounded-xl p-4 shadow-sm space-y-4">
                          {/* Structural Impact Risk Summary */}
                          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                            <Shield className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-mono text-[10px] font-bold uppercase text-amber-800 block">
                                Structural Impact Assessment
                              </span>
                              <span className="text-slate-800 font-medium">{item.structuralImpact}</span>
                            </div>
                          </div>
                          {/* Expanded Header */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                            <div className="flex items-center space-x-2">
                              <span className="p-1.5 rounded-lg bg-sky-100 text-sky-700">
                                <Radio className="w-4 h-4" />
                              </span>
                              <div>
                                <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                                  Granular Block-Level Action Directives: {item.district} District
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 font-bold">
                                    {item.alertLevel.toUpperCase()} ALERT SOP
                                  </span>
                                </h4>
                                <p className="text-xs text-slate-500">
                                  Sub-district administrative units, vulnerable coastal blocks, and critical infrastructure lifelines
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                                Staged NDRF/ODRAF Teams: <strong>{item.alertLevel === 'Red' ? '6 Battalions' : '2 Battalions'}</strong>
                              </span>
                            </div>
                          </div>

                          {/* Block Directives Grid */}
                          <div>
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 font-mono mb-2 flex items-center gap-1.5">
                              <Building className="w-3.5 h-3.5 text-sky-600" />
                              <span>Sub-District Block Evacuation Directives</span>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                              {(item.blockDirectives && item.blockDirectives.length > 0) ? (
                                item.blockDirectives.map((block, bIdx) => (
                                  <div 
                                    key={bIdx} 
                                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition-colors space-y-2"
                                  >
                                    <div className="flex items-start justify-between gap-1">
                                      <span className="font-bold text-xs text-slate-900 leading-tight">
                                        {block.name}
                                      </span>
                                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                                        block.priority.includes('Priority 1')
                                          ? 'bg-red-100 text-red-800 border-red-200'
                                          : 'bg-amber-100 text-amber-800 border-amber-200'
                                      }`}>
                                        {block.priority}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-xs text-red-700 font-semibold">
                                      <Waves className="w-3.5 h-3.5 shrink-0" />
                                      <span>{block.hazardMetric}</span>
                                    </div>
                                    <p className="text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200 font-medium">
                                      {block.action}
                                    </p>
                                  </div>
                                ))
                              ) : (
                                <>
                                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                                    <div className="flex items-start justify-between gap-1">
                                      <span className="font-bold text-xs text-slate-900">
                                        Coastal Inundation Sector
                                      </span>
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                        Priority 1
                                      </span>
                                    </div>
                                    <div className="text-xs text-red-700 font-semibold flex items-center gap-1">
                                      <Waves className="w-3.5 h-3.5" /> Surge: {item.stormSurgeM}
                                    </div>
                                    <p className="text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                                      Immediate evacuation of katcha settlements within 2.5 km of shoreline to multi-purpose cyclone shelters.
                                    </p>
                                  </div>
                                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                                    <div className="flex items-start justify-between gap-1">
                                      <span className="font-bold text-xs text-slate-900">
                                        Inland Gale Corridor
                                      </span>
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200">
                                        Priority 2
                                      </span>
                                    </div>
                                    <div className="text-xs text-amber-700 font-semibold flex items-center gap-1">
                                      <AlertTriangle className="w-3.5 h-3.5" /> Peak Gust: {item.peakGustsKmh} km/h
                                    </div>
                                    <p className="text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                                      Prune weak tree branches near overhead power lines; deploy quick response tree-clearing squads.
                                    </p>
                                  </div>
                                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                                    <div className="flex items-start justify-between gap-1">
                                      <span className="font-bold text-xs text-slate-900">
                                        Emergency Relief Hub
                                      </span>
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                        Standing
                                      </span>
                                    </div>
                                    <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                                      <FileCheck className="w-3.5 h-3.5" /> Supplies &amp; Generators
                                    </div>
                                    <p className="text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                                      Store 72 hours of clean drinking water, halogen searchlights, and mobile diesel power units at Block HQ.
                                    </p>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Critical Infrastructure Impact Section */}
                          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-700 font-mono mb-2 flex items-center gap-1.5">
                              <Anchor className="w-3.5 h-3.5 text-red-600" />
                              <span>Critical Infrastructure, Ports &amp; Aviation Impact</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {(item.criticalInfrastructure && item.criticalInfrastructure.length > 0) ? (
                                item.criticalInfrastructure.map((infra, iIdx) => (
                                  <div 
                                    key={iIdx}
                                    className="text-xs text-slate-800 bg-white p-2.5 rounded-lg border border-slate-200 font-medium flex items-center gap-2 shadow-xs"
                                  >
                                    <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                                    <span>{infra}</span>
                                  </div>
                                ))
                              ) : (
                                <>
                                  <div className="text-xs text-slate-800 bg-white p-2.5 rounded-lg border border-slate-200 font-medium flex items-center gap-2">
                                    <Plane className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                    <span>Regional Helipads &amp; Airstrips: Placed on emergency casualty evacuation readiness</span>
                                  </div>
                                  <div className="text-xs text-slate-800 bg-white p-2.5 rounded-lg border border-slate-200 font-medium flex items-center gap-2">
                                    <Anchor className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                    <span>Fishing Harbours &amp; Minor Jetties: Strict harbor master advisory active</span>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Notes on Hierarchy Resolution */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-slate-500 font-mono pt-1">
        <div className="flex items-center space-x-1 text-emerald-700 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>
            {storm.id === 'mahaveg'
              ? 'Verified Hierarchy: Puri (Landfall Core) Peak Gust 165 km/h & Surge 3.5–4.2 m'
              : `Active Storm Civil DSS: ${storm.name} (${storm.basinName})`}
          </span>
        </div>
        <div>
          Horizontal scroll enabled with sticky {regionLabel.split('/')[0].trim().toLowerCase()} column
        </div>
      </div>
    </div>
  );
};
