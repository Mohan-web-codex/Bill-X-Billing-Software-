'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Check,
  Clock,
  Copy,
  FileDown,
  Keyboard,
  Loader2,
  Minus,
  PauseCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  buildUpiUri,
  calculateCartTotals,
  formatINR,
  formatInvoiceNumber,
  getIndianFiscalYearShort,
  toPaise,
} from '@billix/shared';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { usePos } from '@/components/pos/PosContext';
import {
  buildWhatsAppShareUrl,
  downloadInvoicePdf,
  printFormattedReceipt,
  type PrintableInvoiceData,
} from '@/components/pos/ThermalReceipt';
import { ApiError, billingApi, opsApi } from '@/lib/api';
import {
  findLocalProductByBarcode,
  posDb,
  searchLocalProducts,
  type LocalCategory,
  type LocalCustomer,
  type LocalHeldCart,
  type LocalProduct,
} from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { executeRealTimePrint } from '@/lib/printer-engine';

interface CartItemState {
  product: LocalProduct;
  quantityStr: string;
  lineDiscountPaise: number;
}

export default function BillingPage() {
  const {
    store,
    settings,
    printers,
    activePrinter,
    setActivePrinterId,
    templates,
    activeTemplate,
    setActiveTemplateId,
    terminalId,
    terminalCode,
    isStandalone,
    syncTick,
    refreshPendingCount,
  } = usePos();
  const { t } = useI18n();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeBufferRef = useRef<{ chars: string; lastTime: number }>({ chars: '', lastTime: 0 });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [categories, setCategories] = useState<LocalCategory[]>([]);
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [customers, setCustomers] = useState<LocalCustomer[]>([]);
  const [heldCarts, setHeldCarts] = useState<LocalHeldCart[]>([]);
  const [heldSheetOpen, setHeldSheetOpen] = useState(false);

  const [cart, setCart] = useState<CartItemState[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [cartDiscountRupees, setCartDiscountRupees] = useState<string>('0');
  const [holdLabel, setHoldLabel] = useState('');
  const [processing, setProcessing] = useState(false);
  const [lastPrintedInvoice, setLastPrintedInvoice] = useState<PrintableInvoiceData | null>(null);

  const [qrModalState, setQrModalState] = useState<{
    open: boolean;
    upiUri: string;
    invoice: PrintableInvoiceData | null;
  }>({ open: false, upiUri: '', invoice: null });
  const [copiedVpa, setCopiedVpa] = useState(false);

  const loadCatalogAndHeld = useCallback(async () => {
    if (!store?.id) return;
    const [cats, prods, custs, holds] = await Promise.all([
      posDb.categories.where('storeId').equals(store.id).toArray(),
      searchLocalProducts(store.id, searchQuery, selectedCategory),
      posDb.customers.where('storeId').equals(store.id).toArray(),
      posDb.heldCarts.where('storeId').equals(store.id).toArray(),
    ]);
    setCategories(cats);
    setProducts(prods);
    setCustomers(custs);
    setHeldCarts(holds);
  }, [searchQuery, selectedCategory, store?.id]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('q');
      if (q) setSearchQuery(q);
    }
  }, []);

  useEffect(() => {
    void loadCatalogAndHeld();
  }, [loadCatalogAndHeld, syncTick]);

  // Refresh customer & held carts from server when online
  useEffect(() => {
    if (!store?.id || isStandalone || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    void opsApi
      .listCustomers()
      .then((r) => posDb.customers.bulkPut(r.customers as unknown as LocalCustomer[]))
      .catch(() => undefined);
    void billingApi
      .listHeldCarts()
      .then((r) => posDb.heldCarts.bulkPut(r.heldCarts as unknown as LocalHeldCart[]))
      .catch(() => undefined);
  }, [isStandalone, store?.id]);

  const addToCart = useCallback((product: LocalProduct, incrementBy = 1) => {
    if (product.currentStockQty <= 0) {
      toast.error(`"${product.name}" is out of stock`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        const nextQty = Number((Number(existing.quantityStr) + incrementBy).toFixed(3));
        if (nextQty > product.currentStockQty) {
          toast.warning(`Only ${product.currentStockQty} ${product.unitType} available`);
          return prev;
        }
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantityStr: String(nextQty) } : c,
        );
      }
      return [...prev, { product, quantityStr: String(incrementBy), lineDiscountPaise: 0 }];
    });
  }, []);

  const updateCartQty = useCallback((productId: string, nextStr: string) => {
    setCart((prev) => {
      if (nextStr === '') {
        return prev.map((c) => (c.product.id === productId ? { ...c, quantityStr: '' } : c));
      }
      if (!/^\d+(\.\d{0,3})?$/.test(nextStr)) return prev;
      return prev.map((c) => {
        if (c.product.id !== productId) return c;
        const num = Number(nextStr);
        if (!c.product.allowDecimalQty && nextStr.includes('.')) return c;
        if (num > c.product.currentStockQty) {
          toast.warning(`Max stock: ${c.product.currentStockQty}`);
          return c;
        }
        return { ...c, quantityStr: nextStr };
      });
    });
  }, []);

  const removeCartItem = useCallback((productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  }, []);

  const cartTotals = useMemo(() => {
    const validItems = cart.filter((c) => Number(c.quantityStr) > 0);
    if (validItems.length === 0) return null;
    let cartDiscountPaise = 0;
    try {
      cartDiscountPaise = cartDiscountRupees.trim() ? toPaise(cartDiscountRupees) : 0;
    } catch {
      cartDiscountPaise = 0;
    }
    return calculateCartTotals({
      taxMode: store?.taxMode ?? 'INCLUSIVE',
      paymentMode: 'CASH',
      cartDiscountPaise: Math.max(0, cartDiscountPaise),
      items: validItems.map((c) => ({
        productId: c.product.id,
        name: c.product.name,
        sku: c.product.sku,
        hsnCode: c.product.hsnCode,
        unitPricePaise: c.product.sellingPricePaise,
        quantity: c.quantityStr,
        taxRateBps: c.product.taxRateBps,
        lineDiscountPaise: c.lineDiscountPaise,
      })),
    });
  }, [cart, cartDiscountRupees, store?.taxMode]);

  const handleHoldBill = useCallback(async () => {
    if (!store?.id || cart.length === 0) {
      toast.info('Add items to cart before holding');
      return;
    }
    const label = holdLabel.trim() || `Walk-in #${heldCarts.length + 1}`;
    const items = cart.map((c) => ({
      productId: c.product.id,
      sku: c.product.sku,
      name: c.product.name,
      unitPricePaise: c.product.sellingPricePaise,
      taxRateBps: c.product.taxRateBps,
      quantity: Number(c.quantityStr) > 0 ? c.quantityStr : '1',
      lineDiscountPaise: c.lineDiscountPaise,
    }));

    const localHold: LocalHeldCart = {
      id: crypto.randomUUID(),
      storeId: store.id,
      terminalId,
      label,
      itemsJson: items,
      updatedAt: new Date().toISOString(),
    };

    try {
      if (!isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        const res = (await billingApi.saveHeldCart({
          storeId: store.id,
          terminalId,
          label,
          items,
        })) as { heldCart: LocalHeldCart };
        await posDb.heldCarts.put(res.heldCart);
      } else {
        await posDb.heldCarts.put(localHold);
      }
      setCart([]);
      setHoldLabel('');
      await loadCatalogAndHeld();
      toast.success(`Held bill "${label}"`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not hold bill');
    }
  }, [cart, heldCarts.length, holdLabel, isStandalone, loadCatalogAndHeld, store?.id, terminalId]);

  const handleResumeHeldCart = useCallback(
    async (held: LocalHeldCart) => {
      if (!store?.id) return;
      const storeProducts = await posDb.products.where('storeId').equals(store.id).toArray();
      const prodMap = new Map(storeProducts.map((p) => [p.id, p]));
      const restored: CartItemState[] = [];
      for (const it of held.itemsJson) {
        const prod = prodMap.get(it.productId);
        if (prod) {
          restored.push({
            product: prod,
            quantityStr: String(it.quantity),
            lineDiscountPaise: it.lineDiscountPaise ?? 0,
          });
        }
      }
      setCart(restored);
      await posDb.heldCarts.delete(held.id);
      if (!isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        await billingApi.deleteHeldCart(held.id).catch(() => undefined);
      }
      setHeldSheetOpen(false);
      await loadCatalogAndHeld();
      toast.success(`Resumed "${held.label}"`);
    },
    [isStandalone, loadCatalogAndHeld, store?.id],
  );

  const handleDeleteHeldCart = useCallback(
    async (heldId: string) => {
      await posDb.heldCarts.delete(heldId);
      if (!isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        await billingApi.deleteHeldCart(heldId).catch(() => undefined);
      }
      await loadCatalogAndHeld();
      toast.success('Held bill discarded');
    },
    [isStandalone, loadCatalogAndHeld],
  );

  const finalizeCheckout = useCallback(
    async (paymentMode: 'CASH' | 'QR_ONLINE') => {
      if (!store || !cartTotals || cart.length === 0) {
        toast.info('Cart is empty');
        return;
      }
      const validItems = cart.filter((c) => Number(c.quantityStr) > 0);
      if (validItems.length === 0) return;

      setProcessing(true);
      const idempotencyKey = `bill-${terminalCode}-${crypto.randomUUID()}`;

      try {
        let finalizedInvoice: PrintableInvoiceData;
        let upiUri = '';

        const canCallServer =
          !isStandalone && typeof navigator !== 'undefined' && navigator.onLine;

        if (canCallServer) {
          const res = await billingApi.createInvoice({
            storeId: store.id,
            terminalId,
            idempotencyKey,
            paymentMode,
            customerId: selectedCustomerId || null,
            cartDiscountPaise: cartTotals.cartDiscountPaise,
            items: validItems.map((c) => ({
              productId: c.product.id,
              quantity: c.quantityStr,
              lineDiscountPaise: c.lineDiscountPaise,
            })),
          });
          const inv = res.invoice as Record<string, unknown>;
          finalizedInvoice = {
            invoiceNumber: String(inv.invoiceNumber),
            createdAt: String(inv.createdAt),
            paymentMode,
            subtotalPaise: Number(inv.subtotalPaise),
            taxPaise: Number(inv.taxPaise),
            discountPaise: Number(inv.discountPaise),
            totalPaise: Number(inv.totalPaise),
            items: (inv.items as PrintableInvoiceData['items']) ?? [],
          };
          upiUri = res.upiUri ?? '';

          // Update local Dexie stock immediately for sub-10ms accuracy
          await posDb.transaction('rw', posDb.products, async () => {
            for (const c of validItems) {
              const p = await posDb.products.get(c.product.id);
              if (p) {
                await posDb.products.update(p.id, {
                  currentStockQty: Math.max(
                    0,
                    Number((p.currentStockQty - Number(c.quantityStr)).toFixed(3)),
                  ),
                });
              }
            }
          });
        } else {
          // Offline / Standalone local Dexie checkout
          const existingOfflineCount = await posDb.offlineInvoices
            .where('storeId')
            .equals(store.id)
            .count();
          const invoiceNumber = formatInvoiceNumber({
            terminalCode,
            fiscalYearShort: getIndianFiscalYearShort(),
            sequence: existingOfflineCount + 1,
          });
          const nowIso = new Date().toISOString();

          await posDb.transaction('rw', [posDb.offlineInvoices, posDb.products], async () => {
            await posDb.offlineInvoices.put({
              idempotencyKey,
              storeId: store.id,
              terminalId,
              invoiceNumber,
              paymentMode,
              customerId: selectedCustomerId || null,
              cartDiscountPaise: cartTotals.cartDiscountPaise,
              subtotalPaise: cartTotals.subtotalPaise,
              taxPaise: cartTotals.taxPaise,
              totalPaise: cartTotals.totalPaise,
              items: cartTotals.items.map((it) => ({
                productId: it.productId,
                name: it.name,
                sku: it.sku,
                quantity: String(it.quantity),
                unitPricePaise: it.unitPricePaise,
                taxRateBps: it.taxRateBps,
                lineDiscountPaise: it.discountPaise,
                lineTotalPaise: it.lineTotalPaise,
              })),
              createdAt: nowIso,
              syncStatus: 'pending',
            });
            for (const c of validItems) {
              const p = await posDb.products.get(c.product.id);
              if (p) {
                await posDb.products.update(p.id, {
                  currentStockQty: Math.max(
                    0,
                    Number((p.currentStockQty - Number(c.quantityStr)).toFixed(3)),
                  ),
                });
              }
            }
          });

          await refreshPendingCount();
          finalizedInvoice = {
            invoiceNumber,
            createdAt: nowIso,
            paymentMode,
            subtotalPaise: cartTotals.subtotalPaise,
            taxPaise: cartTotals.taxPaise,
            discountPaise: cartTotals.discountPaise,
            totalPaise: cartTotals.totalPaise,
            items: cartTotals.items.map((it) => ({
              itemNameSnapshot: it.name,
              skuSnapshot: it.sku,
              quantity: it.quantity,
              unitPricePaiseSnapshot: it.unitPricePaise,
              lineTotalPaise: it.lineTotalPaise,
            })),
          };
          if (paymentMode === 'QR_ONLINE' && cartTotals.totalPaise > 0) {
            upiUri = buildUpiUri({
              vpa: store.upiVpa,
              payeeName: store.name,
              amountPaise: cartTotals.totalPaise,
              invoiceNumber,
            });
          }
        }

        setCart([]);
        setCartDiscountRupees('0');
        setSelectedCustomerId('');
        await loadCatalogAndHeld();

        if (paymentMode === 'CASH') {
          setLastPrintedInvoice(finalizedInvoice);
          toast.success(`Cash Bill ${finalizedInvoice.invoiceNumber} finalized`);
          void executeRealTimePrint({
            printer: activePrinter,
            template: activeTemplate,
            store,
            settings,
            invoice: finalizedInvoice,
            isStandalone,
            onSystemPrintFallback: (receipt) => printFormattedReceipt(receipt),
          }).then((outcome) => {
            toast.info(outcome.message);
          });
        } else {
          setLastPrintedInvoice(finalizedInvoice);
          setQrModalState({
            open: true,
            upiUri,
            invoice: finalizedInvoice,
          });
        }
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Checkout failed');
      } finally {
        setProcessing(false);
      }
    },
    [
      activePrinter,
      activeTemplate,
      cart,
      cartTotals,
      isStandalone,
      loadCatalogAndHeld,
      refreshPendingCount,
      selectedCustomerId,
      settings,
      store,
      terminalCode,
      terminalId,
    ],
  );

  // Global USB Barcode Scanner & Keyboard Shortcuts (F2/F4/F8/F9/F10)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInputFocused = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );

      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      const isTextAreaOrSelect =
        target && (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (!isTextAreaOrSelect && !qrModalState.open && !heldSheetOpen) {
        if (e.key === 'F4') {
          e.preventDefault();
          void handleHoldBill();
          return;
        }
        if (e.key === 'F8') {
          e.preventDefault();
          void finalizeCheckout('CASH');
          return;
        }
        if (e.key === 'F9') {
          e.preventDefault();
          void finalizeCheckout('QR_ONLINE');
          return;
        }
        if (e.key === 'F10' && lastPrintedInvoice && store) {
          e.preventDefault();
          void executeRealTimePrint({
            printer: activePrinter,
            template: activeTemplate,
            store,
            settings,
            invoice: lastPrintedInvoice,
            isStandalone,
            onSystemPrintFallback: (receipt) => printFormattedReceipt(receipt),
          }).then((outcome) => toast.info(outcome.message));
          return;
        }
      }

      if (isInputFocused) return;

      const now = Date.now();
      if (e.key === 'Enter' && barcodeBufferRef.current.chars.length >= 4) {
        const scanned = barcodeBufferRef.current.chars;
        barcodeBufferRef.current = { chars: '', lastTime: 0 };
        if (store?.id) {
          void findLocalProductByBarcode(store.id, scanned).then((prod) => {
            if (prod) {
              addToCart(prod, 1);
              toast.success(`Scanned: ${prod.name}`);
            } else {
              toast.error(`No product found for barcode "${scanned}"`);
            }
          });
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (now - barcodeBufferRef.current.lastTime > 80) {
          barcodeBufferRef.current.chars = e.key;
        } else {
          barcodeBufferRef.current.chars += e.key;
        }
        barcodeBufferRef.current.lastTime = now;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePrinter,
    activeTemplate,
    addToCart,
    finalizeCheckout,
    handleHoldBill,
    heldSheetOpen,
    isStandalone,
    lastPrintedInvoice,
    qrModalState.open,
    settings,
    store,
  ]);

  function handleSearchEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || !store?.id) return;
    const exactMatch = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === searchQuery.trim().toLowerCase()) ||
        p.sku.toLowerCase() === searchQuery.trim().toLowerCase(),
    );
    if (exactMatch) {
      e.preventDefault();
      addToCart(exactMatch, 1);
      setSearchQuery('');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Catalog Search & Product Grid matching billing.png */}
      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchEnter}
              placeholder={t('bill.searchPlaceholder')}
              className="h-11 rounded-2xl border-slate-200 bg-white pl-10 text-sm shadow-sm focus-visible:border-[#344ABF] focus-visible:ring-[#344ABF]/20"
            />
          </div>

          <Sheet open={heldSheetOpen} onOpenChange={setHeldSheetOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                className="h-11 rounded-2xl border-slate-200 bg-white font-semibold shadow-sm hover:border-[#344ABF]/40"
              >
                <Clock className="mr-2 h-4 w-4 text-[#344ABF]" />
                {t('bill.heldBills')} ({heldCarts.length})
              </Button>
            </SheetTrigger>
            <SheetContent className="w-full sm:max-w-md">
              <SheetHeader>
                <SheetTitle>Parked / Held Bills</SheetTitle>
              </SheetHeader>
              <div className="mt-5 space-y-3">
                {heldCarts.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    No held carts yet. Press F4 or &quot;Hold Bill&quot; to park a cart.
                  </p>
                ) : (
                  heldCarts.map((hc) => (
                    <div
                      key={hc.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[#E4E7F1] bg-[#FCFCFE] p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900">{hc.label}</p>
                        <p className="text-xs text-slate-500">
                          {hc.itemsJson.length} item(s) •{' '}
                          {new Date(hc.updatedAt).toLocaleTimeString('en-IN')}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          size="sm"
                          onClick={() => void handleResumeHeldCart(hc)}
                          className="rounded-xl bg-[#344ABF] text-white hover:bg-[#2a3ca6]"
                        >
                          Resume
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete held bill ${hc.label}`}
                          onClick={() => void handleDeleteHeldCart(hc.id)}
                          className="rounded-xl px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>

        {/* Active Printer + Template & Keyboard Shortcut Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E4E7F1] bg-[#FCFCFE] px-3.5 py-2 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Keyboard className="h-3.5 w-3.5 text-[#344ABF]" />
              POS Ready
            </span>
            {printers.length > 0 && (
              <select
                aria-label="Active Counter Printer"
                value={activePrinter?.id ?? ''}
                onChange={(e) => setActivePrinterId(e.target.value || null)}
                className="h-7 rounded-lg border border-[#E4E7F1] bg-[#F5F6FA] px-2 text-[11px] font-semibold text-slate-700 focus:border-[#344ABF] focus:outline-none"
              >
                {printers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.connectionType} • {p.paperWidth})
                  </option>
                ))}
              </select>
            )}
            {templates.length > 0 && (
              <select
                aria-label="Active Receipt Template"
                value={activeTemplate?.id ?? ''}
                onChange={(e) => setActiveTemplateId(e.target.value || null)}
                className="h-7 rounded-lg border border-[#E4E7F1] bg-[#F5F6FA] px-2 text-[11px] font-semibold text-slate-700 focus:border-[#344ABF] focus:outline-none"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.language.toUpperCase()})
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { k: 'F2', label: 'Search' },
              { k: 'F4', label: 'Hold' },
              { k: 'F8', label: 'Cash' },
              { k: 'F9', label: 'QR' },
            ].map((hk) => (
              <span key={hk.k} className="inline-flex items-center gap-1">
                <kbd className="rounded border border-[#E4E7F1] bg-[#F5F6FA] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                  {hk.k}
                </kbd>
                <span>{hk.label}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
              selectedCategory === 'all'
                ? 'bg-[#212121] text-white shadow-xs'
                : 'border border-[#E4E7F1] bg-[#FCFCFE] text-slate-600 hover:border-[#344ABF]/35 hover:bg-white'
            }`}
          >
            {t('bill.allProducts')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                selectedCategory === cat.id
                  ? 'bg-[#212121] text-white shadow-xs'
                  : 'border border-[#E4E7F1] bg-[#FCFCFE] text-slate-600 hover:border-[#344ABF]/35 hover:bg-white'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {products.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="No matching counter items"
            description="No active products match your search or category filter. Clear filters or add inventory items."
            actionLabel={searchQuery || selectedCategory !== 'all' ? 'Clear Filters' : 'Manage Inventory'}
            onAction={
              searchQuery || selectedCategory !== 'all'
                ? () => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }
                : undefined
            }
            actionHref={searchQuery || selectedCategory !== 'all' ? undefined : '/inventory'}
            className="bg-white"
          />
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((prod) => {
              const inCart = cart.find((c) => c.product.id === prod.id);
              const isOut = prod.currentStockQty <= 0;
              const isLow = !isOut && prod.currentStockQty <= prod.effectiveLowStockThreshold;
              return (
                <div
                  key={prod.id}
                  className={`flex flex-col justify-between rounded-[20px] border p-4 transition-all duration-150 hover:-translate-y-0.5 ${
                    inCart
                      ? 'border-[#344ABF]/65 bg-white shadow-[0_8px_22px_rgba(52,74,191,0.10)] ring-1 ring-[#344ABF]/15'
                      : 'border-[#E4E7F1] bg-[#FCFCFE] shadow-[0_2px_10px_rgba(30,28,36,0.03)] hover:border-[#344ABF]/40 hover:bg-white hover:shadow-[0_6px_18px_rgba(30,28,36,0.06)]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Badge
                        variant="secondary"
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                          isOut
                            ? 'bg-rose-50 text-rose-700'
                            : isLow
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#E9EDFC] text-[#344ABF]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isOut ? 'bg-rose-500' : isLow ? 'bg-amber-500' : 'bg-[#344ABF]'
                          }`}
                        />
                        {prod.currentStockQty} {prod.unitType}
                      </Badge>
                      <span className="font-mono text-[10px] font-medium text-slate-400">
                        {prod.sku}
                      </span>
                    </div>
                    <h3 className="mt-3 line-clamp-2 text-[14px] font-bold leading-snug text-[#141418]">
                      {prod.name}
                    </h3>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-mono text-base font-bold tabular-nums text-[#141418]">
                        {formatINR(prod.sellingPricePaise)}
                      </span>
                      {prod.mrpPaise > prod.sellingPricePaise && (
                        <span className="font-mono text-xs tabular-nums text-[#9E9E9E] line-through">
                          {formatINR(prod.mrpPaise)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4">
                    {inCart ? (
                      <div className="flex items-center justify-between rounded-xl bg-[#344ABF] px-2 py-1 text-white shadow-xs">
                        <button
                          type="button"
                          aria-label={`Decrease ${prod.name}`}
                          onClick={() => {
                            const next = Number((Number(inCart.quantityStr) - 1).toFixed(3));
                            if (next <= 0) removeCartItem(prod.id);
                            else updateCartQty(prod.id, String(next));
                          }}
                          className="rounded-lg p-1.5 transition-colors hover:bg-white/15 active:scale-95"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="font-mono text-sm font-bold tabular-nums">
                          {inCart.quantityStr} {prod.unitType}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${prod.name}`}
                          onClick={() => addToCart(prod, 1)}
                          className="rounded-lg p-1.5 transition-colors hover:bg-white/15 active:scale-95"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isOut}
                        onClick={() => addToCart(prod, 1)}
                        className="h-9 w-full rounded-xl border-[#344ABF]/40 bg-white text-xs font-semibold text-[#344ABF] transition-all hover:border-[#344ABF] hover:bg-[#344ABF] hover:text-white active:scale-[0.98]"
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" /> Add to Order
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Sticky Cart Details & Two-Mode Checkout (Cash / QR Online) */}
      <div className="lg:col-span-4">
        <div className="sticky top-20 flex flex-col rounded-[24px] border border-[#E4E7F1] bg-[#FCFCFE] p-5 shadow-[0_10px_30px_rgba(30,28,36,0.06)]">
          <div className="flex items-center justify-between border-b border-[#EAECF3] pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">{t('bill.cartDetails')}</h2>
                {cart.length > 0 && (
                  <Badge className="rounded-full bg-[#344ABF] text-[10px] font-bold text-white hover:bg-[#344ABF]">
                    {cart.length}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Hold (F4) • Cash (F8) • QR (F9)
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Clear All
              </button>
            )}
          </div>

          {/* Cart Items */}
          <div className="my-4 max-h-[290px] space-y-2.5 overflow-y-auto pr-1">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-slate-400">
                <ShoppingCart className="mb-2 h-8 w-8 opacity-40" />
                <p className="text-xs">{t('bill.emptyCart')}</p>
              </div>
            ) : (
              cart.map((item) => (
                <div
                  key={item.product.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-[#F5F6FA] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-900">{item.product.name}</p>
                    <p className="font-mono text-[11px] tabular-nums text-slate-500">
                      {formatINR(item.product.sellingPricePaise)} / {item.product.unitType}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {item.product.allowDecimalQty ? (
                      <Input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Quantity for ${item.product.name}`}
                        value={item.quantityStr}
                        onChange={(e) => updateCartQty(item.product.id, e.target.value)}
                        onBlur={() => {
                          const parsed = Number(item.quantityStr);
                          if (!Number.isFinite(parsed) || parsed <= 0) {
                            updateCartQty(item.product.id, '1');
                          } else {
                            updateCartQty(item.product.id, String(Number(parsed.toFixed(3))));
                          }
                        }}
                        className="h-8 w-20 rounded-lg bg-white text-center font-mono text-xs tabular-nums"
                      />
                    ) : (
                      <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Number(item.quantityStr) - 1;
                            if (next <= 0) removeCartItem(item.product.id);
                            else updateCartQty(item.product.id, String(next));
                          }}
                          className="px-2 py-1 text-slate-600 hover:bg-slate-50"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="px-2 font-mono text-xs font-bold tabular-nums">
                          {item.quantityStr}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(item.product, 1)}
                          className="px-2 py-1 text-slate-600 hover:bg-slate-50"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${item.product.name}`}
                      onClick={() => removeCartItem(item.product.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Optional Customer & Cart Discount */}
          <div className="space-y-2.5 border-t border-slate-100 pt-3">
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Customer"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="Discount (₹)"
                value={cartDiscountRupees}
                onChange={(e) => setCartDiscountRupees(e.target.value)}
                className="h-9 rounded-xl border-slate-200 font-mono text-xs tabular-nums"
              />
            </div>

            <div className="flex gap-2">
              <Input
                placeholder="Park note (optional)"
                value={holdLabel}
                onChange={(e) => setHoldLabel(e.target.value)}
                className="h-9 rounded-xl border-slate-200 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cart.length === 0}
                onClick={() => void handleHoldBill()}
                className="h-9 shrink-0 rounded-xl border-slate-200 text-xs font-semibold"
              >
                <PauseCircle className="mr-1.5 h-3.5 w-3.5" />
                {t('bill.holdBill')}
              </Button>
            </div>
          </div>

          {/* Totals Summary */}
          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>{t('bill.subtotal')}</span>
              <span className="font-mono tabular-nums">
                {formatINR(cartTotals?.subtotalPaise ?? 0)}
              </span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>{t('bill.tax')}</span>
              <span className="font-mono tabular-nums">
                {formatINR(cartTotals?.taxPaise ?? 0)}
              </span>
            </div>
            {(cartTotals?.discountPaise ?? 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>{t('bill.discount')}</span>
                <span className="font-mono tabular-nums">
                  -{formatINR(cartTotals?.discountPaise ?? 0)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
              <span>{t('bill.grandTotal')}</span>
              <span className="font-mono text-xl tabular-nums">
                {formatINR(cartTotals?.totalPaise ?? 0)}
              </span>
            </div>
          </div>

          {/* Strictly Two-Mode Checkout Only (NO Split Payments, NO Change Calculator) */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              disabled={processing || cart.length === 0}
              onClick={() => void finalizeCheckout('CASH')}
              className="h-12 rounded-xl bg-[#212121] text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.99]"
            >
              {processing ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Banknote className="mr-1.5 h-4 w-4" />
              )}
              {t('bill.cash')}
            </Button>
            <Button
              type="button"
              disabled={processing || cart.length === 0}
              onClick={() => void finalizeCheckout('QR_ONLINE')}
              className="h-12 rounded-xl bg-[#344ABF] text-sm font-semibold text-white transition-transform hover:bg-[#2a3ca6] active:scale-[0.99]"
            >
              {processing ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <QrCode className="mr-1.5 h-4 w-4" />
              )}
              {t('bill.qrOnline')}
            </Button>
          </div>
        </div>
      </div>

      {/* Dynamic UPI QR Payment Modal with Confirm & Print Bill directly below */}
      <Dialog
        open={qrModalState.open}
        onOpenChange={(open) => setQrModalState((s) => ({ ...s, open }))}
      >
        <DialogContent className="rounded-3xl sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-1 inline-flex items-center gap-1.5 rounded-full bg-[#DBD3F5]/70 px-3 py-1 text-xs font-semibold text-[#344ABF]">
              <QrCode className="h-3.5 w-3.5" />
              {store?.name || 'Merchant UPI'}
            </div>
            <DialogTitle className="text-center text-xl font-bold text-slate-900">
              Scan &amp; Pay via UPI
            </DialogTitle>
            <DialogDescription className="text-center">
              Bill{' '}
              <span className="font-mono font-semibold text-slate-900">
                {qrModalState.invoice?.invoiceNumber}
              </span>{' '}
              • Exact amount locked in QR
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center space-y-4 py-1">
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              {qrModalState.upiUri ? (
                <QRCodeSVG value={qrModalState.upiUri} size={210} level="M" includeMargin />
              ) : (
                <div className="flex h-[210px] w-[210px] items-center justify-center text-xs text-slate-400">
                  Zero-amount invoice
                </div>
              )}
            </div>

            <div className="w-full rounded-2xl bg-[#F5F6FA] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Exact Amount Due
              </p>
              <p className="mt-0.5 font-mono text-3xl font-bold tabular-nums text-slate-900">
                {formatINR(qrModalState.invoice?.totalPaise ?? 0)}
              </p>
              {store?.upiVpa && (
                <div className="mt-2 flex items-center justify-center gap-2">
                  <span className="font-mono text-xs text-slate-600">{store.upiVpa}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(store.upiVpa);
                      setCopiedVpa(true);
                      toast.success('UPI ID copied');
                      setTimeout(() => setCopiedVpa(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedVpa ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedVpa ? 'Copied' : 'Copy VPA'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button
              type="button"
              onClick={() => {
                if (qrModalState.invoice && store) {
                  void executeRealTimePrint({
                    printer: activePrinter,
                    template: activeTemplate,
                    store,
                    settings,
                    invoice: qrModalState.invoice,
                    isStandalone,
                    onSystemPrintFallback: (receipt) => printFormattedReceipt(receipt),
                  }).then((outcome) => {
                    toast.info(outcome.message);
                  });
                }
                setQrModalState({ open: false, upiUri: '', invoice: null });
              }}
              className="h-12 w-full rounded-xl bg-[#344ABF] text-sm font-semibold text-white shadow-sm hover:bg-[#2a3ca6]"
            >
              <Printer className="mr-2 h-4 w-4" />
              {t('bill.confirmPrint')}
            </Button>

            {qrModalState.invoice && store && (
              <div className="grid w-full grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const url = buildWhatsAppShareUrl(qrModalState.invoice!, store);
                    window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                  className="rounded-xl text-xs"
                >
                  <Share2 className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
                  WhatsApp Share
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => downloadInvoicePdf(qrModalState.invoice!, store)}
                  className="rounded-xl text-xs"
                >
                  <FileDown className="mr-1.5 h-3.5 w-3.5 text-[#344ABF]" />
                  Download PDF
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
