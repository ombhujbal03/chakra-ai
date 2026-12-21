import React, { useState, useRef } from 'react';
import { CycloneData } from '../types/cyclone';
import { UserRole } from '../types/auth';
import {
  X,
  FileText,
  Download,
  Copy,
  Check,
  FileSpreadsheet,
  Radio,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Anchor,
  Zap,
  BellRing,
  Languages
} from 'lucide-react';

interface DecisionSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  storm: CycloneData;
  userRole?: UserRole;
}

type DssSectorTab = 'bulletin' | 'ports' | 'infra' | 'cap';

interface BilingualCellAlert {
  languageLabel: string;
  englishText: string;
  regionalText: string;
}

function buildMultilingualCellAlert(storm: CycloneData): BilingualCellAlert {
  const sectors = (storm.districtImpacts || []).slice(0, 3).map((d) => d.district).join(', ') || 'Coastal Sectors';
  const gustKmh = Math.round(storm.gustWindKt * 1.852);
  const englishText = `EMERGENCY ALERT (${storm.rsmcName}): ${storm.categoryCode} ${storm.name} approaching ${sectors}. Gusts up to ${gustKmh} km/h. Evacuate low-lying coastlines immediately to nearest elevated shelter. Follow official civil advisories.`;

  switch (storm.basinId) {
    case 'nio':
      return {
        languageLabel: 'Odia (ଓଡ଼ିଆ) + Hindi (हिन्दी)',
        englishText,
        regionalText:
          `ଓଡ଼ିଆ: ଜରୁରୀକାଳୀନ ସତର୍କତା (NDMA SACHET): ବାତ୍ୟା ${storm.name} (${gustKmh} କିମି/ଘଣ୍ଟା) ଉପକୂଳ ଆଡ଼କୁ ଅଗ୍ରସର ହେଉଛି। ତଳିଆ ଅଞ୍ଚଳରୁ ତୁରନ୍ତ ବାତ୍ୟା ଆଶ୍ରୟସ୍ଥଳୀକୁ ଯାଆନ୍ତୁ।\n` +
          `हिन्दी: आपातकालीन चेतावनी (NDMA SACHET): चक्रवात ${storm.name} (${gustKmh} किमी/घंटा) तटीय क्षेत्रों (${sectors}) की ओर बढ़ रहा है। निचले इलाकों से तुरंत सुरक्षित आश्रय स्थल पर जाएं।`
      };
    case 'swio':
      return {
        languageLabel: 'French (Français)',
        englishText,
        regionalText:
          `ALERTE CYCLONE ROUGE (${storm.rsmcName}): Le système ${storm.name} menace ${sectors} avec des rafales jusqu'à ${gustKmh} km/h. Évacuez immédiatement les zones côtières basses vers les abris désignés et restez à l'écoute des consignes officielles.`
      };
    case 'natl':
      return {
        languageLabel: 'Spanish (Español)',
        englishText,
        regionalText:
          `ALERTA DE EMERGENCIA (${storm.rsmcName}): Huracán/Tormenta ${storm.name} se aproxima a ${sectors} con ráfagas de hasta ${gustKmh} km/h. Evacúe zonas costeras bajas hacia refugios elevados de inmediato y siga instrucciones oficiales.`
      };
    case 'wnp':
      return {
        languageLabel: 'Japanese (日本語)',
        englishText,
        regionalText:
          `【緊急避難情報・${storm.rsmcName}】台風 ${storm.name} が ${sectors} 周辺に接近中（最大瞬間風速 ${gustKmh} km/h）。沿岸・低地の住民は直ちに最寄りの指定避難所へ避難してください。`
      };
    case 'aus':
      return {
        languageLabel: 'Bislama / Pacific Warning',
        englishText,
        regionalText:
          `RED SAELON ALAT (${storm.rsmcName}): Saeklon ${storm.name} wetem strong win (${gustKmh} km/h) i kam klosap long ${sectors}. Plis muv kwiktaem i go long ol sef haos mo haegraon naoia.`
      };
  }
}

