import React, { useState, useEffect } from 'react';
import { CycloneData } from '../types/cyclone';
import { DynamicStormMetrics, TrackVectorShift } from '../hooks/useRealtimeStormMetrics';
import { useChakraGlobal } from '../context/ChakraGlobalContext';
import { getRegionalPreset } from '../data/regionalPresets';
import {
  queryGeminiCopilot,
  getStoredGeminiKey,
  setStoredGeminiKey,
  clearStoredGeminiKey,
  getViteEnvGeminiKey,
  checkBackendGeminiStatus,
  CopilotStructuredResponse
} from '../services/geminiCopilot';
import {
  Bot,
  Send,
  Sparkles,
  Terminal,
  Radio,
  Users,
  Wind,
  RotateCcw,
  FileCode,
  CheckCircle2,
  Sliders,
  ArrowRight,
  KeyRound,
  Check,
  Trash2
} from 'lucide-react';

interface AgenticCommandPanelProps {
  storm: CycloneData;
  metrics: DynamicStormMetrics;
  vectorShift: TrackVectorShift;
  onApplyShift: (patch: Partial<TrackVectorShift>, reason: string) => void;
  onResetShift: () => void;
  onOpenDSS: () => void;
}

interface QuickChip {
  label: string;
  prompt: string;
}

interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  text: string;
  actionBadge?: string;
  capXmlSnippet?: string;
  sources?: string[];
  quickChips?: QuickChip[];
  metricsSnapshot?: {
    popAtRisk: string;
    peakGusts: string;
    surge: string;
  };
}

function formatCoord(lat: number, lng: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
  const lngStr = `${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lngStr}`;
}

