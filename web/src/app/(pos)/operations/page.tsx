'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock3,
  FileText,
  IndianRupee,
  Loader2,
  Plus,
  Printer,
  Receipt,
  UserPlus,
} from 'lucide-react';
import { customerCreateSchema, formatINR, toPaise } from '@billix/shared';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePos } from '@/components/pos/PosContext';
import { ApiError, opsApi } from '@/lib/api';
import { posDb, type LocalCustomer } from '@/lib/db';
import { useI18n } from '@/lib/i18n';

interface ShiftView {
  id: string;
  openingCashPaise: number;
  expectedCashPaise: number;
  countedCashPaise?: number | null;
  cashSalesPaise?: number;
  qrSalesPaise?: number;
  pettyCashTotalPaise?: number;
  variancePaise?: number | null;
  invoiceCount?: number;
  openedAt: string;
  closedAt?: string | null;
  pettyCash?: Array<{ id: string; amountPaise: number; note: string; createdAt: string }>;
}

interface CustomerView {
  id: string;
  name: string;
  phone: string;
  creditBalancePaise: number;
  khataEntries?: Array<{
    id: string;
    amountPaise: number;
    type: 'DEBIT' | 'PAYMENT';
    note: string;
    createdAt: string;
  }>;
}

export default function OperationsPage() {
  const { store, terminalId, isStandalone, syncTick } = usePos();
  const { t } = useI18n();

  const [loading, setLoading] = useState(true);
  const [currentShift, setCurrentShift] = useState<ShiftView | null>(null);
  const [shiftHistory, setShiftHistory] = useState<ShiftView[]>([]);
  const [customers, setCustomers] = useState<CustomerView[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');

  // Forms
  const [openingFloatRupees, setOpeningFloatRupees] = useState('1000');
  const [pettyRupees, setPettyRupees] = useState('');
  const [pettyNote, setPettyNote] = useState('');
  const [countedCashRupees, setCountedCashRupees] = useState('');
  const [zReportModal, setZReportModal] = useState<ShiftView | null>(null);

  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');

  const [khataModal, setKhataModal] = useState<{
    open: boolean;
    customer: CustomerView | null;
    type: 'DEBIT' | 'PAYMENT';
  }>({ open: false, customer: null, type: 'PAYMENT' });
  const [statementModal, setStatementModal] = useState<{
    open: boolean;
    customer: CustomerView | null;
    loading: boolean;
    entries: Array<{
      id: string;
      amountPaise: number;
      type: 'DEBIT' | 'PAYMENT';
      note: string;
      createdAt: string;
    }>;
  }>({ open: false, customer: null, loading: false, entries: [] });
  const [khataAmountRupees, setKhataAmountRupees] = useState('');
  const [khataNote, setKhataNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [custErrors, setCustErrors] = useState<Record<string, string>>({});
  const [custFormError, setCustFormError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!store?.id) return;
    setLoading(true);
    try {
      if (isStandalone || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const localCusts = await posDb.customers.where('storeId').equals(store.id).toArray();
        setCustomers(localCusts);
        setCurrentShift(null);
        setShiftHistory([]);
        return;
      }

      const [shiftRes, custRes] = await Promise.all([
        opsApi.currentShift(),
        opsApi.listCustomers(customerSearch),
      ]);
      setCurrentShift(shiftRes.currentShift as unknown as ShiftView | null);
      setShiftHistory(shiftRes.history as unknown as ShiftView[]);
      setCustomers(custRes.customers as unknown as CustomerView[]);
    } catch {
      const localCusts = await posDb.customers.where('storeId').equals(store.id).toArray();
      setCustomers(localCusts);
    } finally {
      setLoading(false);
    }
  }, [customerSearch, isStandalone, store?.id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, syncTick]);

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    if (!store?.id) return;
    if (isStandalone) {
      toast.info('Shifts sync when connected to online store backend');
      return;
    }
    setSubmitting(true);
    try {
      await opsApi.openShift({
        storeId: store.id,
        terminalId,
        openingCashPaise: toPaise(openingFloatRupees || '0'),
      });
      toast.success('Shift opened');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to open shift');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddPettyCash(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShift) return;
    setSubmitting(true);
    try {
      await opsApi.addPettyCash({
        shiftId: currentShift.id,
        amountPaise: toPaise(pettyRupees),
        note: pettyNote.trim(),
      });
      toast.success('Petty cash recorded');
      setPettyRupees('');
      setPettyNote('');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to record petty cash');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShift) return;
    setSubmitting(true);
    try {
      const res = await opsApi.closeShift({
        shiftId: currentShift.id,
        countedCashPaise: toPaise(countedCashRupees || '0'),
      });
      setZReportModal(res.zReport as unknown as ShiftView);
      setCountedCashRupees('');
      toast.success('Shift closed — Z-Report generated');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to close shift');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!store?.id) return;
    setCustFormError(null);
    const parsed = customerCreateSchema.safeParse({
      storeId: store.id,
      name: custName.trim(),
      phone: custPhone.trim(),
    });
    if (!parsed.success) {
      setCustErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setCustErrors({});
    setSubmitting(true);
    try {
      if (isStandalone) {
        await posDb.customers.put({
          id: crypto.randomUUID(),
          storeId: store.id,
          name: parsed.data.name,
          phone: parsed.data.phone,
          creditBalancePaise: 0,
        } satisfies LocalCustomer);
      } else {
        await opsApi.createCustomer({
          storeId: store.id,
          name: parsed.data.name,
          phone: parsed.data.phone,
        });
      }
      toast.success('Customer added');
      setCustName('');
      setCustPhone('');
      setNewCustomerOpen(false);
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError) {
        setCustErrors(err.fieldErrors);
        setCustFormError(err.message);
      } else {
        setCustFormError('Unable to add customer');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleKhataSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!khataModal.customer) return;
    setSubmitting(true);
    try {
      await opsApi.addKhataEntry(khataModal.customer.id, {
        amountPaise: toPaise(khataAmountRupees),
        type: khataModal.type,
        note: khataNote.trim() || `${khataModal.type} entry`,
      });
      toast.success('Khata entry recorded');
      setKhataModal({ open: false, customer: null, type: 'PAYMENT' });
      setKhataAmountRupees('');
      setKhataNote('');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to record Khata entry');
    } finally {
      setSubmitting(false);
    }
  }

  async function openCustomerStatement(cust: CustomerView) {
    setStatementModal({
      open: true,
      customer: cust,
      loading: true,
      entries: cust.khataEntries ?? [],
    });
    if (isStandalone) {
      setStatementModal((s) => ({ ...s, loading: false }));
      return;
    }
    try {
      const res = await opsApi.getCustomerKhata(cust.id);
      setStatementModal({
        open: true,
        customer: cust,
        loading: false,
        entries: res.entries,
      });
    } catch {
      setStatementModal((s) => ({ ...s, loading: false }));
    }
  }

  function printZReportReceipt(report: ShiftView) {
    if (typeof window === 'undefined') return;
    const variance =
      report.variancePaise ?? (report.countedCashPaise ?? 0) - report.expectedCashPaise;
    const win = window.open('', '_blank', 'width=420,height=640');
    if (!win) return;
    const safeStore = (store?.name || 'Billix Store').replace(/[<>&"]/g, '');
    win.document.open();
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>Z-Report</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font-family: ui-monospace, monospace; width: 74mm; margin: 0 auto; font-size: 11px; color: #111; }
  .center { text-align: center; }
  .line { border-top: 1px dashed #333; margin: 8px 0; }
  .row { display: flex; justify-content: space-between; margin: 3px 0; }
  .bold { font-weight: bold; }
</style></head><body>
  <div class="center bold" style="font-size:14px">${safeStore}</div>
  <div class="center">END-OF-SHIFT Z-REPORT</div>
  <div class="line"></div>
  <div class="row"><span>Opened:</span><span>${new Date(report.openedAt).toLocaleString('en-IN')}</span></div>
  ${report.closedAt ? `<div class="row"><span>Closed:</span><span>${new Date(report.closedAt).toLocaleString('en-IN')}</span></div>` : ''}
  <div class="line"></div>
  <div class="row"><span>Opening Float</span><span>${formatINR(report.openingCashPaise)}</span></div>
  <div class="row"><span>Cash Sales</span><span>${formatINR(report.cashSalesPaise ?? 0)}</span></div>
  <div class="row"><span>QR (Online) Sales</span><span>${formatINR(report.qrSalesPaise ?? 0)}</span></div>
  <div class="row"><span>Petty Cash Out</span><span>-${formatINR(report.pettyCashTotalPaise ?? 0)}</span></div>
  <div class="line"></div>
  <div class="row bold"><span>Expected Cash</span><span>${formatINR(report.expectedCashPaise)}</span></div>
  <div class="row bold"><span>Counted Cash</span><span>${formatINR(report.countedCashPaise ?? 0)}</span></div>
  <div class="row bold"><span>Variance</span><span>${formatINR(variance)}</span></div>
  <div class="line"></div>
  <div class="center" style="font-size:10px">Generated via Bill-X (Billix) POS</div>
</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 200);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('ops.title')}</h1>
        <p className="text-sm text-slate-500">
          Cash drawer opening float, petty cash, Z-Report reconciliation &amp; customer Khata ledger
        </p>
      </div>

      <Tabs defaultValue="shifts" className="w-full">
        <TabsList className="rounded-xl bg-white p-1 border border-slate-200">
          <TabsTrigger value="shifts" className="rounded-lg text-xs font-semibold">
            <Clock3 className="mr-1.5 h-3.5 w-3.5" /> Shift &amp; Z-Report
          </TabsTrigger>
          <TabsTrigger value="khata" className="rounded-lg text-xs font-semibold">
            <BookOpen className="mr-1.5 h-3.5 w-3.5" /> Customer Khata
          </TabsTrigger>
        </TabsList>

        <TabsContent value="shifts" className="mt-5 space-y-5">
          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-white" />
          ) : !currentShift ? (
            <Card className="billix-card max-w-lg border-[#E4E7F1] bg-[#FCFCFE]">
              <CardHeader>
                <CardTitle className="text-lg font-bold">Open Register Shift</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleOpenShift} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Opening Cash Float (₹)</Label>
                    <Input
                      required
                      type="number"
                      step="0.01"
                      value={openingFloatRupees}
                      onChange={(e) => setOpeningFloatRupees(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={submitting || isStandalone}
                    className="w-full rounded-xl bg-[#344ABF]"
                  >
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Open Shift on Terminal
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="billix-card border-[#E4E7F1] bg-[#FCFCFE] lg:col-span-7">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-lg font-bold">Active Shift Summary</CardTitle>
                    <p className="text-xs text-slate-500">
                      Opened {new Date(currentShift.openedAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <Badge className="rounded-full bg-emerald-50 text-emerald-700">OPEN</Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-[#F5F6FA] p-3.5">
                      <p className="text-xs text-slate-500">Opening Float</p>
                      <p className="font-mono text-lg font-bold tabular-nums">
                        {formatINR(currentShift.openingCashPaise)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F6FA] p-3.5">
                      <p className="text-xs text-slate-500">Cash Sales</p>
                      <p className="font-mono text-lg font-bold tabular-nums">
                        {formatINR(currentShift.cashSalesPaise ?? 0)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F6FA] p-3.5">
                      <p className="text-xs text-slate-500">QR (Online) Sales</p>
                      <p className="font-mono text-lg font-bold tabular-nums">
                        {formatINR(currentShift.qrSalesPaise ?? 0)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#222026] p-3.5 text-white">
                      <p className="text-xs text-slate-300">Expected Drawer Cash</p>
                      <p className="font-mono text-lg font-bold tabular-nums">
                        {formatINR(currentShift.expectedCashPaise)}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleAddPettyCash} className="space-y-2 pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      {['Tea & Snacks', 'Carry Bags', 'Courier / Delivery', 'Cleaning', 'Misc'].map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setPettyNote(preset)}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                              pettyNote === preset
                                ? 'border-[#344ABF] bg-[#E9EDFC] text-[#344ABF]'
                                : 'border-[#E4E7F1] bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {preset}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        required
                        type="number"
                        step="0.01"
                        placeholder="Petty Cash ₹"
                        value={pettyRupees}
                        onChange={(e) => setPettyRupees(e.target.value)}
                        className="w-36"
                      />
                      <Input
                        required
                        placeholder="Expense note (tea, bags, etc.)"
                        value={pettyNote}
                        onChange={(e) => setPettyNote(e.target.value)}
                        className="flex-1"
                      />
                      <Button type="submit" variant="outline" disabled={submitting}>
                        <Plus className="mr-1 h-4 w-4" /> Log Expense
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <Card className="billix-card border-[#E4E7F1] bg-[#FCFCFE] lg:col-span-5">
                <CardHeader>
                  <CardTitle className="text-lg font-bold">Close Shift &amp; Z-Report</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCloseShift} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Counted Cash in Drawer (₹) *</Label>
                      <Input
                        required
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={countedCashRupees}
                        onChange={(e) => setCountedCashRupees(e.target.value)}
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-xl bg-[#222026] text-white"
                    >
                      <Receipt className="mr-2 h-4 w-4" /> Close Shift &amp; Print Z-Report
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}

          {shiftHistory.length > 0 && (
            <Card className="rounded-2xl border-slate-200 bg-white">
              <CardHeader>
                <CardTitle className="text-base font-bold">Recent Z-Reports</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {shiftHistory.map((s) => {
                  const variance = (s.countedCashPaise ?? 0) - s.expectedCashPaise;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setZReportModal(s)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F6FA] px-4 py-3 text-left text-xs transition-colors hover:bg-[#EAECF5]"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          Closed {s.closedAt ? new Date(s.closedAt).toLocaleString('en-IN') : ''}
                        </p>
                        <p className="font-mono tabular-nums text-slate-500">
                          Opening: {formatINR(s.openingCashPaise)} • Expected:{' '}
                          {formatINR(s.expectedCashPaise)}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="font-bold text-slate-900">
                          Counted: {formatINR(s.countedCashPaise ?? 0)}
                        </p>
                        <Badge
                          className={
                            variance === 0
                              ? 'mt-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-50'
                              : variance > 0
                                ? 'mt-1 bg-indigo-50 text-[#344ABF] hover:bg-indigo-50'
                                : 'mt-1 bg-rose-50 text-rose-700 hover:bg-rose-50'
                          }
                        >
                          {variance === 0
                            ? 'Exact Match (₹0.00)'
                            : variance > 0
                              ? `Excess +${formatINR(variance)}`
                              : `Short ${formatINR(variance)}`}
                        </Badge>
                      </div>
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="khata" className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Input
              placeholder="Search customers by name or phone..."
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              className="max-w-sm rounded-xl bg-white"
            />
            <Button
              onClick={() => setNewCustomerOpen(true)}
              className="rounded-xl bg-[#222026] text-xs font-semibold"
            >
              <UserPlus className="mr-1.5 h-4 w-4" /> Add Customer
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {customers.map((c) => (
              <Card key={c.id} className="rounded-2xl border-slate-200 bg-white">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-slate-900">{c.name}</h3>
                      <p className="font-mono text-xs text-slate-500">{c.phone}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] uppercase text-slate-400">Khata Balance</p>
                      <p
                        className={`font-mono text-lg font-bold ${
                          c.creditBalancePaise > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(c.creditBalancePaise)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void openCustomerStatement(c)}
                      className="rounded-xl text-xs"
                    >
                      <FileText className="mr-1 h-3.5 w-3.5 text-slate-600" /> Statement
                    </Button>
                    {!isStandalone && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setKhataModal({ open: true, customer: c, type: 'DEBIT' })}
                          className="rounded-xl text-xs"
                        >
                          <IndianRupee className="mr-1 h-3.5 w-3.5 text-amber-600" /> Add Due
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setKhataModal({ open: true, customer: c, type: 'PAYMENT' })}
                          className="rounded-xl bg-[#344ABF] text-xs"
                        >
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Payment
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Z-Report Modal */}
      <Dialog open={Boolean(zReportModal)} onOpenChange={() => setZReportModal(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>End-of-Shift Z-Report</DialogTitle>
          </DialogHeader>
          {zReportModal && (
            <div className="space-y-3">
              <div className="space-y-2 rounded-xl bg-slate-50 p-4 font-mono text-xs tabular-nums">
                <div className="flex justify-between">
                  <span>Opening Float</span>
                  <span>{formatINR(zReportModal.openingCashPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Cash Sales</span>
                  <span>{formatINR(zReportModal.cashSalesPaise ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>QR Sales</span>
                  <span>{formatINR(zReportModal.qrSalesPaise ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Petty Cash Out</span>
                  <span>-{formatINR(zReportModal.pettyCashTotalPaise ?? 0)}</span>
                </div>
                <div className="flex justify-between border-t pt-2 font-bold">
                  <span>Expected Cash</span>
                  <span>{formatINR(zReportModal.expectedCashPaise)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Counted Cash</span>
                  <span>{formatINR(zReportModal.countedCashPaise ?? 0)}</span>
                </div>
                <div className="flex justify-between border-t pt-2 font-bold">
                  <span>Variance</span>
                  <span>
                    {formatINR(
                      zReportModal.variancePaise ??
                        (zReportModal.countedCashPaise ?? 0) - zReportModal.expectedCashPaise,
                    )}
                  </span>
                </div>
              </div>
              <Button
                type="button"
                onClick={() => printZReportReceipt(zReportModal)}
                className="w-full rounded-xl bg-[#222026] text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Print Z-Report Summary
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Customer Khata Statement Modal */}
      <Dialog
        open={statementModal.open}
        onOpenChange={(open) => setStatementModal((s) => ({ ...s, open }))}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Khata Statement — {statementModal.customer?.name}</DialogTitle>
          </DialogHeader>
          {statementModal.customer && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-[#F5F6FA] px-4 py-3 text-xs">
                <div>
                  <p className="text-slate-500">Current Balance</p>
                  <p className="font-mono text-base font-bold tabular-nums text-slate-900">
                    {formatINR(statementModal.customer.creditBalancePaise)}
                  </p>
                </div>
                <span className="font-mono text-slate-500">{statementModal.customer.phone}</span>
              </div>

              {statementModal.loading ? (
                <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
              ) : statementModal.entries.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No Khata credit or payment entries recorded yet.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {statementModal.entries.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between rounded-xl border border-[#E4E7F1] bg-white px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            className={
                              e.type === 'DEBIT'
                                ? 'bg-amber-50 text-amber-800 hover:bg-amber-50'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-50'
                            }
                          >
                            {e.type === 'DEBIT' ? 'DUE +' : 'PAID -'}
                          </Badge>
                          <span className="truncate font-medium text-slate-800">{e.note}</span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {new Date(e.createdAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-bold tabular-nums ${
                          e.type === 'DEBIT' ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {e.type === 'DEBIT' ? '+' : '-'}
                        {formatINR(e.amountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Customer Modal */}
      <Dialog
        open={newCustomerOpen}
        onOpenChange={(open) => {
          setNewCustomerOpen(open);
          if (!open) {
            setCustErrors({});
            setCustFormError(null);
          }
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New Khata Customer</DialogTitle>
          </DialogHeader>
          {custFormError && <InlineAlert variant="error" message={custFormError} />}
          <form noValidate onSubmit={handleCreateCustomer} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Name *</Label>
              <Input
                value={custName}
                aria-invalid={Boolean(custErrors.name)}
                onChange={(e) => {
                  setCustName(e.target.value);
                  if (custErrors.name) setCustErrors((p) => ({ ...p, name: '' }));
                }}
                className={fieldInputClass(Boolean(custErrors.name), 'rounded-xl')}
              />
              <FormFieldError error={custErrors.name} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Indian Mobile *</Label>
              <Input
                placeholder="9840012345"
                value={custPhone}
                aria-invalid={Boolean(custErrors.phone)}
                onChange={(e) => {
                  setCustPhone(e.target.value);
                  if (custErrors.phone) setCustErrors((p) => ({ ...p, phone: '' }));
                }}
                className={fieldInputClass(Boolean(custErrors.phone), 'rounded-xl tabular-nums')}
              />
              <FormFieldError error={custErrors.phone} />
            </div>
            <SubmitButton
              loading={submitting}
              loadingText="Saving..."
              className="w-full rounded-xl bg-[#222026] text-white"
            >
              Save Customer
            </SubmitButton>
          </form>
        </DialogContent>
      </Dialog>

      {/* Khata Debit / Payment Modal */}
      <Dialog
        open={khataModal.open}
        onOpenChange={(open) => setKhataModal((s) => ({ ...s, open }))}
      >
        <DialogContent className="sm:max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {khataModal.type === 'DEBIT' ? 'Add Credit Due' : 'Record Khata Payment'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleKhataSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Amount (₹) *</Label>
              <Input
                required
                type="number"
                step="0.01"
                value={khataAmountRupees}
                onChange={(e) => setKhataAmountRupees(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Note</Label>
              <Input value={khataNote} onChange={(e) => setKhataNote(e.target.value)} />
            </div>
            <Button type="submit" disabled={submitting} className="w-full rounded-xl bg-[#344ABF]">
              Save Khata Entry
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
