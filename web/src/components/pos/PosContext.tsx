'use client';

import { useRouter } from 'next/navigation';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PrinterDeviceDTO, ReceiptTemplateDTO, UserProfileDTO } from '@billix/shared';
import { toast } from 'sonner';
import {
  ApiError,
  authApi,
  printersApi,
  storeApi,
  templatesApi,
  type StoreDTO,
  type StoreSettingsDTO,
} from '@/lib/api';
import {
  clearAuthSession,
  getAccessToken,
  getCachedUser,
  getTerminalContext,
  isOfflineStandaloneMode,
  setCachedUser,
  setTerminalContext,
} from '@/lib/auth';
import {
  loadOfflineStoreSnapshot,
  posDb,
  seedStandaloneDemoData,
  STANDALONE_STORE_ID,
  STANDALONE_TERMINAL_ID,
  type StandaloneStoreConfig,
} from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { closeRealtimeClient, subscribeStoreStream } from '@/lib/realtime';
import { getPendingSyncSummary, syncPullStore, syncPushOfflineQueue } from '@/lib/sync';

interface PosContextValue {
  loading: boolean;
  user: UserProfileDTO | null;
  store: StoreDTO | null;
  settings: StoreSettingsDTO | null;
  printers: PrinterDeviceDTO[];
  activePrinter: PrinterDeviceDTO | null;
  setActivePrinterId: (id: string | null) => void;
  templates: ReceiptTemplateDTO[];
  activeTemplate: ReceiptTemplateDTO | null;
  setActiveTemplateId: (id: string | null) => void;
  refreshPrintConfig: () => Promise<void>;
  terminalId: string;
  terminalCode: string;
  isStandalone: boolean;
  isOnline: boolean;
  realtimeMode: 'realtime' | 'fallback' | 'offline';
  sessionExpired: boolean;
  backendWaking: boolean;
  networkRecoveryMessage: string | null;
  pendingSyncCount: number;
  failedSyncCount: number;
  lastSyncError: string | null;
  syncing: boolean;
  syncTick: number;
  retryConnection: () => Promise<void>;
  triggerSync: (forceRetry?: boolean) => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshPendingCount: () => Promise<void>;
  logout: () => Promise<void>;
}

const PosContext = createContext<PosContextValue | null>(null);

