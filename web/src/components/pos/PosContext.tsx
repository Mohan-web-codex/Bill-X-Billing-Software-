'use client';

import { useRouter } from 'next/navigation';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { UserProfileDTO } from '@billix/shared';
import { toast } from 'sonner';
import {
  authApi,
  storeApi,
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
  posDb,
  seedStandaloneDemoData,
  STANDALONE_STORE_ID,
  STANDALONE_TERMINAL_ID,
  type StandaloneStoreConfig,
} from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { closeRealtimeClient, subscribeStoreStream } from '@/lib/realtime';
import { getPendingSyncCount, syncPullStore, syncPushOfflineQueue } from '@/lib/sync';

interface PosContextValue {
  loading: boolean;
  user: UserProfileDTO | null;
  store: StoreDTO | null;
  settings: StoreSettingsDTO | null;
  terminalId: string;
  terminalCode: string;
  isStandalone: boolean;
  isOnline: boolean;
  realtimeMode: 'realtime' | 'fallback' | 'offline';
  pendingSyncCount: number;
  syncing: boolean;
  syncTick: number;
  triggerSync: () => Promise<void>;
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
  const [terminalId, setTerminalId] = useState<string>(STANDALONE_TERMINAL_ID);
  const [terminalCode, setTerminalCode] = useState<string>('W1');
  const [isStandalone, setIsStandalone] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimeMode, setRealtimeMode] = useState<'realtime' | 'fallback' | 'offline'>('fallback');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  const storeIdRef = useRef<string | undefined>(undefined);
  const initialLoadDoneRef = useRef(false);

  useEffect(() => {
    storeIdRef.current = store?.id;
  }, [store?.id]);

  const refreshPendingCount = useCallback(async (targetStoreId?: string) => {
    const sId = targetStoreId || storeIdRef.current;
    if (!sId) return;
    const cnt = await getPendingSyncCount(sId);
    setPendingSyncCount(cnt);
  }, []);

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
        await refreshPendingCount(STANDALONE_STORE_ID);
        return;
      }

      const token = getAccessToken();
      if (!token) {
        router.replace('/login');
        return;
      }

      const me = await authApi.me();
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
      await refreshPendingCount(me.store.id);
    } catch {
      const cached = getCachedUser();
      if (cached?.storeId && typeof navigator !== 'undefined' && !navigator.onLine) {
        setUser(cached);
        setRealtimeMode('offline');
        try {
          const cachedStore = await storeApi.get().catch(() => null);
          if (cachedStore?.store) setStore(cachedStore.store);
        } catch {
          // keep offline
        }
      } else {
        router.replace('/login');
      }
    } finally {
      initialLoadDoneRef.current = true;
      setLoading(false);
    }
  }, [refreshPendingCount, router, setAppLanguage, setBillLanguage]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const triggerSync = useCallback(async () => {
    if (!store?.id || isStandalone || syncing) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.info('Currently offline — queued bills will sync automatically on reconnect');
      return;
    }
    setSyncing(true);
    try {
      const res = await syncPushOfflineQueue(store.id, terminalId);
      await refreshPendingCount(store.id);
      setSyncTick((n) => n + 1);
      if (res.synced > 0) {
        toast.success(`Synced ${res.synced} offline invoice(s)`);
      }
      if (res.failed > 0) {
        toast.warning(`${res.failed} offline invoice(s) failed sync — check stock`);
      }
    } catch {
      toast.error('Sync failed — will retry automatically');
    } finally {
      setSyncing(false);
    }
  }, [isStandalone, refreshPendingCount, store?.id, syncing, terminalId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      void triggerSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setRealtimeMode('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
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

  const logout = useCallback(async () => {
    closeRealtimeClient();
    if (!isStandalone) {
      await authApi.logout().catch(() => undefined);
    }
    clearAuthSession();
    router.push('/login');
  }, [isStandalone, router]);

  return (
    <PosContext.Provider
      value={{
        loading,
        user,
        store,
        settings,
        terminalId,
        terminalCode,
        isStandalone,
        isOnline,
        realtimeMode,
        pendingSyncCount,
        syncing,
        syncTick,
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