export const AgenticCommandPanel: React.FC<AgenticCommandPanelProps> = ({
  storm,
  metrics,
  vectorShift,
  onApplyShift,
  onResetShift,
  onOpenDSS
}) => {
  const { shelters, rerouteShelterOverflow } = useChakraGlobal();
  const [query, setQuery] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const feedContainerRef = React.useRef<HTMLDivElement>(null);

  // In-app Gemini Key state (localStorage -> VITE_GEMINI_API_KEY -> FastAPI backend)
  const [storedKey, setStoredKeyState] = useState<string>(() => getStoredGeminiKey());
  const [keyDraft, setKeyDraft] = useState<string>(() => getStoredGeminiKey());
  const [isKeyDrawerOpen, setIsKeyDrawerOpen] = useState<boolean>(false);
  const [hasBackendGemini, setHasBackendGemini] = useState<boolean>(false);
  const [keySavedFlash, setKeySavedFlash] = useState<boolean>(false);

  const hasViteEnvKey = Boolean(getViteEnvGeminiKey());
  const isGeminiConnected = Boolean(storedKey) || hasViteEnvKey || hasBackendGemini;

  useEffect(() => {
    let mounted = true;
    checkBackendGeminiStatus().then((ok) => {
      if (mounted) setHasBackendGemini(ok);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const regionalPreset = getRegionalPreset(storm.basinId);
  const topRedSector =
    (storm.districtImpacts || []).find((d) => d.alertLevel === 'Red')?.district ||
    storm.districtImpacts?.[0]?.district ||
    'Primary Coastal Sector';
  const primaryCorridor = regionalPreset.corridors[0]?.corridorName || 'Primary Evacuation Corridor';

  const buildGreetingMessage = (): AgentMessage => {
    const curLat = storm.centreCoords.lat + (vectorShift.latDeltaDeg || 0);
    const curLng = storm.centreCoords.lng + (vectorShift.lngDeltaDeg || 0);
    return {
      id: `init-${storm.id}`,
      role: 'assistant',
      timestamp: new Date().toISOString().slice(11, 16) + ' UTC',
      text: `CHAKRA-AI Agentic Co-Pilot synced for ${storm.name} (${storm.categoryCode}) in ${storm.basinName} at ${formatCoord(curLat, curLng)}. Live sustained wind is ${metrics.peakSustainedWindKt} kt (gusts ${metrics.peakGustsKt} kt), with top Red-Alert sector: ${topRedSector}.`,
      actionBadge: `ACTIVE STORM · ${storm.rsmcName}`,
      sources: [`RSMC ${storm.rsmcName} Track`, `${topRedSector} Coastal Grid`, 'Gemini 2.5 Flash Co-Pilot'],
      quickChips: [
        {
          label: 'Shift Track +0.4°N',
          prompt: 'Shift projected track +0.4° North and recalculate exposure'
        },
        {
          label: 'Accelerate (-6h)',
          prompt: 'Accelerate landfall timeline by 6h with +15kt RI surge'
        },
        {
          label: 'Reroute Overflow Shelters',
          prompt: 'Reroute overflow evacuees from high-occupancy coastal shelters'
        },
        {
          label: 'Generate CAP XML',
          prompt: 'Generate OASIS CAP v1.2 XML broadcast alert'
        }
      ]
    };
  };

  const [messages, setMessages] = useState<AgentMessage[]>([buildGreetingMessage()]);

  useEffect(() => {
    setMessages([buildGreetingMessage()]);
    setQuery('');
  }, [storm.id]);

  useEffect(() => {
    if (feedContainerRef.current) {
      feedContainerRef.current.scrollTop = feedContainerRef.current.scrollHeight;
    }
  }, [messages, isProcessing]);

  const formatPop = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(2)}M (${(num / 100000).toFixed(1)} Lakh)`;
    if (num >= 100000) return `${(num / 100000).toFixed(2)} Lakh (${num.toLocaleString()})`;
    return num.toLocaleString();
  };

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyDraft.trim();
    setStoredGeminiKey(cleaned);
    setStoredKeyState(cleaned);
    setKeySavedFlash(true);
    setTimeout(() => {
      setKeySavedFlash(false);
      if (cleaned) setIsKeyDrawerOpen(false);
    }, 900);
  };

  const handleClearKey = () => {
    clearStoredGeminiKey();
    setStoredKeyState('');
    setKeyDraft('');
  };

  const executeAgentCommand = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed) return;

    const userMsg: AgentMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      timestamp: new Date().toISOString().slice(11, 16) + ' UTC',
      text: trimmed
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuery('');
    setIsProcessing(true);

    const res: CopilotStructuredResponse = await queryGeminiCopilot({
      query: trimmed,
      storm,
      metrics,
      vectorShift,
      shelters
    });

    let actionBadge =
      res.source === 'offline_fallback'
        ? `LOCAL FALLBACK · ${storm.name.toUpperCase()}`
        : `GEMINI 2.5 FLASH · ${res.action}`;

    let capXmlSnippet: string | undefined;
    let newPop = metrics.totalPopulationAtRisk;
    let newGust = metrics.peakGustsKt;
    let newSurge = metrics.projectedSurgeMeters;
    let extraNote = '';

    const curLat = storm.centreCoords.lat + (vectorShift.latDeltaDeg || 0);
    const curLng = storm.centreCoords.lng + (vectorShift.lngDeltaDeg || 0);

    if (res.action === 'SHIFT_TRACK') {
      const latDelta = Number(res.parameters.lat_delta_deg ?? 0.4);
      const lngDelta = Number(res.parameters.lng_delta_deg ?? 0.25);
      const windDelta = Number(res.parameters.intensity_delta_kt ?? 10);
      const nextLat = Number((vectorShift.latDeltaDeg + latDelta).toFixed(2));
      const nextLng = Number((vectorShift.lngDeltaDeg + lngDelta).toFixed(2));

      onApplyShift(
        {
          latDeltaDeg: nextLat,
          lngDeltaDeg: nextLng,
          intensityDeltaKt: vectorShift.intensityDeltaKt + windDelta
        },
        `Gemini Co-Pilot: ${storm.name} track shifted (${latDelta >= 0 ? '+' : ''}${latDelta}° lat)`
      );
      newPop = Math.round(metrics.totalPopulationAtRisk * 1.24);
      newGust = metrics.peakGustsKt + Math.round(windDelta * 1.25);
      newSurge = Number((metrics.projectedSurgeMeters + 0.7).toFixed(1));
      actionBadge = `SHIFT_TRACK APPLIED · ${storm.name.toUpperCase()}`;
    } else if (res.action === 'ACCELERATE_LANDFALL') {
      const timeDelta = Number(res.parameters.timeline_offset_hours ?? -6);
      const windDelta = Number(res.parameters.intensity_delta_kt ?? 15);
      onApplyShift(
        {
          timelineOffsetHours: vectorShift.timelineOffsetHours + timeDelta,
          intensityDeltaKt: vectorShift.intensityDeltaKt + windDelta
        },
        `Gemini Co-Pilot: ${storm.name} landfall shifted (${timeDelta}h)`
      );
      newPop = Math.round(metrics.totalPopulationAtRisk * 1.32);
      newGust = metrics.peakGustsKt + Math.round(windDelta * 1.25);
      newSurge = Number((metrics.projectedSurgeMeters + 0.9).toFixed(1));
      actionBadge = `ACCELERATE_LANDFALL (${timeDelta}H) · ${topRedSector.toUpperCase()}`;
    } else if (res.action === 'REROUTE_SHELTERS') {
      const candidate =
        shelters.find((s) => s.id === res.parameters.shelter_id && !s.isRerouted) ||
        shelters.find((s) => !s.isRerouted && s.id !== 'MCS-103') ||
        shelters[0];
      if (candidate) {
        const transferRes = rerouteShelterOverflow(candidate.id);
        if (transferRes) {
          extraNote = ` Rerouted ${transferRes.transferred.toLocaleString()} evacuees from ${candidate.name} → ${transferRes.targetName}.`;
        }
      }
      actionBadge = `REROUTE_SHELTERS · ${topRedSector.toUpperCase()}`;
    } else if (res.action === 'GENERATE_CAP_XML') {
      actionBadge = 'OASIS CAP v1.2 XML · GEMINI SYNTHESIS';
      capXmlSnippet = `<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>CHAKRA-${storm.id.toUpperCase()}-${Date.now()}</identifier>
  <sender>${storm.basinId === 'nio' ? 'ops-command@imd.gov.in' : 'rsmc-alert@wmo.int'}</sender>
  <status>Actual</status>
  <msgType>Alert</msgType>
  <scope>Public</scope>
  <info>
    <category>Met</category>
    <event>${storm.name} - Red Warning Evacuation Directive (${topRedSector})</event>
    <urgency>Immediate</urgency>
    <severity>Extreme</severity>
    <certainty>Observed</certainty>
    <areaDesc>${(storm.districtImpacts || []).slice(0, 3).map((d) => d.district).join(', ') || topRedSector}</areaDesc>
    <circle>${curLat.toFixed(2)},${curLng.toFixed(2)},280.0</circle>
    <Parameter><valueName>PopulationAtRisk</valueName><value>${metrics.totalPopulationAtRisk}</value></Parameter>
    <Parameter><valueName>PeakGustKt</valueName><value>${metrics.peakGustsKt}</value></Parameter>
    <Parameter><valueName>ProjectedSurgeM</valueName><value>${metrics.projectedSurgeMeters}m</value></Parameter>
  </info>
</alert>`;
    }

    const isGreetingReply =
      res.action === 'NONE' &&
      /^(hi|hello|hey|help|status|summary)/i.test(trimmed);

    const finalReplyText = `${res.reply}${extraNote}${
      res.errorNote ? ` (Note: ${res.errorNote})` : ''
    }`;

    const aiMsg: AgentMessage = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      timestamp: new Date().toISOString().slice(11, 16) + ' UTC',
      text: finalReplyText,
      actionBadge,
      capXmlSnippet,
      quickChips: isGreetingReply
        ? [
            {
              label: 'Shift Track +0.4°N',
              prompt: 'Shift projected track +0.4° North and recalculate exposure'
            },
            {
              label: 'Accelerate (-6h)',
              prompt: 'Accelerate landfall timeline by 6h with +15kt RI surge'
            },
            {
              label: 'Reroute Shelters',
              prompt: 'Reroute overflow evacuees from full coastal shelters'
            },
            {
              label: 'Generate CAP XML',
              prompt: 'Generate OASIS CAP v1.2 XML broadcast alert'
            }
          ]
        : undefined,
      sources: [
        res.source === 'offline_fallback' ? 'Local Storm Physics Engine' : `Google ${res.model} (${res.source})`,
        `RSMC ${storm.rsmcName} Telemetry`,
        `${topRedSector} (${primaryCorridor})`
      ],
      metricsSnapshot:
        res.action === 'SHIFT_TRACK' || res.action === 'ACCELERATE_LANDFALL'
          ? {
              popAtRisk: formatPop(newPop),
              peakGusts: `${newGust} kt (${Math.round(newGust * 1.852)} km/h)`,
              surge: `${newSurge}m MSL`
            }
          : undefined
    };

    setMessages((prev) => [...prev, aiMsg]);
    setIsProcessing(false);
  };

  const quickCommands: QuickChip[] = [
    {
      label: 'Shift Track +0.4°N & Recalculate',
      prompt: 'Shift projected track +0.4° North and recalculate total population at risk and peak gusts'
    },
    {
      label: 'Accelerate Landfall -6h',
      prompt: 'Simulate timeline shift: accelerate landfall by 6h with +15kt rapid intensification'
    },
    {
      label: 'Reroute Overflow Shelters',
      prompt: 'Reroute shelter overflow to inland nodal relief complex'
    },
    {
      label: 'Synthesize CAP v1.2 XML',
      prompt: 'Generate OASIS CAP v1.2 XML emergency cell broadcast for red alert coastal sectors'
    }
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] overflow-hidden">
      {/* Top Command Header */}
      <div className="bg-slate-50 border-b border-slate-200 text-slate-900 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-[#0284C7]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                AGENTIC AI CO-PILOT (GEMINI 2.5 FLASH)
              </h3>
              {isGeminiConnected ? (
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Gemini 2.5 Flash Connected</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsKeyDrawerOpen(true)}
                  className="px-2 py-0.5 text-[10px] font-mono font-bold rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                >
                  Add Gemini Key (Local Mode)
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Active System: <strong>{storm.name}</strong> ({storm.basinName}) · Track shifts, HURREVAC, shelter rerouting &amp; CAP v1.2
            </p>
          </div>
        </div>

        {/* Interactive Controls + Collapsible Gemini Key Pill */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsKeyDrawerOpen((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isKeyDrawerOpen
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : isGeminiConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
            title="Configure Gemini API key in browser localStorage"
          >
            <KeyRound className="w-3 h-3" />
            <span>Gemini Key</span>
          </button>

          <button
            onClick={() =>
              onApplyShift(
                { latDeltaDeg: Number((vectorShift.latDeltaDeg + 0.25).toFixed(2)), intensityDeltaKt: vectorShift.intensityDeltaKt + 8 },
                'Manual Vector Nudge: +0.25°N Lat & +8 kt Gusts'
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] text-[11px] font-mono font-semibold flex items-center gap-1 transition-all cursor-pointer"
          >
            <Sliders className="w-3 h-3" />
            <span>Nudge Track +0.25°N</span>
          </button>
          <button
            onClick={() =>
              onApplyShift(
                { timelineOffsetHours: vectorShift.timelineOffsetHours - 3 },
                'Timeline Accelerated by -3 Hours'
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-mono font-semibold transition-all cursor-pointer"
          >
            <span>Timeline -3h</span>
          </button>
          {(vectorShift.latDeltaDeg !== 0 || vectorShift.timelineOffsetHours !== 0 || vectorShift.intensityDeltaKt !== 0) && (
            <button
              onClick={onResetShift}
              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-mono font-semibold flex items-center gap-1 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Vector</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible In-App Gemini API Key Password Bar */}
      {isKeyDrawerOpen && (
        <form
          onSubmit={handleSaveKey}
          className="bg-[#F0F9FF]/70 border-b border-[#BAE6FD] px-5 py-3 flex flex-wrap items-center gap-2.5 text-xs"
        >
          <div className="flex items-center gap-1.5 text-[#0284C7] font-bold shrink-0">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Browser Gemini Key:</span>
          </div>
          <input
            type="password"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            placeholder="Paste Google Gemini API key (stored in localStorage only)"
            autoComplete="off"
            className="flex-1 min-w-[200px] text-xs font-mono bg-white border border-[#BAE6FD] rounded-xl px-3 py-1.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{keySavedFlash ? 'Saved!' : 'Save Key'}</span>
          </button>
          {storedKey && (
            <button
              type="button"
              onClick={handleClearKey}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-xs flex items-center gap-1 cursor-pointer transition-colors"
              title="Remove stored Gemini API key"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </form>
      )}

      {/* Live Streamed State Bar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-rose-600" />
            <span className="text-slate-500 font-medium">Dynamic Pop. at Risk:</span>
            <span className="font-mono tabular-nums font-black text-slate-900">{formatPop(metrics.totalPopulationAtRisk)}</span>
            {metrics.populationDeltaPercent !== 0 && (
              <span className={`text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded border ${metrics.populationDeltaPercent > 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                {metrics.populationDeltaPercent > 0 ? `+${metrics.populationDeltaPercent}%` : `${metrics.populationDeltaPercent}%`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-[#0284C7]" />
            <span className="text-slate-500 font-medium">Streamed Peak Gusts:</span>
            <span className="font-mono tabular-nums font-black text-[#0284C7]">{metrics.peakGustsKt} kt ({metrics.peakGustsKmh} km/h)</span>
          </div>
        </div>
        <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5">
          <Radio className="w-3 h-3 text-emerald-600 animate-pulse" />
          <span>State Trigger: {metrics.lastRecalculationReason}</span>
        </div>
      </div>

      {/* Preset Tactical Prompts */}
      <div className="px-4 py-2.5 bg-white border-b border-slate-100 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[#0284C7]" /> Tactical Presets:
        </span>
        {quickCommands.map((cmd, idx) => (
          <button
            key={idx}
            onClick={() => executeAgentCommand(cmd.prompt)}
            className="text-xs px-3 py-1 rounded-full bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] font-semibold transition-all cursor-pointer flex items-center gap-1"
          >
            <span>{cmd.label}</span>
            <ArrowRight className="w-3 h-3 text-[#0284C7]" />
          </button>
        ))}
      </div>

      {/* Conversation History Feed */}
      <div ref={feedContainerRef} className="p-4 max-h-80 overflow-y-auto space-y-3 bg-[#F8FAFC]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-3xl rounded-xl p-3.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#0284C7] text-white font-medium shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-800 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.04)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className={`font-mono text-[10px] font-bold uppercase ${m.role === 'user' ? 'text-sky-100' : 'text-[#0284C7]'}`}>
                  {m.role === 'user' ? 'Duty Meteorologist' : 'CHAKRA-AI Gemini Co-Pilot'} · {m.timestamp}
                </span>
                {m.actionBadge && (
                  <span className="px-2 py-0.5 rounded bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD] font-mono text-[10px] font-bold">
                    {m.actionBadge}
                  </span>
                )}
              </div>

              <p>{m.text}</p>

              {/* Clickable Action Chips */}
              {m.quickChips && m.quickChips.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {m.quickChips.map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => executeAgentCommand(chip.prompt)}
                      className="px-2.5 py-1 rounded-full bg-[#F0F9FF] hover:bg-sky-100 text-[#0284C7] border border-[#BAE6FD] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>{chip.label}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}

              {/* Dynamic Metrics Snapshot Pill */}
              {m.metricsSnapshot && (
                <div className="mt-2.5 grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200 font-mono tabular-nums text-[11px]">
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase">Updated Pop. at Risk</span>
                    <strong className="text-rose-700">{m.metricsSnapshot.popAtRisk}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase">Recalculated Peak Gust</span>
                    <strong className="text-[#0284C7]">{m.metricsSnapshot.peakGusts}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px] uppercase">Peak Storm Surge</span>
                    <strong className="text-amber-700">{m.metricsSnapshot.surge}</strong>
                  </div>
                </div>
              )}

              {/* CAP XML Preview */}
              {m.capXmlSnippet && (
                <div className="mt-2.5 bg-slate-50 border border-slate-200 text-slate-800 p-3 rounded-lg font-mono text-[10px] relative">
                  <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-200 text-slate-500">
                    <span className="flex items-center gap-1 font-bold text-slate-700">
                      <FileCode className="w-3.5 h-3.5 text-[#0284C7]" /> CAP v1.2 Broadcast Packet
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(m.capXmlSnippet!);
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId(null), 2000);
                        }}
                        className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[10px] cursor-pointer"
                      >
                        {copiedId === m.id ? 'Copied XML' : 'Copy XML'}
                      </button>
                      <button
                        onClick={onOpenDSS}
                        className="px-2 py-0.5 rounded bg-[#0284C7] hover:bg-sky-700 text-white font-semibold text-[10px] cursor-pointer"
                      >
                        Open Full DSS Modal
                      </button>
                    </div>
                  </div>
                  <pre className="leading-relaxed whitespace-pre-wrap break-all">{m.capXmlSnippet}</pre>
                </div>
              )}

              {m.sources && (
                <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 font-mono">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>Grounded Sources:</span>
                  {m.sources.map((s, i) => (
                    <span key={i} className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {isProcessing && (
          <div className="text-xs font-mono text-[#0284C7] flex items-center gap-2 px-2">
            <Terminal className="w-3.5 h-3.5 animate-spin" />
            <span>Querying Gemini 2.5 Flash for {storm.name}...</span>
          </div>
        )}
      </div>

      {/* Command Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          executeAgentCommand(query);
        }}
        className="p-3 pb-6 bg-white border-t border-slate-200 flex items-center gap-2"
      >
        <Terminal className="w-4 h-4 text-slate-400 ml-1" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Ask Agentic Co-Pilot about ${storm.name} (e.g., 'hello', 'Shift track +0.4°N', or 'Generate CAP XML')...`}
          className="flex-1 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20 focus:border-[#0284C7]"
        />
        <button
          type="submit"
          disabled={isProcessing}
          className="px-4 py-2.5 rounded-xl bg-[#0284C7] hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Execute</span>
        </button>
      </form>
    </div>
  );
};
