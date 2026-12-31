'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  FileDown,
  Printer,
  RotateCcw,
  Search,
  Share2,
} from 'lucide-react';
import { formatINR, toPaise, voidInvoiceSchema, type PaymentMode } from '@billix/shared';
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
import {
  extractZodFieldErrors,
  fieldInputClass,
  FormFieldError,
  InlineAlert,
  SubmitButton,
} from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { usePos } from '@/components/pos/PosContext';
import {
  buildWhatsAppShareUrl,
  downloadInvoicePdf,
  printFormattedReceipt,
  ThermalReceiptPreview,
  type PrintableInvoiceData,
} from '@/components/pos/ThermalReceipt';
import { ApiError, billingApi } from '@/lib/api';
import { posDb } from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { executeRealTimePrint } from '@/lib/printer-engine';

interface TxInvoiceRow extends PrintableInvoiceData {
  id: string;
  status: string;
  terminalCode: string;
  isPendingSync?: boolean;
  creditNotes?: Array<{
    id: string;
    reason: string;
    refundAmountPaise: number;
    createdAt: string;
  }>;
  items: Array<{
    productId: string;
    itemNameSnapshot: string;
    skuSnapshot: string;
    unitPricePaiseSnapshot: number;
    taxRateBpsSnapshot: number;
    quantity: number;
    lineTotalPaise: number;
  }>;
}

