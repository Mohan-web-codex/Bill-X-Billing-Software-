'use client';

import {
  createRealtimeClient,
  type LiveQueryState,
  type RealtimeClient,
  type SealedLiveQuery,
} from '@neon/realtime/client';
import { getAccessToken, isOfflineStandaloneMode } from './auth';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
const REALTIME_URL = process.env.NEXT_PUBLIC_NEON_REALTIME_URL || '';

let sharedClient: RealtimeClient | null = null;

function getClient(): RealtimeClient | null {
  if (typeof window === 'undefined' || !REALTIME_URL || isOfflineStandaloneMode()) {
    return null;
  }
  if (!sharedClient) {
    sharedClient = createRealtimeClient({
      url: REALTIME_URL,
      logLevel: process.env.NODE_ENV === 'development' ? 'warn' : 'error',
    });
  }
  return sharedClient;
}

export interface StreamSealResponse<Row = Record<string, unknown>> {
  enabled: boolean;
  url?: string | null;
  fallback?: string;
  sealedQuery: SealedLiveQuery<Row> | null;
}

async function fetchSealedStream<Row>(stream: 'invoices' | 'stock'): Promise<StreamSealResponse<Row>> {
  const token = getAccessToken();
  if (!token) {
    return { enabled: false, fallback: 'no-token', sealedQuery: null };
  }
  const res = await fetch(`${API_BASE}/api/realtime/seal`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ stream }),
  });
  if (!res.ok) {
    return { enabled: false, fallback: 'seal-error', sealedQuery: null };
  }
  return (await res.json()) as StreamSealResponse<Row>;
}

/**
 * Subscribes to a store-scoped Neon Realtime stream with automatic renewal and
 * graceful fallback to periodic delta-sync polling when offline or unavailable.
 */
export function subscribeStoreStream<Row extends Record<string, unknown>>(options: {
  stream: 'invoices' | 'stock';
  onUpdate: () => void;
  onStatusChange?: (mode: 'realtime' | 'fallback' | 'offline') => void;
  fallbackIntervalMs?: number;
}): () => void {
  const { stream, onUpdate, onStatusChange, fallbackIntervalMs = 20_000 } = options;
  let disposed = false;
  let renewTimer: ReturnType<typeof setTimeout> | undefined;
  let fallbackTimer: ReturnType<typeof setInterval> | undefined;
  let unsubscribeRealtime: (() => void) | null = null;

  function startFallbackPolling() {
    if (disposed || fallbackTimer) return;
    onStatusChange?.(navigator.onLine ? 'fallback' : 'offline');
    fallbackTimer = setInterval(() => {
      if (!disposed && navigator.onLine && !isOfflineStandaloneMode()) {
        onUpdate();
      }
    }, fallbackIntervalMs);
  }

  function stopFallbackPolling() {
    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = undefined;
    }
  }

  async function init() {
    if (typeof window === 'undefined' || !navigator.onLine || isOfflineStandaloneMode()) {
      startFallbackPolling();
      return;
    }

    const client = getClient();
    if (!client) {
      startFallbackPolling();
      return;
    }

    try {
      const sealRes = await fetchSealedStream<Row>(stream);
      if (disposed) return;

      if (!sealRes.enabled || !sealRes.sealedQuery) {
        startFallbackPolling();
        return;
      }

      const initialSealed = sealRes.sealedQuery;
      const sub = client.subscribe(initialSealed);
      let firstLoad = true;

      const removeChange = sub.onChange((snapshot) => {
        if (disposed) return;
        if (snapshot.status === 'live') {
          stopFallbackPolling();
          onStatusChange?.('realtime');
          if (firstLoad) {
            firstLoad = false;
            return;
          }
          onUpdate();
        }
      });

      const removeState = sub.onStateChange((state: LiveQueryState) => {
        if (disposed) return;
        if (state.status === 'error' || state.status === 'stale') {
          startFallbackPolling();
        }
      });

      const scheduleRenewal = (expiresAt: number) => {
        clearTimeout(renewTimer);
        if (disposed) return;
        const delay = Math.max(2_000, expiresAt - Date.now() - 10_000);
        renewTimer = setTimeout(async () => {
          if (disposed) return;
          try {
            const next = await fetchSealedStream<Row>(stream);
            if (!next.enabled || !next.sealedQuery) {
              startFallbackPolling();
              return;
            }
            await sub.renew(next.sealedQuery);
            scheduleRenewal(next.sealedQuery.expiresAt);
          } catch {
            startFallbackPolling();
          }
        }, delay);
      };

      scheduleRenewal(initialSealed.expiresAt);

      unsubscribeRealtime = () => {
        clearTimeout(renewTimer);
        removeChange();
        removeState();
        sub.unsubscribe();
      };
    } catch {
      startFallbackPolling();
    }
  }

  void init();

  const handleOnlineReconnect = () => {
    if (!disposed && !unsubscribeRealtime) {
      void init();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnlineReconnect);
  }

  return () => {
    disposed = true;
    clearTimeout(renewTimer);
    stopFallbackPolling();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnlineReconnect);
    }
    unsubscribeRealtime?.();
  };
}

export function closeRealtimeClient(): void {
  if (sharedClient) {
    sharedClient.close();
    sharedClient = null;
  }
}
