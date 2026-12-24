'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useState } from 'react';
import {
  BarChart3,
  Boxes,
  Clock3,
  LogOut,
  Menu,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { PosProvider, usePos } from '@/components/pos/PosContext';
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
    terminalCode,
    isStandalone,
    isOnline,
    pendingSyncCount,
    syncing,
    triggerSync,
    logout,
  } = usePos();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navList = (onNavigate?: () => void) => (
    <nav className="flex flex-1 flex-col gap-1.5">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              'group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
              active
                ? 'bg-white text-[#222026] shadow-sm'
                : 'text-slate-300 hover:bg-white/10 hover:text-white',
            )}
          >
            <Icon
              className={cn(
                'h-4 w-4 shrink-0',
                active ? 'text-[#344ABF]' : 'text-slate-400 group-hover:text-white',
              )}
            />
            <span>{t(item.labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f7f9] text-slate-900">
      {/* Persistent Dark Obsidian Sidebar matching analytics.png */}
      <aside className="hidden w-60 shrink-0 p-3 lg:flex">
        <div className="flex w-full flex-col justify-between rounded-[22px] bg-[#222026] p-4 text-white shadow-xl shadow-slate-900/10">
          <div className="space-y-6">
            <Link href="/dashboard" className="flex items-center gap-2.5 px-2 pt-1">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#877FC1] font-bold text-white">
                BX
              </div>
              <div>
                <p className="text-base font-bold tracking-tight text-white">Bill-X</p>
                <p className="text-[11px] text-slate-400">Retail POS</p>
              </div>
            </Link>

            {navList()}
          </div>

          <div className="space-y-3 border-t border-white/10 pt-4">
            <div className="rounded-xl bg-white/5 px-3 py-2.5">
              <p className="truncate text-xs font-semibold text-white">
                {user?.name || 'Operator'}
              </p>
              <p className="truncate text-[11px] text-slate-400">{user?.email || ''}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4 text-slate-400" />
              {t('nav.logout')}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md lg:px-7">
          <div className="flex items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="rounded-xl lg:hidden">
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
                    {navList(() => setMobileOpen(false))}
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

            <div>
              {loading ? (
                <div className="h-5 w-40 animate-pulse rounded bg-slate-200" />
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 sm:text-base">
                    {store?.name || 'Billix Store'}
                  </span>
                  <Badge
                    variant="secondary"
                    className="rounded-full bg-slate-100 font-mono text-[11px] font-semibold text-slate-700"
                  >
                    {terminalCode}
                  </Badge>
                  {user?.role && (
                    <Badge className="hidden rounded-full bg-[#DBD3F5]/60 text-[11px] font-semibold text-[#344ABF] hover:bg-[#DBD3F5]/60 sm:inline-flex">
                      {user.role}
                    </Badge>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void triggerSync()}
              disabled={syncing}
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
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span>
                {isStandalone
                  ? t('status.standalone')
                  : isOnline
                    ? t('status.online')
                    : t('status.offline')}
              </span>
              {pendingSyncCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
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

        <main className="flex-1 p-4 lg:p-7">
          {loading ? (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 animate-pulse rounded-2xl bg-white p-5 shadow-sm" />
                ))}
              </div>
              <div className="h-80 animate-pulse rounded-2xl bg-white shadow-sm" />
            </div>
          ) : (
            children
          )}
        </main>
      </div>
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
