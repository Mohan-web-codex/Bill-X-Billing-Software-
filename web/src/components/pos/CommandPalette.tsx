'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Clock3,
  Package,
  ReceiptText,
  Search,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import { formatINR } from '@billix/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { usePos } from '@/components/pos/PosContext';
import { posDb, type LocalProduct } from '@/lib/db';

const ROUTE_COMMANDS = [
  { href: '/dashboard', label: 'Analytics Dashboard', hint: 'KPIs, Sales Trend, PDF Export', icon: BarChart3 },
  { href: '/billing', label: 'POS Billing Register', hint: 'Cash, QR (Online), Hold Bill', icon: ShoppingCart },
  { href: '/inventory', label: 'Inventory & Stock Ledger', hint: 'Products, CSV, Barcodes', icon: Boxes },
  { href: '/transactions', label: 'Transaction History', hint: 'Receipts, Reprint, PIN Void', icon: ReceiptText },
  { href: '/operations', label: 'Shifts & Khata', hint: 'Cash Float, Z-Report, Customer Credit', icon: Clock3 },
  { href: '/settings', label: 'Store, Printers & Templates', hint: 'USB/LAN/BT Printers, EN/TA Bills, Staff, Backup', icon: Settings },
] as const;

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { store } = usePos();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<LocalProduct[]>([]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open || !store?.id) return;
    let active = true;
    posDb.products
      .where('storeId')
      .equals(store.id)
      .toArray()
      .then((rows) => {
        if (active) setProducts(rows.filter((p) => p.isActive));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, store?.id]);

  const q = query.trim().toLowerCase();

  const matchedRoutes = useMemo(() => {
    if (!q) return ROUTE_COMMANDS;
    return ROUTE_COMMANDS.filter(
      (r) => r.label.toLowerCase().includes(q) || r.hint.toLowerCase().includes(q),
    );
  }, [q]);

  const matchedProducts = useMemo(() => {
    if (!q) return products.slice(0, 4);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode ? p.barcode.toLowerCase().includes(q) : false),
      )
      .slice(0, 6);
  }, [products, q]);

  function navigate(href: string) {
    onOpenChange(false);
    setQuery('');
    router.push(href);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden rounded-2xl p-0 sm:max-w-lg">
        <DialogHeader className="sr-only">
          <DialogTitle>Quick Command Palette</DialogTitle>
          <DialogDescription>Jump to POS screens or look up catalog products</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search screens, products, SKU, or barcode..."
            className="h-8 border-none bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          />
          <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {matchedRoutes.length > 0 && (
            <div className="mb-2">
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                POS Screens
              </p>
              <div className="space-y-0.5">
                {matchedRoutes.map((route) => {
                  const Icon = route.icon;
                  return (
                    <button
                      key={route.href}
                      type="button"
                      onClick={() => navigate(route.href)}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-colors hover:bg-slate-100"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#222026] text-white">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {route.label}
                          </p>
                          <p className="truncate text-xs text-slate-500">{route.hint}</p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedProducts.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Local Catalog ({products.length} items)
              </p>
              <div className="space-y-0.5">
                {matchedProducts.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => navigate(`/billing?q=${encodeURIComponent(prod.sku)}`)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-colors hover:bg-indigo-50/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#DBD3F5]/70 text-[#344ABF]">
                        <Package className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{prod.name}</p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {prod.sku} • Stock: {prod.currentStockQty} {prod.unitType}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-900">
                      {formatINR(prod.sellingPricePaise)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedRoutes.length === 0 && matchedProducts.length === 0 && (
            <p className="py-8 text-center text-xs text-slate-400">
              No matching screens or products for &ldquo;{query}&rdquo;
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