export default function TransactionsPage() {
  const { store, settings, activePrinter, activeTemplate, isStandalone, syncTick } = usePos();
  const { t, tBill } = useI18n();

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'COMPLETED' | 'PARTIAL_RETURN' | 'VOIDED'>(
    'ALL',
  );
  const [modeFilter, setModeFilter] = useState<'ALL' | PaymentMode>('ALL');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<TxInvoiceRow[]>([]);
  const [selected, setSelected] = useState<TxInvoiceRow | null>(null);

  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [managerPin, setManagerPin] = useState('');

  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnAmountRupees, setReturnAmountRupees] = useState('');
  const [returnItemQtys, setReturnItemQtys] = useState<Record<string, string>>({});
  const [gstSupplyType, setGstSupplyType] = useState<'INTRA' | 'INTER'>('INTRA');
  const [submitting, setSubmitting] = useState(false);
  const [modalErrors, setModalErrors] = useState<Record<string, string>>({});
  const [modalFormError, setModalFormError] = useState<string | null>(null);

  const loadInvoices = useCallback(async () => {
    if (!store?.id) return;
    setLoading(true);
    try {
      const offlineRows = await posDb.offlineInvoices.where('storeId').equals(store.id).toArray();
      const mappedOffline: TxInvoiceRow[] = offlineRows
        .filter((o) => o.syncStatus !== 'synced')
        .map((o) => ({
          id: o.idempotencyKey,
          invoiceNumber: o.invoiceNumber,
          status: 'COMPLETED',
          paymentMode: o.paymentMode,
          subtotalPaise: o.subtotalPaise,
          taxPaise: o.taxPaise,
          discountPaise: o.cartDiscountPaise,
          totalPaise: o.totalPaise,
          customerName: 'Walk-in Customer',
          terminalCode: 'W1',
          createdAt: o.createdAt,
          isPendingSync: true,
          items: o.items.map((it) => ({
            productId: it.productId,
            itemNameSnapshot: it.name,
            skuSnapshot: it.sku,
            unitPricePaiseSnapshot: it.unitPricePaise,
            taxRateBpsSnapshot: it.taxRateBps,
            quantity: Number(it.quantity),
            lineTotalPaise: it.lineTotalPaise,
          })),
        }));

      let serverRows: TxInvoiceRow[] = [];
      if (!isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const res = await billingApi.listInvoices({
            limit: 100,
            ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
            ...(modeFilter !== 'ALL' ? { paymentMode: modeFilter } : {}),
            ...(fromDate ? { from: fromDate } : {}),
            ...(toDate ? { to: `${toDate}T23:59:59.999Z` } : {}),
            ...(search.trim() ? { search: search.trim() } : {}),
          });
          serverRows = res.invoices.map((inv) => {
            const term = inv.terminal as { code?: string } | undefined;
            const cust = inv.customer as { name?: string } | undefined;
            return {
              id: String(inv.id),
              invoiceNumber: String(inv.invoiceNumber),
              status: String(inv.status),
              paymentMode: inv.paymentMode as PaymentMode,
              subtotalPaise: Number(inv.subtotalPaise),
              taxPaise: Number(inv.taxPaise),
              discountPaise: Number(inv.discountPaise),
              totalPaise: Number(inv.totalPaise),
              customerName: cust?.name ?? 'Walk-in Customer',
              terminalCode: term?.code ?? 'W1',
              createdAt: String(inv.createdAt),
              creditNotes: (inv.creditNotes as TxInvoiceRow['creditNotes']) ?? [],
              items: (inv.items as TxInvoiceRow['items']) ?? [],
            };
          });
        } catch {
          const cached = await posDb.invoicesCache.where('storeId').equals(store.id).toArray();
          serverRows = cached.map((c) => ({
            id: c.id,
            invoiceNumber: c.invoiceNumber,
            status: c.status,
            paymentMode: c.paymentMode,
            subtotalPaise: c.subtotalPaise,
            taxPaise: c.taxPaise,
            discountPaise: c.discountPaise,
            totalPaise: c.totalPaise,
            customerName: c.customerName ?? 'Walk-in Customer',
            terminalCode: 'W1',
            createdAt: c.createdAt,
            items: c.items.map((it) => ({
              ...it,
              taxRateBpsSnapshot: it.taxRateBpsSnapshot ?? 0,
            })),
          }));
        }
      }

      setInvoices([...mappedOffline, ...serverRows]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, isStandalone, modeFilter, search, statusFilter, store?.id, toDate]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices, syncTick]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (modeFilter !== 'ALL' && inv.paymentMode !== modeFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.customerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [invoices, modeFilter, search, statusFilter]);

  async function handleVoidInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setModalFormError(null);
    const parsed = voidInvoiceSchema.safeParse({
      reason: voidReason.trim(),
      managerPin: managerPin.trim(),
    });
    if (!parsed.success) {
      setModalErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setModalErrors({});
    setSubmitting(true);
    try {
      await billingApi.voidInvoice(selected.id, parsed.data);
      toast.success(`Invoice ${selected.invoiceNumber} voided & stock reversed`);
      setVoidDialogOpen(false);
      setVoidReason('');
      setManagerPin('');
      setSelected(null);
      await loadInvoices();
    } catch (err) {
      if (err instanceof ApiError) {
        setModalErrors(err.fieldErrors);
        setModalFormError(err.message);
      } else {
        setModalFormError('Unable to void invoice');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function openReturnModal(inv: TxInvoiceRow) {
    const initialQtys: Record<string, string> = {};
    for (const it of inv.items) {
      initialQtys[it.productId] = '0';
    }
    setReturnItemQtys(initialQtys);
    setReturnAmountRupees((inv.totalPaise / 100).toFixed(2));
    setReturnReason('');
    setManagerPin('');
    setModalErrors({});
    setModalFormError(null);
    setReturnDialogOpen(true);
  }

  function updateReturnItemQty(productId: string, qtyStr: string) {
    if (!selected) return;
    const nextMap = { ...returnItemQtys, [productId]: qtyStr };
    setReturnItemQtys(nextMap);

    let totalRefundPaise = 0;
    for (const it of selected.items) {
      const q = Number(nextMap[it.productId] || '0');
      const sold = Number(it.quantity) || 1;
      if (Number.isFinite(q) && q > 0) {
        const clamped = Math.min(sold, q);
        totalRefundPaise += Math.round((it.lineTotalPaise * clamped) / sold);
      }
    }
    if (totalRefundPaise > 0) {
      setReturnAmountRupees((totalRefundPaise / 100).toFixed(2));
    }
  }

  async function handleReturnInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setModalFormError(null);
    if (returnReason.trim().length < 3) {
      setModalErrors({ reason: 'Return reason must be at least 3 characters' });
      return;
    }
    if (!/^\d{4,6}$/.test(managerPin.trim())) {
      setModalErrors({ managerPin: 'Manager PIN must be 4 to 6 digits' });
      return;
    }

    const returnedItems: Array<{ productId: string; quantity: string }> = [];
    for (const it of selected.items) {
      const qStr = (returnItemQtys[it.productId] || '0').trim();
      const qNum = Number(qStr);
      if (Number.isFinite(qNum) && qNum > 0) {
        if (qNum > Number(it.quantity)) {
          setModalFormError(`Return qty for "${it.itemNameSnapshot}" exceeds sold qty (${it.quantity}).`);
          return;
        }
        returnedItems.push({ productId: it.productId, quantity: String(Number(qNum.toFixed(3))) });
      }
    }

    let refundAmountPaise = 0;
    try {
      refundAmountPaise = toPaise(returnAmountRupees);
    } catch {
      setModalFormError('Enter a valid refund amount in ₹');
      return;
    }
    if (refundAmountPaise <= 0 || refundAmountPaise > selected.totalPaise) {
      setModalFormError('Refund amount must be between ₹0.01 and the invoice grand total.');
      return;
    }

    setModalErrors({});
    setSubmitting(true);
    try {
      await billingApi.returnInvoice(selected.id, {
        reason: returnReason.trim(),
        refundAmountPaise,
        managerPin: managerPin.trim(),
        ...(returnedItems.length > 0 ? { items: returnedItems } : {}),
      });
      toast.success(`Credit note recorded for ${selected.invoiceNumber}`);
      setReturnDialogOpen(false);
      setReturnReason('');
      setReturnAmountRupees('');
      setReturnItemQtys({});
      setManagerPin('');
      setSelected(null);
      await loadInvoices();
    } catch (err) {
      if (err instanceof ApiError) {
        setModalErrors(err.fieldErrors);
        setModalFormError(err.message);
      } else {
        setModalFormError('Unable to record return');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('tx.title')}</h1>
          <p className="text-sm text-slate-500">
            Immutable snapshotted bills • Reprint or PIN-authorized Void / Credit Note
          </p>
        </div>
      </div>

      {/* Status Tabs & Search Filters matching transaction(history).png */}
      <div className="billix-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#F5F6FA] p-1">
          {(['ALL', 'COMPLETED', 'PARTIAL_RETURN', 'VOIDED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                statusFilter === st
                  ? 'bg-[#344ABF] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? 'All Status' : st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bill # or customer..."
              className="h-9 rounded-xl border-[#E4E7F1] bg-[#FCFCFE] pl-8 text-xs"
            />
          </div>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'ALL' | PaymentMode)}
            className="h-9 rounded-xl border border-[#E4E7F1] bg-[#FCFCFE] px-2.5 text-xs font-medium text-slate-700"
          >
            <option value="ALL">All Modes</option>
            <option value="CASH">Cash</option>
            <option value="QR_ONLINE">QR (Online)</option>
          </select>
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 w-36 rounded-xl border-[#E4E7F1] bg-[#FCFCFE] text-xs"
          />
          <Input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 w-36 rounded-xl border-[#E4E7F1] bg-[#FCFCFE] text-xs"
          />
        </div>
      </div>

      {/* Transaction Cards Grid matching transaction(history).png */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching invoices"
          description="Adjust your date range, status tab, or search term—or finalize a new bill in Billing."
          actionLabel={search || statusFilter !== 'ALL' || modeFilter !== 'ALL' ? 'Clear Filters' : 'New Bill'}
          onAction={
            search || statusFilter !== 'ALL' || modeFilter !== 'ALL'
              ? () => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setModeFilter('ALL');
                  setFromDate('');
                  setToDate('');
                }
              : undefined
          }
          actionHref={search || statusFilter !== 'ALL' || modeFilter !== 'ALL' ? undefined : '/billing'}
          className="bg-white"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((inv) => (
            <button
              key={inv.id}
              type="button"
              onClick={() => setSelected(inv)}
              className="flex flex-col justify-between rounded-[20px] border border-[#E4E7F1] bg-[#FCFCFE] p-5 text-left shadow-[0_2px_10px_rgba(30,28,36,0.03)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#344ABF]/45 hover:bg-white hover:shadow-[0_8px_22px_rgba(30,28,36,0.06)]"
            >
              <div className="flex w-full items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#344ABF]">
                    {inv.invoiceNumber}
                  </span>
                  <span className="text-xs text-slate-400">Terminal {inv.terminalCode}</span>
                  {inv.isPendingSync && (
                    <Badge className="bg-amber-50 text-amber-800 hover:bg-amber-50">
                      Pending Sync
                    </Badge>
                  )}
                </div>
                <Badge
                  className={
                    inv.status === 'VOIDED'
                      ? 'rounded-full bg-rose-50 text-rose-700 hover:bg-rose-50'
                      : inv.status === 'PARTIAL_RETURN'
                        ? 'rounded-full bg-amber-50 text-amber-800 hover:bg-amber-50'
                        : 'rounded-full bg-[#E9EDFC] text-[#344ABF] hover:bg-[#E9EDFC]'
                  }
                >
                  {inv.status}
                </Badge>
              </div>

              <div className="mt-3 flex w-full items-center justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#141418]">
                    {inv.items[0]?.itemNameSnapshot || 'Invoice'}
                    {inv.items.length > 1 ? ` +${inv.items.length - 1} more` : ''}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {inv.items.length} item(s) snapshotted
                  </p>
                </div>
                <div className="pl-4 text-right">
                  <p className="font-mono text-lg font-bold tabular-nums text-[#141418]">
                    {formatINR(inv.totalPaise)}
                  </p>
                </div>
              </div>

              <div className="mt-3.5 grid w-full grid-cols-3 gap-2 border-t border-dashed border-[#E4E7F1] pt-3 text-[11px]">
                <div className="min-w-0">
                  <p className="text-slate-400">Order Date</p>
                  <p className="truncate font-semibold text-slate-700">
                    {new Date(inv.createdAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Customer</p>
                  <p className="truncate font-semibold text-slate-700">{inv.customerName}</p>
                </div>
                <div className="text-right">
                  <p className="text-slate-400">Payment</p>
                  <p
                    className={`font-bold ${
                      inv.paymentMode === 'CASH' ? 'text-slate-700' : 'text-[#344ABF]'
                    }`}
                  >
                    {inv.paymentMode === 'CASH' ? 'CASH' : 'QR (ONLINE)'}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Invoice Preview Drawer */}
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Invoice {selected?.invoiceNumber}</SheetTitle>
          </SheetHeader>

          {selected && store && (
            <div className="mt-5 space-y-5">
              <div className="rounded-2xl border border-[#E4E7F1] bg-[#F5F6FA] p-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-600">GST &amp; Tax Breakup</span>
                    <div className="inline-flex rounded-lg bg-white p-0.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setGstSupplyType('INTRA')}
                        className={`rounded-md px-1.5 py-0.5 font-semibold ${
                          gstSupplyType === 'INTRA' ? 'bg-[#344ABF] text-white' : 'text-slate-500'
                        }`}
                      >
                        CGST+SGST
                      </button>
                      <button
                        type="button"
                        onClick={() => setGstSupplyType('INTER')}
                        className={`rounded-md px-1.5 py-0.5 font-semibold ${
                          gstSupplyType === 'INTER' ? 'bg-[#344ABF] text-white' : 'text-slate-500'
                        }`}
                      >
                        IGST
                      </button>
                    </div>
                  </div>
                  <Badge
                    className={
                      selected.status === 'VOIDED'
                        ? 'bg-rose-100 text-rose-800 hover:bg-rose-100'
                        : selected.status === 'PARTIAL_RETURN'
                          ? 'bg-amber-100 text-amber-800 hover:bg-amber-100'
                          : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100'
                    }
                  >
                    {selected.status}
                  </Badge>
                </div>
                <div className="mt-2.5 space-y-1.5 tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Taxable Subtotal</span>
                    <span className="font-mono">{formatINR(selected.subtotalPaise)}</span>
                  </div>
                  {gstSupplyType === 'INTRA' ? (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>CGST (50%)</span>
                        <span className="font-mono">
                          {formatINR(Math.round(selected.taxPaise / 2))}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>SGST (50%)</span>
                        <span className="font-mono">
                          {formatINR(selected.taxPaise - Math.round(selected.taxPaise / 2))}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-slate-600">
                      <span>IGST (100%)</span>
                      <span className="font-mono">{formatINR(selected.taxPaise)}</span>
                    </div>
                  )}
                  {selected.discountPaise > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono">-{formatINR(selected.discountPaise)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatINR(selected.totalPaise)}</span>
                  </div>
                </div>
                {selected.creditNotes && selected.creditNotes.length > 0 && (
                  <div className="mt-3 border-t border-slate-200 pt-2.5">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                      Credit Notes / Reversals
                    </p>
                    {selected.creditNotes.map((cn) => (
                      <div key={cn.id} className="flex justify-between text-[11px] text-rose-700">
                        <span className="truncate">{cn.reason}</span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatINR(cn.refundAmountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <ThermalReceiptPreview
                invoice={selected}
                store={store}
                settings={{
                  billPaperWidth:
                    activeTemplate?.paperWidth ?? settings?.billPaperWidth ?? '80mm',
                  billHeaderText:
                    activeTemplate?.headerTitle ?? settings?.billHeaderText ?? '',
                  billFooterText:
                    activeTemplate?.footerText ?? settings?.billFooterText ?? '',
                  showLogo: activeTemplate?.showLogo ?? settings?.showLogo ?? true,
                  showGstin: activeTemplate?.showGstin ?? settings?.showGstin ?? true,
                  showSku: settings?.showSku ?? false,
                }}
                language={activeTemplate?.language ?? settings?.billLanguage}
                subHeader={activeTemplate?.subHeader}
                showHsn={activeTemplate?.showHsn ?? false}
                showTaxBreakup={activeTemplate?.showTaxBreakup ?? true}
                tBill={tBill}
              />

              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  onClick={() =>
                    void executeRealTimePrint({
                      printer: activePrinter,
                      template: activeTemplate,
                      store,
                      settings,
                      invoice: selected,
                      isStandalone,
                      onSystemPrintFallback: (receipt) => printFormattedReceipt(receipt),
                    }).then((outcome) => toast.info(outcome.message))
                  }
                  className="rounded-xl bg-[#222026] text-xs"
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" /> Reprint
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => downloadInvoicePdf(selected, store)}
                  className="rounded-xl text-xs"
                >
                  <FileDown className="mr-1.5 h-3.5 w-3.5" /> PDF
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    window.open(buildWhatsAppShareUrl(selected, store), '_blank', 'noopener,noreferrer')
                  }
                  className="rounded-xl text-xs"
                >
                  <Share2 className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> Share
                </Button>
              </div>

              {!selected.isPendingSync && !isStandalone && selected.status !== 'VOIDED' && (
                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openReturnModal(selected)}
                    className="rounded-xl border-amber-300 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Partial Return
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      setModalErrors({});
                      setModalFormError(null);
                      setVoidDialogOpen(true);
                    }}
                    className="rounded-xl text-xs font-semibold"
                  >
                    <Ban className="mr-1.5 h-3.5 w-3.5" /> Void Invoice (PIN)
                  </Button>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Manager-PIN Void Modal */}
      <Dialog open={voidDialogOpen} onOpenChange={setVoidDialogOpen}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Void Invoice {selected?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              Reverses all sold items back into StockLedger and creates a CreditNote audit record.
            </DialogDescription>
          </DialogHeader>
          {modalFormError && <InlineAlert variant="error" message={modalFormError} />}
          <form noValidate onSubmit={handleVoidInvoice} className="space-y-3.5">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Void Reason *</Label>
              <Input
                placeholder="Customer cancelled / Wrong billing"
                value={voidReason}
                aria-invalid={Boolean(modalErrors.reason)}
                onChange={(e) => {
                  setVoidReason(e.target.value);
                  if (modalErrors.reason) setModalErrors((p) => ({ ...p, reason: '' }));
                }}
                className={fieldInputClass(Boolean(modalErrors.reason), 'rounded-xl')}
              />
              <FormFieldError error={modalErrors.reason} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Manager PIN *</Label>
              <Input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="4–6 digit Manager PIN"
                value={managerPin}
                aria-invalid={Boolean(modalErrors.managerPin)}
                onChange={(e) => {
                  setManagerPin(e.target.value);
                  if (modalErrors.managerPin) setModalErrors((p) => ({ ...p, managerPin: '' }));
                }}
                className={fieldInputClass(Boolean(modalErrors.managerPin), 'rounded-xl font-mono')}
              />
              <FormFieldError error={modalErrors.managerPin} />
            </div>
            <DialogFooter>
              <SubmitButton
                variant="destructive"
                loading={submitting}
                loadingText="Voiding..."
                className="w-full rounded-xl"
              >
                Confirm Void &amp; Reverse Stock
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manager-PIN Partial Return Modal */}
      <Dialog open={returnDialogOpen} onOpenChange={setReturnDialogOpen}>
        <DialogContent className="rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Credit Note / Partial Return ({selected?.invoiceNumber})</DialogTitle>
            <DialogDescription>
              Select item quantities to restock into StockLedger (or adjust refund amount directly).
            </DialogDescription>
          </DialogHeader>
          {modalFormError && <InlineAlert variant="error" message={modalFormError} />}
          <form noValidate onSubmit={handleReturnInvoice} className="space-y-3.5">
            {selected && selected.items.length > 0 && (
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[#E4E7F1] bg-[#F5F6FA] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Select Returned Items
                </p>
                {selected.items.map((it) => (
                  <div
                    key={it.productId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{it.itemNameSnapshot}</p>
                      <p className="font-mono text-[10px] text-slate-500">
                        Sold: {it.quantity} • Total: {formatINR(it.lineTotalPaise)} • GST{' '}
                        {(it.taxRateBpsSnapshot / 100).toFixed(0)}%
                      </p>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      max={it.quantity}
                      step="0.001"
                      aria-label={`Return qty for ${it.itemNameSnapshot}`}
                      value={returnItemQtys[it.productId] ?? '0'}
                      onChange={(e) => updateReturnItemQty(it.productId, e.target.value)}
                      className="h-8 w-20 rounded-lg text-right font-mono text-xs tabular-nums"
                    />
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Refund Amount (₹) *</Label>
              <Input
                type="number"
                step="0.01"
                value={returnAmountRupees}
                onChange={(e) => setReturnAmountRupees(e.target.value)}
                className="rounded-xl font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Reason *</Label>
              <Input
                value={returnReason}
                aria-invalid={Boolean(modalErrors.reason)}
                onChange={(e) => setReturnReason(e.target.value)}
                className={fieldInputClass(Boolean(modalErrors.reason), 'rounded-xl')}
              />
              <FormFieldError error={modalErrors.reason} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Manager PIN *</Label>
              <Input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={managerPin}
                aria-invalid={Boolean(modalErrors.managerPin)}
                onChange={(e) => setManagerPin(e.target.value)}
                className={fieldInputClass(Boolean(modalErrors.managerPin), 'rounded-xl font-mono')}
              />
              <FormFieldError error={modalErrors.managerPin} />
            </div>
            <DialogFooter>
              <SubmitButton
                loading={submitting}
                loadingText="Issuing..."
                className="w-full rounded-xl bg-[#344ABF]"
              >
                Issue Credit Note
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
