import { useEffect, useRef, useState } from 'react';

export const LIVE_POLL_INTERVAL_MS = 300_000; // 5 minutes
const SYNC_TICK_INTERVAL_MS = 30_000; // 30-second "Xm ago" ticker

export function formatLiveUtcSyncLabel(
  isoStr?: string | null,
  nowMs: number = Date.now()
): string {
  if (!isoStr) return '-- UTC · Last synced: --';
  const parsedMs = Date.parse(isoStr);
  if (!Number.isFinite(parsedMs)) return '-- UTC · Last synced: --';

  const utcStr = new Date(parsedMs).toISOString().slice(11, 16) + ' UTC';
  const diffSec = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  const agoText =
    diffSec < 45
      ? 'Last synced: Just now'
      : diffSec < 3600
      ? `Last synced: ${Math.floor(diffSec / 60)}m ago`
      : `Last synced: ${Math.floor(diffSec / 3600)}h ago`;

  return `${utcStr} · ${agoText}`;
}

interface UseLiveHazardPollingOptions {
  onPoll: () => Promise<void> | void;
  intervalMs?: number;
  deps?: ReadonlyArray<unknown>;
  enabled?: boolean;
}

export function useLiveHazardPolling({
  onPoll,
  intervalMs = LIVE_POLL_INTERVAL_MS,
  deps = [],
  enabled = true
}: UseLiveHazardPollingOptions) {
  const onPollRef = useRef(onPoll);
  onPollRef.current = onPoll;

  const [lastSyncedIso, setLastSyncedIso] = useState<string>(() => new Date().toISOString());
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());

  const markSynced = (iso?: string | null) => {
    setLastSyncedIso(iso && Number.isFinite(Date.parse(iso)) ? iso : new Date().toISOString());
    setNowTickMs(Date.now());
  };

  useEffect(() => {
    if (!enabled) return;

    onPollRef.current();

    const pollTimer = window.setInterval(() => {
      onPollRef.current();
    }, intervalMs);

    const tickTimer = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, SYNC_TICK_INTERVAL_MS);

    return () => {
      window.clearInterval(pollTimer);
      window.clearInterval(tickTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs, ...deps]);

  return {
    lastSyncedIso,
    nowTickMs,
    markSynced,
    getSyncLabel: (overrideIso?: string | null) =>
      formatLiveUtcSyncLabel(overrideIso || lastSyncedIso, nowTickMs)
  };
}
