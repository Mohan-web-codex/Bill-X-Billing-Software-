import type { Store, StoreSettings, Terminal, UserProfile } from '@prisma/client';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 15_000;
const MAX_ENTRIES = 500;

export type CachedStoreBundle = Store & {
  settings: StoreSettings | null;
  terminals: Terminal[];
};

const userProfileByAuthId = new Map<string, CacheEntry<UserProfile>>();
const storeBundleById = new Map<string, CacheEntry<CachedStoreBundle>>();

function isCacheEnabled(): boolean {
  return process.env.NODE_ENV !== 'test' || process.env.BILLIX_ENABLE_CACHE_IN_TEST === 'true';
}

function setBounded<K, V>(map: Map<K, CacheEntry<V>>, key: K, value: V, ttlMs = DEFAULT_TTL_MS): void {
  if (!isCacheEnabled()) return;
  if (map.size >= MAX_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getFresh<K, V>(map: Map<K, CacheEntry<V>>, key: K): V | null {
  if (!isCacheEnabled()) return null;
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

export function getCachedUserProfile(authUserId: string): UserProfile | null {
  return getFresh(userProfileByAuthId, authUserId);
}

export function setCachedUserProfile(profile: UserProfile): void {
  setBounded(userProfileByAuthId, profile.authUserId, profile);
}

export function invalidateUserProfileCache(authUserId?: string | null, profileId?: string | null): void {
  if (authUserId) {
    userProfileByAuthId.delete(authUserId);
  }
  if (profileId) {
    for (const [key, entry] of userProfileByAuthId.entries()) {
      if (entry.value.id === profileId) {
        userProfileByAuthId.delete(key);
      }
    }
  }
}

export function getCachedStoreBundle(storeId: string): CachedStoreBundle | null {
  return getFresh(storeBundleById, storeId);
}

export function setCachedStoreBundle(bundle: CachedStoreBundle): void {
  setBounded(storeBundleById, bundle.id, bundle);
}

export function invalidateStoreCache(storeId: string): void {
  storeBundleById.delete(storeId);
  for (const [key, entry] of userProfileByAuthId.entries()) {
    if (entry.value.storeId === storeId) {
      userProfileByAuthId.delete(key);
    }
  }
}

export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000;

interface PinAttemptState {
  attempts: number;
  lockedUntil: number | null;
  updatedAt: number;
}

const pinAttemptStore = new Map<string, PinAttemptState>();

export function getPinLockoutState(key: string): {
  locked: boolean;
  remainingMs: number;
  attempts: number;
} {
  const entry = pinAttemptStore.get(key);
  if (!entry) return { locked: false, remainingMs: 0, attempts: 0 };
  const now = Date.now();
  if (entry.lockedUntil !== null) {
    if (now < entry.lockedUntil) {
      return { locked: true, remainingMs: entry.lockedUntil - now, attempts: entry.attempts };
    }
    pinAttemptStore.delete(key);
    return { locked: false, remainingMs: 0, attempts: 0 };
  }
  if (now - entry.updatedAt > PIN_LOCKOUT_MS) {
    pinAttemptStore.delete(key);
    return { locked: false, remainingMs: 0, attempts: 0 };
  }
  return { locked: false, remainingMs: 0, attempts: entry.attempts };
}

export function recordFailedPinAttempt(key: string): {
  locked: boolean;
  remainingMs: number;
  remainingAttempts: number;
} {
  const current = getPinLockoutState(key);
  const attempts = current.attempts + 1;
  const now = Date.now();
  if (attempts >= MAX_PIN_ATTEMPTS) {
    const lockedUntil = now + PIN_LOCKOUT_MS;
    pinAttemptStore.set(key, { attempts, lockedUntil, updatedAt: now });
    return { locked: true, remainingMs: PIN_LOCKOUT_MS, remainingAttempts: 0 };
  }
  pinAttemptStore.set(key, { attempts, lockedUntil: null, updatedAt: now });
  return {
    locked: false,
    remainingMs: 0,
    remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - attempts),
  };
}

export function clearPinAttemptFailures(key: string): void {
  pinAttemptStore.delete(key);
}

export function resetAllPinLockouts(): void {
  pinAttemptStore.clear();
}

export function clearAllBackendCaches(): void {
  userProfileByAuthId.clear();
  storeBundleById.clear();
}
