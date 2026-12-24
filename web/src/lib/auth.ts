'use client';

import type { UserProfileDTO } from '@billix/shared';

export interface AuthSessionState {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserProfileDTO | null;
  storeId: string | null;
  terminalId: string | null;
  terminalCode: string;
  offlineStandalone: boolean;
}

const TOKEN_KEY = 'billix_access_token';
const REFRESH_KEY = 'billix_refresh_token';
const USER_KEY = 'billix_user_profile';
const TERMINAL_ID_KEY = 'billix_terminal_id';
const TERMINAL_CODE_KEY = 'billix_terminal_code';
const OFFLINE_MODE_KEY = 'billix_offline_standalone';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function getAccessToken(): string | null {
  if (!isBrowser()) return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (!isBrowser()) return null;
  return window.localStorage.getItem(REFRESH_KEY);
}

export function setAuthTokens(accessToken: string | null, refreshToken?: string | null): void {
  if (!isBrowser()) return;
  if (accessToken) {
    window.localStorage.setItem(TOKEN_KEY, accessToken);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
  if (refreshToken !== undefined) {
    if (refreshToken) {
      window.localStorage.setItem(REFRESH_KEY, refreshToken);
    } else {
      window.localStorage.removeItem(REFRESH_KEY);
    }
  }
}

export function getCachedUser(): UserProfileDTO | null {
  if (!isBrowser()) return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfileDTO;
  } catch {
    return null;
  }
}

export function setCachedUser(user: UserProfileDTO | null): void {
  if (!isBrowser()) return;
  if (user) {
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    window.localStorage.removeItem(USER_KEY);
  }
}

export function getTerminalContext(): { terminalId: string | null; terminalCode: string } {
  if (!isBrowser()) return { terminalId: null, terminalCode: 'W1' };
  return {
    terminalId: window.localStorage.getItem(TERMINAL_ID_KEY),
    terminalCode: window.localStorage.getItem(TERMINAL_CODE_KEY) || 'W1',
  };
}

export function setTerminalContext(terminalId: string | null, terminalCode = 'W1'): void {
  if (!isBrowser()) return;
  if (terminalId) {
    window.localStorage.setItem(TERMINAL_ID_KEY, terminalId);
  } else {
    window.localStorage.removeItem(TERMINAL_ID_KEY);
  }
  window.localStorage.setItem(TERMINAL_CODE_KEY, terminalCode);
}

export function isOfflineStandaloneMode(): boolean {
  if (!isBrowser()) return false;
  return window.localStorage.getItem(OFFLINE_MODE_KEY) === 'true';
}

export function setOfflineStandaloneMode(enabled: boolean): void {
  if (!isBrowser()) return;
  if (enabled) {
    window.localStorage.setItem(OFFLINE_MODE_KEY, 'true');
  } else {
    window.localStorage.removeItem(OFFLINE_MODE_KEY);
  }
}

export function clearAuthSession(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
  window.localStorage.removeItem(OFFLINE_MODE_KEY);
}