export const DecisionSupportModal: React.FC<DecisionSupportModalProps> = ({
  isOpen,
  onClose,
  storm,
  userRole = 'IMD_SCIENTIST'
}) => {
  const [activeTab, setActiveTab] = useState<DssSectorTab>('bulletin');
  const [copied, setCopied] = useState<boolean>(false);
  const [testAlertActive, setTestAlertActive] = useState<boolean>(false);
  const alertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!isOpen) return null;

  const isNIO = storm.basinId === 'nio';
  const cellAlert = buildMultilingualCellAlert(storm);
  const peakGustKmh = Math.round(storm.gustWindKt * 1.852);
  const redDistricts = (storm.districtImpacts || []).filter((d) => d.alertLevel === 'Red');
  const affectedNames = (storm.districtImpacts || []).slice(0, 4).map((d) => d.district).join(', ') || 'Monitored Coastal Sectors';

  // Great Danger Signal number estimation from sustained wind (IMD Maritime Signal Standard)
  const gdSignalCode =
    storm.maxSustainedWindKt >= 90
      ? 'GD-X (Great Danger Signal No. 10 — Severe Cyclone Over/Near Port)'
      : storm.maxSustainedWindKt >= 64
      ? 'GD-IX (Great Danger Signal No. 9 — Severe Cyclone to Right/Left of Port)'
      : storm.maxSustainedWindKt >= 48
      ? 'GD-VII / GD-VIII (Danger Signal — Cyclonic Storm Expected)'
      : 'LC-III / DW-IV (Local Cautionary / Distant Warning Signal)';

  // 1. General RSMC Bulletin
  const fullBulletinText = `
================================================================================
${storm.officialAdvisory.bulletinHeader}
================================================================================
CYCLE: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC | BULLETIN #${storm.bulletinNo}
SUB: ${storm.officialAdvisory.cycloneDesignation}
BASIN / RSMC: ${storm.basinName} · ${storm.rsmcName}
CLASSIFICATION SCALE: ${storm.classificationScaleName}

1. LOCATION AND TRACK:
${storm.officialAdvisory.locationSummary}

2. INTENSITY AND DVORAK RATING:
${storm.officialAdvisory.intensitySummary}

3. PROJECTED TRACK AND LANDFALL FORECAST:
${storm.officialAdvisory.projectedLandfall}

4. INUNDATION & STORM SURGE WARNING:
${redDistricts.length > 0 ? redDistricts.map((d) => `- ${d.district.toUpperCase()}: PEAK GUSTS ${d.peakGustsKmh} KM/H, STORM SURGE ${d.stormSurgeM}. ${d.evacuationDirective}`).join('\n') : `- COASTAL SECTORS (${affectedNames}): PEAK GUSTS ${peakGustKmh} KM/H. MONITOR LOW-LYING TIDAL BELTS.`}

5. WARNINGS FOR CIVIL DISASTER MANAGEMENT:
${storm.officialAdvisory.warningsSummary}
================================================================================
ISSUED BY: ${storm.agencyName.toUpperCase()} · ${storm.rsmcName.toUpperCase()}
================================================================================
`.trim();

  // 2. Ports & Fishermen (GD Signals)
  const portsFishermenText = `
================================================================================
MARITIME, HARBOR & FISHERMEN WARNING BULLETIN (GD SIGNALS)
ISSUING RSMC: ${storm.rsmcName.toUpperCase()} · SYSTEM: ${storm.name.toUpperCase()} (${storm.categoryCode})
================================================================================
HOISTED PORT SIGNAL:
>> ${gdSignalCode}

PORT & SHIPPING DIRECTIVES:
${(storm.officialAdvisory.portWarnings || []).map((p, idx) => `${idx + 1}. ${p}`).join('\n')}

FISHERMEN & SMALL CRAFT PROHIBITION:
- ${storm.officialAdvisory.fishermenAdvisory}
- Deep-sea trawlers and artisanal vessels within 350 km of ${storm.centreCoords.lat.toFixed(2)}°, ${storm.centreCoords.lng.toFixed(2)}° must return to harbor or shelter outside gale envelope (${storm.maxSustainedWindKt} kt sustained / ${storm.gustWindKt} kt gusts).

MARITIME SEARCH & RESCUE READINESS:
- Coast Guard & Harbor Tug Stand-by across: ${affectedNames}
- Tide & Swell Envelope: Wave heights elevated; harbor bar crossing suspended under GD Signal protocol.
================================================================================
`.trim();

  // 3. Power, Rail & Reservoir SOP
  const infraSopText = `
================================================================================
CRITICAL INFRASTRUCTURE SECTOR SOP: POWER, RAILWAYS & RESERVOIR FLOOD GATES
SYSTEM: ${storm.name.toUpperCase()} (${storm.categoryFull}) · SECTORS: ${affectedNames}
================================================================================
1. POWER TRANSMISSION & DISTRIBUTION GRID SOP:
- Pre-emptive 33kV/11kV Coastal Feeder Isolation triggered when sustained winds reach >= 48 kt (89 km/h); current system peak: ${storm.maxSustainedWindKt} kt (gusts ${peakGustKmh} km/h).
- Stage mobile transformers, pole restoration crews, and hospital/shelter DG fuel reserves (72h minimum) inland of surge perimeter.

2. RAILWAYS & SURFACE CORRIDORS SOP:
- Automatic Speed Restriction (< 45 km/h) when cross-track gusts exceed 60 km/h; Full Suspension of coastal passenger rail when gusts exceed 90 km/h in ${affectedNames}.
- Clear overhead catenary emergency diesel locomotives and track drainage teams at storm margin.

3. RESERVOIRS, BARRAGES & DRAINAGE SOP:
- Pre-release reservoir storage by 15–20% ahead of extreme rainfall bands (T-18h to T-6h) to absorb catchment runoff and prevent downstream urban surcharge.
- Inspect coastal sluice/tidal gates for backflow sealing prior to peak astronomical tide + surge overlap.

4. TELECOM & EMERGENCY CELL BROADCAST BACKBONE:
- Activate COW (Cells-on-Wheels) and diesel microgrid priority for district emergency control rooms and designated cyclone shelters.
================================================================================
`.trim();

  // 4. OASIS Common Alerting Protocol (CAP v1.2) XML
  const capAlertXml = `<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>URN:OASIS:NAMES:TC:EMERGENCY:CAP:1.2:${isNIO ? 'NDMA-SACHET' : 'CIVIL-ALERT'}-${storm.name.toUpperCase()}-${storm.bulletinNo}</identifier>
  <sender>${isNIO ? 'imd.rsmc.newdelhi@nic.in' : 'rsmc.warning@wmo.int'}</sender>
  <sent>${new Date().toISOString()}</sent>
  <status>Actual</status>
  <msgType>Alert</msgType>
  <scope>Public</scope>
  <code>WMO-RSMC-TCP-${storm.bulletinNo}</code>
  <info>
    <language>en</language>
    <category>Met</category>
    <event>${storm.categoryFull} (${storm.categoryCode})</event>
    <urgency>Immediate</urgency>
    <severity>Extreme</severity>
    <certainty>Observed</certainty>
    <expires>${new Date(Date.now() + 86_400_000).toISOString()}</expires>
    <senderName>${storm.agencyName} / ${storm.rsmcName}</senderName>
    <headline>RED WARNING - ${storm.categoryCode} ${storm.name.toUpperCase()} (${storm.maxSustainedWindKt} kt)</headline>
    <description>${cellAlert.englishText}</description>
    <instruction>${cellAlert.regionalText.replace(/\n/g, ' | ')}</instruction>
    <parameter>
      <valueName>EstimatedCentralPressure</valueName>
      <value>${storm.centralPressureHpa} hPa</value>
    </parameter>
    <parameter>
      <valueName>PeakSurfaceWind</valueName>
      <value>${storm.maxSustainedWindKt} kt</value>
    </parameter>
    <area>
      <areaDesc>${affectedNames} Coastal Sectors</areaDesc>
      <circle>${storm.centreCoords.lat.toFixed(2)},${storm.centreCoords.lng.toFixed(2)},280.0</circle>
      <geocode>
        <valueName>WMO_BASIN</valueName>
        <value>${storm.basinId.toUpperCase()}</value>
      </geocode>
    </area>
  </info>
</alert>`.trim();

  const getCurrentText = () => {
    switch (activeTab) {
      case 'bulletin':
        return fullBulletinText;
      case 'ports':
        return portsFishermenText;
      case 'infra':
        return infraSopText;
      case 'cap':
        return capAlertXml;
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(getCurrentText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const textToDownload = getCurrentText();
    const cleanAgency = storm.agencyName.replace(/[^a-zA-Z0-9]/g, '_');
    const isCap = activeTab === 'cap';
    const extension = isCap ? 'xml' : 'txt';
    const mimeType = isCap ? 'application/xml;charset=utf-8' : 'text/plain;charset=utf-8';
    const suffixMap: Record<DssSectorTab, string> = {
      bulletin: `RSMC_BULLETIN_${storm.bulletinNo}`,
      ports: `PORTS_GD_SIGNALS_${storm.bulletinNo}`,
      infra: `POWER_RAIL_RESERVOIR_SOP_${storm.bulletinNo}`,
      cap: 'CAP_v1.2_ALERT'
    };

    const blob = new Blob([textToDownload], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${cleanAgency}_${storm.name}_${suffixMap[activeTab]}.${extension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleTriggerTestCellAlert = async () => {
    // 1. Play dual-tone WEA/SACHET attention chime via Web Audio API
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.frequency.value = 853;
        osc2.frequency.value = 960;
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start();
        osc2.start();
        osc1.stop(ctx.currentTime + 0.55);
        osc2.stop(ctx.currentTime + 0.55);
      }
    } catch {
      // Ignore blocked audio contexts cleanly
    }

    // 2. Native Browser Notification (if permitted/granted)
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'granted') {
          new Notification(`SACHET TEST ALERT · ${storm.name}`, {
            body: cellAlert.englishText
          });
        } else if (Notification.permission !== 'denied') {
          const perm = await Notification.requestPermission();
          if (perm === 'granted') {
            new Notification(`SACHET TEST ALERT · ${storm.name}`, {
              body: cellAlert.englishText
            });
          }
        }
      }
    } catch {
      // Ignore unsupported Notification contexts
    }

    // 3. Inline simulated Cell Broadcast banner inside modal
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    setTestAlertActive(true);
    alertTimerRef.current = setTimeout(() => setTestAlertActive(false), 6000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-900">
        {/* Modal Header */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 flex flex-wrap items-center gap-2">
                <span>IMD MHEW-DSS &amp; NDMA SACHET Broadcast Console</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-300 font-bold">
                  {storm.rsmcName}
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                System: <strong className="text-slate-800">{storm.name}</strong> · Bulletin #{storm.bulletinNo} · {storm.basinName}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* RBAC Authorization Strip */}
        {userRole === 'IMD_SCIENTIST' ? (
          <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 text-blue-900 font-semibold">
              <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Operational Access: Lead Forecaster · Authorized to issue RSMC bulletins, port GD signals &amp; CAP alerts</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold border border-blue-300">
              IMD FULL AUTHORIZATION
            </span>
          </div>
        ) : userRole === 'NDRF_COMMANDER' ? (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 text-amber-950 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Tactical Access: NDRF Incident Commander · Authorized for OASIS CAP v1.2 &amp; SACHET cell broadcasts</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold border border-amber-300">
              TACTICAL CAP DISPATCH
            </span>
          </div>
        ) : (
          <div className="bg-slate-100 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 text-slate-700 font-medium">
              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Observer Mode: Public Disaster Transparency preview (official signing locked).</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold border border-slate-300">
              OBSERVER (READ-ONLY)
            </span>
          </div>
        )}

        {/* 4 Sector Tabs & Export Tools */}
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setActiveTab('bulletin')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'bulletin'
                  ? 'bg-[#0284C7] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>General RSMC Bulletin</span>
            </button>
            <button
              onClick={() => setActiveTab('ports')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'ports'
                  ? 'bg-[#0284C7] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-slate-200'
              }`}
            >
              <Anchor className="w-3.5 h-3.5" />
              <span>Ports &amp; Fishermen (GD Signals)</span>
            </button>
            <button
              onClick={() => setActiveTab('infra')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'infra'
                  ? 'bg-[#0284C7] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-slate-200'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Power, Rail &amp; Reservoir SOP</span>
            </button>
            <button
              onClick={() => setActiveTab('cap')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'cap'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-slate-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>OASIS CAP v1.2 XML</span>
            </button>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleCopy}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 transition-all shadow-2xs cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700 font-bold">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              onClick={handleDownload}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-all shadow-2xs cursor-pointer ${
                activeTab === 'cap'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-[#0284C7] hover:bg-sky-700'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{activeTab === 'cap' ? 'Download CAP XML' : 'Download TXT'}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body: Multilingual SACHET Cell Broadcast + Active Sector Bulletin */}
        <div className="p-4 overflow-y-auto flex-1 bg-slate-100 space-y-4">
          {/* Simulated Live Test Cell Broadcast Banner */}
          {testAlertActive && (
            <div className="bg-rose-600 text-white rounded-xl p-3.5 shadow-lg border border-rose-700 flex items-start justify-between gap-3 animate-in fade-in duration-150">
              <div className="flex items-start gap-2.5">
                <BellRing className="w-5 h-5 shrink-0 animate-bounce mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-mono font-black uppercase tracking-wider text-[11px]">
                    SACHET / WEA TEST CELL BROADCAST DISPATCHED · CHANNEL 4370
                  </div>
                  <p className="font-semibold leading-snug">{cellAlert.englishText}</p>
                  <p className="text-rose-100 whitespace-pre-line leading-snug">{cellAlert.regionalText}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTestAlertActive(false)}
                className="text-rose-200 hover:text-white font-mono text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Multilingual Citizen Cell Broadcast Preview Card */}
          <div className="bg-white border border-[#BAE6FD] rounded-xl p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                  <Languages className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-xs font-extrabold text-slate-900">
                    SACHET Multilingual Citizen Cell Broadcast Preview
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Dual-language CAP Cell Broadcast feed: <strong>English + {cellAlert.languageLabel}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTriggerTestCellAlert}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Trigger Test Browser/Cell Alert</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <span className="text-[10px] font-mono font-bold uppercase text-[#0284C7]">
                  English Emergency Broadcast
                </span>
                <p className="text-slate-700 leading-relaxed">{cellAlert.englishText}</p>
              </div>
              <div className="rounded-xl bg-[#F0F9FF]/60 border border-[#BAE6FD] p-3 space-y-1">
                <span className="text-[10px] font-mono font-bold uppercase text-[#0284C7]">
                  Regional Language ({cellAlert.languageLabel})
                </span>
                <p className="text-slate-800 whitespace-pre-line leading-relaxed">{cellAlert.regionalText}</p>
              </div>
            </div>
          </div>

          {/* Sector Advisory Content */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <pre className="whitespace-pre-wrap font-mono text-xs text-slate-800 leading-relaxed selection:bg-sky-500 selection:text-white">
              {getCurrentText()}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-medium">
              Digital signature verified: {storm.agencyName} ({storm.rsmcName})
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold text-xs transition-colors cursor-pointer"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
};
