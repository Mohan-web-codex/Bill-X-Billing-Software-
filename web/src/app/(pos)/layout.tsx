'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Keyboard,
  LogOut,
  Menu,
  Printer,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  ShoppingCart,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { BackendWakeBanner } from '@/components/ui/BackendWakeBanner';
import { CommandPalette } from '@/components/pos/CommandPalette';
import { InstallPwaBanner } from '@/components/pos/InstallPwaBanner';
import { PosProvider, usePos } from '@/components/pos/PosContext';
import { ShortcutsModal } from '@/components/pos/ShortcutsModal';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/dashboard', labelKey: 'nav.dashboard', icon: BarChart3 },
  { href: '/billing', labelKey: 'nav.billing', icon: ShoppingCart },
  { href: '/inventory', labelKey: 'nav.inventory', icon: Boxes },
  { href: '/transactions', labelKey: 'nav.transactions', icon: ReceiptText },
  { href: '/operations', labelKey: 'nav.operations', icon: Clock3 },
  { href: '/settings', labelKey: 'nav.settings', icon: Settings },
] as const;

function PosShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const {
    loading,
    user,
    store,
    activePrinter,
    terminalCode,
    isStandalone,
    isOnline,
    sessionExpired,
    backendWaking,
    networkRecoveryMessage,
    retryConnection,
    pendingSyncCount,
    failedSyncCount,
    lastSyncError,
    syncing,
    triggerSync,
    logout,
  } = usePos();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    function handleHelpKey(e: KeyboardEvent) {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;
      e.preventDefault();
      setShortcutsOpen((prev) => !prev);
    }
    window.addEventListener('keydown', handleHelpKey);
    return () => window.removeEventListener('keydown', handleHelpKey);
  }, []);

  const navList = (isCollapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex flex-1 flex-col gap-1.5" aria-label="POS primary navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            title={isCollapsed ? t(item.labelKey) : undefined}
            className={cn(
              'group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DBD3F5]',
              isCollapsed && 'justify-center px-2',
              active
                ? 'bg-white text-[#222026] shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white',
            )}
          >
            <Icon
              className={cn(
                'h-4 w-4 shrink-0 transition-colors',
                active ? 'text-[#344ABF]' : 'text-slate-400 group-hover:text-white',
              )}
            />
            {!isCollapsed && <span className="truncate">{t(item.labelKey)}</span>}
            {!isCollapsed && active && (
              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#877FC1]" />
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F6FA] text-slate-900">
      <a
        href="#pos-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#222026] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to POS content
      </a>
      {/* Persistent Dark Obsidian Sidebar matching analytics.png */}
      <aside
        className={cn(
          'hidden shrink-0 p-3 transition-all duration-200 lg:flex',
          collapsed ? 'w-[84px]' : 'w-[236px]',
        )}
      >
        <div className="flex w-full flex-col justify-between rounded-[24px] bg-[#222026] p-3.5 text-white shadow-[0_18px_40px_rgba(34,32,38,0.16)]">
          <div className="space-y-5">
            <div className="flex items-center justify-between px-1 pt-1">
              <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#877FC1] font-bold text-white shadow-sm">
                  BX
                </div>
                {!collapsed && (
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold tracking-tight text-white">Bill-X</p>
                    <p className="truncate text-[11px] text-slate-400">Retail POS</p>
                  </div>
                )}
              </Link>
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white xl:inline-flex"
              >
                {collapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
            </div>

            {navList(collapsed)}
          </div>

          <div className="space-y-2.5 border-t border-white/10 pt-3.5">
            {!collapsed && (
              <div className="rounded-xl bg-white/5 px-3 py-2.5">
                <p className="truncate text-xs font-semibold text-white">
                  {user?.name || 'Operator'}
                </p>
                <p className="truncate text-[11px] text-slate-300">{user?.email || ''}</p>
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              title={t('nav.logout')}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white',
                collapsed && 'justify-center px-2',
              )}
            >
              <LogOut className="h-4 w-4 shrink-0 text-slate-400" />
              {!collapsed && <span>{t('nav.logout')}</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md lg:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Open menu"
                  className="rounded-xl lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 border-none bg-[#222026] p-5 text-white">
                <div className="flex h-full flex-col justify-between">
                  <div className="space-y-6">
                    <div className="flex items-center gap-2.5 px-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#877FC1] font-bold">
                        BX
                      </div>
                      <span className="text-base font-bold">Bill-X POS</span>
                    </div>
                    {navList(false, () => setMobileOpen(false))}
                  </div>
                  <button
                    type="button"
                    onClick={logout}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-white/10"
                  >
                    <LogOut className="h-4 w-4" />
                    {t('nav.logout')}
                  </button>
                </div>
              </SheetContent>
            </Sheet>

            <div className="min-w-0">
              {loading ? (
                <div className="h-5 w-40 animate-pulse rounded-lg bg-slate-200" />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold text-slate-900 sm:text-base">
                    {store?.name || 'Billix Store'}
                  </span>
                  <Badge
                    variant="secondary"
                    className="rounded-full bg-slate-100 font-mono text-[11px] font-semibold text-slate-700"
                  >
                    {terminalCode}
                  </Badge>
                  {user?.role && (
                    <Badge className="hidden rounded-full bg-[#DBD3F5]/70 text-[11px] font-semibold text-[#344ABF] hover:bg-[#DBD3F5]/70 sm:inline-flex">
                      {user.role}
                    </Badge>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="POS Keyboard Shortcuts (?)"
              className="hidden h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-[#F5F6FA] text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 sm:inline-flex"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-[#F5F6FA] px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 md:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump</span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                Ctrl K
              </kbd>
            </button>

            <Link
              href="/settings"
              title="Manage Printers & Receipt Templates"
              className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-[#F5F6FA] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:border-[#877FC1] hover:text-[#344ABF] xl:inline-flex"
            >
              <Printer className="h-3.5 w-3.5 text-[#344ABF]" />
              <span className="max-w-[96px] truncate">
                {activePrinter ? activePrinter.connectionType.replace('_', ' ') : 'PRINT READY'}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => void triggerSync()}
              disabled={syncing}
              aria-live="polite"
              aria-label={
                isStandalone
                  ? t('status.standalone')
                  : isOnline
                    ? `${t('status.online')} (${pendingSyncCount} pending)`
                    : `${t('status.offline')} (${pendingSyncCount} pending)`
              }
              title="Click to sync offline queue"
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                isStandalone
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : isOnline
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border-rose-200 bg-rose-50 text-rose-700',
              )}
            >
              {syncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : isOnline && !isStandalone ? (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                </span>
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {isOnline && !isStandalone && !syncing && <Wifi className="hidden h-3.5 w-3.5 sm:inline" />}
              <span>
                {isStandalone
                  ? t('status.standalone')
                  : isOnline
                    ? t('status.online')
                    : t('status.offline')}
              </span>
              {pendingSyncCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  {pendingSyncCount}
                </span>
              )}
            </button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={logout}
              className="hidden rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 sm:inline-flex"
            >
              <LogOut className="mr-1.5 h-3.5 w-3.5" />
              {t('nav.logout')}
            </Button>
          </div>
        </header>

        <main id="pos-main" tabIndex={-1} className="flex-1 p-4 focus:outline-none lg:p-7">
          {loading ? (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 animate-pulse rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm"
                  >
                    <div className="h-3 w-24 rounded bg-slate-100" />
                    <div className="mt-4 h-7 w-32 rounded-lg bg-slate-200" />
                  </div>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="h-72 animate-pulse rounded-2xl border border-slate-200/70 bg-white shadow-sm lg:col-span-8" />
                <div className="h-72 animate-pulse rounded-2xl border border-slate-200/70 bg-white shadow-sm lg:col-span-4" />
              </div>
            </div>
          ) : (
            children && (
              <>
                {sessionExpired && (
                  <div
                    role="alert"
                    className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-950"
                  >
                    <p className="font-medium">
                      Your login session expired. Unsynced offline bills stay safe in IndexedDB—sign
                      in again to resume cloud sync.
                    </p>
                    <Link
                      href="/login?reason=expired"
                      className="inline-flex h-8 shrink-0 items-center rounded-xl bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800"
                    >
                      Sign In Again
                    </Link>
                  </div>
                )}
                <BackendWakeBanner
                  visible={Boolean(networkRecoveryMessage)}
                  waking={backendWaking}
                  message={networkRecoveryMessage}
                  onRetry={() => void retryConnection()}
                />
                <InstallPwaBanner />
                {failedSyncCount > 0 && (
                  <div
                    role="alert"
                    className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {failedSyncCount} offline invoice(s) need attention
                        </p>
                        <p className="truncate text-[11px] text-amber-800">
                          {lastSyncError || 'Verify stock balances or retry syncing with Neon.'}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={syncing}
                      onClick={() => void triggerSync(true)}
                      className="h-8 shrink-0 rounded-xl bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800"
                    >
                      <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', syncing && 'animate-spin')} />
                      Retry Sync
                    </Button>
                  </div>
                )}
                {children}
              </>
            )
          )}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <ShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}

export default function PosLayout({ children }: { children: React.ReactNode }) {
  return (
    <PosProvider>
      <PosShellInner>{children}</PosShellInner>
    </PosProvider>
  );
}