export function PosProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { setAppLanguage, setBillLanguage } = useI18n();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserProfileDTO | null>(null);
  const [store, setStore] = useState<StoreDTO | null>(null);
  const [settings, setSettings] = useState<StoreSettingsDTO | null>(null);
  const [printers, setPrinters] = useState<PrinterDeviceDTO[]>([]);
  const [templates, setTemplates] = useState<ReceiptTemplateDTO[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem('billix_active_printer_id') : null,
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem('billix_active_template_id') : null,
  );
  const [terminalId, setTerminalId] = useState<string>(STANDALONE_TERMINAL_ID);
  const [terminalCode, setTerminalCode] = useState<string>('W1');
  const [isStandalone, setIsStandalone] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimeMode, setRealtimeMode] = useState<'realtime' | 'fallback' | 'offline'>('fallback');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [backendWaking, setBackendWaking] = useState(false);
  const [networkRecoveryMessage, setNetworkRecoveryMessage] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [failedSyncCount, setFailedSyncCount] = useState(0);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  const storeIdRef = useRef<string | undefined>(undefined);
  const initialLoadDoneRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const postMultiTabMessage = useCallback(
    (msg: { type: string; value?: string | null }) => {
      try {
        channelRef.current?.postMessage(msg);
      } catch {
        // ignore unsupported BroadcastChannel environments
      }
    },
    [],
  );

  useEffect(() => {
    storeIdRef.current = store?.id;
  }, [store?.id]);

  const refreshPendingCount = useCallback(async (targetStoreId?: string) => {
    const sId = targetStoreId || storeIdRef.current;
    if (!sId) return;
    const summary = await getPendingSyncSummary(sId);
    setPendingSyncCount(summary.total);
    setFailedSyncCount(summary.failed);
    setLastSyncError(summary.lastError);
    postMultiTabMessage({ type: 'PENDING_COUNT' });
  }, [postMultiTabMessage]);

  const refreshPrintConfig = useCallback(async (targetStoreId?: string, standaloneOverride?: boolean) => {
    const sId = targetStoreId || storeIdRef.current;
    if (!sId) return;
    const standalone = standaloneOverride ?? isOfflineStandaloneMode();

    const [localPrinters, localTemplates] = await Promise.all([
      posDb.printers.where('storeId').equals(sId).toArray(),
      posDb.receiptTemplates.where('storeId').equals(sId).toArray(),
    ]);
    if (localPrinters.length > 0) setPrinters(localPrinters);
    if (localTemplates.length > 0) setTemplates(localTemplates);

    if (!standalone && typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const [pRes, tRes] = await Promise.all([printersApi.list(), templatesApi.list()]);
        setPrinters(pRes.printers);
        setTemplates(tRes.templates);
        await posDb.transaction('rw', [posDb.printers, posDb.receiptTemplates], async () => {
          await posDb.printers.where('storeId').equals(sId).delete();
          if (pRes.printers.length > 0) await posDb.printers.bulkPut(pRes.printers);
          await posDb.receiptTemplates.where('storeId').equals(sId).delete();
          if (tRes.templates.length > 0) await posDb.receiptTemplates.bulkPut(tRes.templates);
        });
      } catch {
        // keep local cache when offline
      }
    }
  }, []);

  const setActivePrinterId = useCallback((id: string | null) => {
    setSelectedPrinterId(id);
    if (typeof window !== 'undefined') {
      if (id) window.localStorage.setItem('billix_active_printer_id', id);
      else window.localStorage.removeItem('billix_active_printer_id');
    }
    postMultiTabMessage({ type: 'ACTIVE_PRINTER', value: id });
  }, [postMultiTabMessage]);

  const setActiveTemplateId = useCallback((id: string | null) => {
    setSelectedTemplateId(id);
    if (typeof window !== 'undefined') {
      if (id) window.localStorage.setItem('billix_active_template_id', id);
      else window.localStorage.removeItem('billix_active_template_id');
    }
    postMultiTabMessage({ type: 'ACTIVE_TEMPLATE', value: id });
  }, [postMultiTabMessage]);

  const loadSession = useCallback(async (silent = false) => {
    if (!silent && !initialLoadDoneRef.current) {
      setLoading(true);
    }
    try {
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
      setIsOnline(online);

      if (isOfflineStandaloneMode()) {
        setIsStandalone(true);
        setRealtimeMode('offline');
        const config = await seedStandaloneDemoData();
        const meta = await posDb.syncMeta.get('standalone_store');
        const resolved = (meta?.value as StandaloneStoreConfig | undefined) ?? config;
        const cached = getCachedUser();
        setUser(
          cached ?? {
            id: 'standalone-owner',
            authUserId: 'standalone-owner',
            email: 'offline@billix.local',
            name: 'Offline Operator',
            role: 'OWNER',
            storeId: STANDALONE_STORE_ID,
            hasManagerPin: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        );
        setStore({
          id: resolved.id,
          ownerId: 'standalone-owner',
          name: resolved.name,
          address: resolved.address,
          phone: resolved.phone,
          gstin: resolved.gstin,
          upiVpa: resolved.upiVpa,
          logoUrl: null,
          currency: 'INR',
          taxMode: resolved.taxMode,
          defaultTerminalPrefix: 'W',
          onboardingCompleted: true,
        });
        setSettings({
          storeId: resolved.id,
          ...resolved.settings,
          updatedAt: new Date().toISOString(),
        });
        setAppLanguage(resolved.settings.appLanguage);
        setBillLanguage(resolved.settings.billLanguage);
        setTerminalId(STANDALONE_TERMINAL_ID);
        setTerminalCode('W1');
        await refreshPrintConfig(STANDALONE_STORE_ID, true);
        await refreshPendingCount(STANDALONE_STORE_ID);
        return;
      }

      const token = getAccessToken();
      if (!token) {
        router.replace('/login');
        return;
      }

      const me = await authApi.me();
      setSessionExpired(false);
      setNetworkRecoveryMessage(null);
      setBackendWaking(false);
      setCachedUser(me.user);
      setUser(me.user);

      if (!me.store || !me.store.onboardingCompleted) {
        router.replace('/onboarding');
        return;
      }

      setStore(me.store);
      if (me.store.settings) {
        setSettings(me.store.settings);
        setAppLanguage(me.store.settings.appLanguage);
        setBillLanguage(me.store.settings.billLanguage);
      }

      const termCtx = getTerminalContext();
      const resolvedTerminal = me.terminal ?? me.store.terminals?.[0] ?? null;
      if (resolvedTerminal) {
        setTerminalId(resolvedTerminal.id);
        setTerminalCode(resolvedTerminal.code);
        setTerminalContext(resolvedTerminal.id, resolvedTerminal.code);
      } else if (termCtx.terminalId) {
        setTerminalId(termCtx.terminalId);
        setTerminalCode(termCtx.terminalCode);
      }

      await syncPullStore(me.store.id).catch(() => undefined);
      await refreshPrintConfig(me.store.id, false);
      await refreshPendingCount(me.store.id);
    } catch (err) {
      const cached = getCachedUser();
      const isAuthFailure = err instanceof ApiError && err.status === 401;
      if (!isAuthFailure && cached?.storeId) {
        setUser(cached);
        setRealtimeMode('offline');
        setNetworkRecoveryMessage(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'Offline mode active — bills are queued safely in IndexedDB.'
            : 'Cloud server is waking up or temporarily unreachable. Local billing remains ready.',
        );
        try {
          const snap = await loadOfflineStoreSnapshot<{ store?: StoreDTO; settings?: StoreSettingsDTO }>(
            cached.storeId,
          );
          if (snap?.store) setStore(snap.store);
          if (snap?.settings) setSettings(snap.settings);
          const cachedStore = snap?.store ? null : await storeApi.get().catch(() => null);
          if (cachedStore?.store) setStore(cachedStore.store);
          await refreshPrintConfig(cached.storeId, false);
          await refreshPendingCount(cached.storeId);
        } catch {
          // keep cached offline session
        }
      } else {
        router.replace('/login');
      }
    } finally {
      setBackendWaking(false);
      initialLoadDoneRef.current = true;
      setLoading(false);
    }
  }, [refreshPendingCount, refreshPrintConfig, router, setAppLanguage, setBillLanguage]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const triggerSync = useCallback(
    async (forceRetry = false) => {
      if (!store?.id || isStandalone || syncing) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        toast.info('Currently offline — queued bills will sync automatically on reconnect');
        return;
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setSyncing(true);
      try {
        const res = await syncPushOfflineQueue(store.id, terminalId, { forceRetry });
        await refreshPendingCount(store.id);
        setSyncTick((n) => n + 1);
        postMultiTabMessage({ type: 'SYNC_TICK' });
        if (res.synced > 0) {
          toast.success(`Synced ${res.synced} offline invoice(s)`);
        }
        if (res.failed > 0) {
          toast.warning(`${res.failed} offline invoice(s) failed sync — review conflict banner`);
          if (res.nextRetryMs) {
            retryTimerRef.current = setTimeout(() => {
              void triggerSync(false);
            }, res.nextRetryMs);
          }
        }
      } catch {
        toast.error('Sync failed — retrying automatically');
        retryTimerRef.current = setTimeout(() => {
          void triggerSync(false);
        }, 8000);
      } finally {
        setSyncing(false);
      }
    },
    [isStandalone, postMultiTabMessage, refreshPendingCount, store?.id, syncing, terminalId],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('billix_pos_sync');
    channelRef.current = ch;
    ch.onmessage = (ev: MessageEvent<{ type?: string; value?: string | null }>) => {
      const data = ev.data;
      if (!data?.type) return;
      if (data.type === 'ACTIVE_PRINTER') {
        setSelectedPrinterId(data.value ?? null);
      } else if (data.type === 'ACTIVE_TEMPLATE') {
        setSelectedTemplateId(data.value ?? null);
      } else if (data.type === 'PENDING_COUNT') {
        const sId = storeIdRef.current;
        if (sId) {
          void getPendingSyncSummary(sId).then((summary) => {
            setPendingSyncCount(summary.total);
            setFailedSyncCount(summary.failed);
            setLastSyncError(summary.lastError);
          });
        }
      } else if (data.type === 'SYNC_TICK') {
        setSyncTick((n) => n + 1);
      } else if (data.type === 'PRINT_CONFIG') {
        void refreshPrintConfig();
      }
    };
    return () => {
      channelRef.current = null;
      ch.close();
    };
  }, [refreshPrintConfig]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      void triggerSync(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setRealtimeMode('offline');
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [triggerSync]);

  useEffect(() => {
    if (!store?.id || isStandalone || !settings?.syncEnabled) return;
    const unsubInvoices = subscribeStoreStream({
      stream: 'invoices',
      onUpdate: () => {
        void syncPullStore(store.id).then(() => setSyncTick((n) => n + 1));
      },
      onStatusChange: (mode) => setRealtimeMode(mode),
    });
    return () => {
      unsubInvoices();
    };
  }, [isStandalone, settings?.syncEnabled, store?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleExpired = () => {
      if (!isOfflineStandaloneMode()) {
        setSessionExpired(true);
      }
    };
    window.addEventListener('billix:session-expired', handleExpired);
    return () => window.removeEventListener('billix:session-expired', handleExpired);
  }, []);

  const logout = useCallback(async () => {
    if (
      typeof window !== 'undefined' &&
      !isStandalone &&
      pendingSyncCount > 0 &&
      !window.confirm(
        `You have ${pendingSyncCount} offline bill(s) saved locally awaiting cloud sync. Signing out preserves them in this browser—continue?`,
      )
    ) {
      return;
    }
    closeRealtimeClient();
    if (!isStandalone) {
      await authApi.logout().catch(() => undefined);
    }
    clearAuthSession();
    router.push('/login');
  }, [isStandalone, pendingSyncCount, router]);

  const activePrinter =
    printers.find((p) => p.id === selectedPrinterId && p.isActive) ??
    printers.find((p) => p.isDefault && p.isActive) ??
    printers.find((p) => p.isActive) ??
    printers[0] ??
    null;

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ??
    templates.find((t) => t.isDefault) ??
    templates[0] ??
    null;

  return (
    <PosContext.Provider
      value={{
        loading,
        user,
        store,
        settings,
        printers,
        activePrinter,
        setActivePrinterId,
        templates,
        activeTemplate,
        setActiveTemplateId,
        refreshPrintConfig: async () => {
          await refreshPrintConfig(store?.id);
          postMultiTabMessage({ type: 'PRINT_CONFIG' });
        },
        terminalId,
        terminalCode,
        isStandalone,
        isOnline,
        realtimeMode,
        sessionExpired,
        backendWaking,
        networkRecoveryMessage,
        pendingSyncCount,
        failedSyncCount,
        lastSyncError,
        syncing,
        syncTick,
        retryConnection: async () => {
          setBackendWaking(true);
          await loadSession(true);
        },
        triggerSync,
        refreshSession: () => loadSession(true),
        refreshPendingCount: () => refreshPendingCount(store?.id),
        logout,
      }}
    >
      {children}
    </PosContext.Provider>
  );
}

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error('usePos must be used within PosProvider');
  return ctx;
}
