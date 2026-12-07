import { useCallback, useEffect, useRef, useState } from 'react';
import { readBackendNetworkLog } from '../../acp/networkLog';
import type { NetworkEntry } from '../../types/networkLog';

const POLL_INTERVAL_MS = 1000;
const MAX_ENTRIES = 1500;

export const entryKey = (entry: NetworkEntry) => `${entry.origin}:${entry.id}`;

export function mergeEntries(
  current: Map<string, NetworkEntry>,
  incoming: NetworkEntry[]
): Map<string, NetworkEntry> {
  if (incoming.length === 0) return current;
  const next = new Map(current);
  for (const entry of incoming) next.set(entryKey(entry), entry);
  if (next.size <= MAX_ENTRIES) return next;
  const oldestFirst = [...next.values()].sort((a, b) => a.startedAtMs - b.startedAtMs);
  for (const entry of oldestFirst.slice(0, next.size - MAX_ENTRIES)) next.delete(entryKey(entry));
  return next;
}

export function useNetworkLog(active: boolean, paused: boolean) {
  const [entries, setEntries] = useState<Map<string, NetworkEntry>>(new Map());
  const [backendError, setBackendError] = useState<string | null>(null);
  const backendRev = useRef(0);
  const appRev = useRef(0);

  useEffect(() => {
    if (!active || paused) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      const [backend, app] = await Promise.allSettled([
        readBackendNetworkLog(backendRev.current),
        window.electron.getNetworkLog(appRev.current),
      ]);
      if (cancelled) return;

      const incoming: NetworkEntry[] = [];
      if (backend.status === 'fulfilled') {
        backendRev.current = backend.value.latestRev;
        incoming.push(...backend.value.entries);
        setBackendError(null);
      } else {
        setBackendError(String(backend.reason));
      }
      if (app.status === 'fulfilled') {
        appRev.current = app.value.latestRev;
        incoming.push(...app.value.entries);
      }
      setEntries((current) => mergeEntries(current, incoming));
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    };

    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, paused]);

  const clear = useCallback(async () => {
    setEntries(new Map());
    const [backend] = await Promise.allSettled([
      readBackendNetworkLog(0, true),
      window.electron.clearNetworkLog(),
    ]);
    backendRev.current = backend.status === 'fulfilled' ? backend.value.latestRev : 0;
    appRev.current = 0;
  }, []);

  return { entries, backendError, clear };
}
