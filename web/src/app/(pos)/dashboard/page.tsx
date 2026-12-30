'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Download,
  IndianRupee,
  PackageX,
  ReceiptText,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR } from '@billix/shared';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { usePos } from '@/components/pos/PosContext';
import { analyticsApi, type AnalyticsOverviewResponse } from '@/lib/api';
import { posDb } from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { exportAnalyticsPdf } from '@/lib/pdf-report';
import { cn } from '@/lib/utils';

function currentMonthStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function DashboardPage() {
  const { store, isStandalone, syncTick } = usePos();
  const { t } = useI18n();

  const [filterMode, setFilterMode] = useState<'month' | 'custom'>('month');
  const [month, setMonth] = useState<string>(currentMonthStr);
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [leaderboardBy, setLeaderboardBy] = useState<'qty' | 'revenue'>('qty');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);

  const loadOfflineAnalytics = useCallback(async () => {
    if (!store?.id) return;
    const [products, offlineInvs, cachedInvs] = await Promise.all([
      posDb.products.where('storeId').equals(store.id).toArray(),
      posDb.offlineInvoices.where('storeId').equals(store.id).toArray(),
      posDb.invoicesCache.where('storeId').equals(store.id).toArray(),
    ]);

    const combined = [
      ...offlineInvs.map((inv) => ({
        id: inv.idempotencyKey,
        invoiceNumber: inv.invoiceNumber,
        paymentMode: inv.paymentMode,
        status: 'COMPLETED',
        totalPaise: inv.totalPaise,
        customerName: 'Walk-in Customer',
        terminalCode: 'W1',
        createdAt: inv.createdAt,
        items: inv.items.map((it) => ({
          productId: it.productId,
          name: it.name,
          sku: it.sku,
          qty: Number(it.quantity),
          lineTotalPaise: it.lineTotalPaise,
        })),
      })),
      ...cachedInvs.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        paymentMode: inv.paymentMode,
        status: inv.status,
        totalPaise: inv.totalPaise,
        customerName: inv.customerName || 'Walk-in Customer',
        terminalCode: 'W1',
        createdAt: inv.createdAt,
        items: inv.items.map((it) => ({
          productId: it.productId,
          name: it.itemNameSnapshot,
          sku: it.skuSnapshot,
          qty: it.quantity,
          lineTotalPaise: it.lineTotalPaise,
        })),
      })),
    ];

    const prodMap = new Map(products.map((p) => [p.id, p]));
    let totalSalesPaise = 0;
    let totalCogs = 0;
    let cashPaise = 0;
    let qrPaise = 0;
    let cashCount = 0;
    let qrCount = 0;

    const topMap = new Map<
      string,
      { productId: string; name: string; sku: string; qtySold: number; revenuePaise: number; profitPaise: number }
    >();
    const trendMap = new Map<string, { date: string; label: string; salesPaise: number; profitPaise: number; orders: number }>();

    for (const inv of combined) {
      if (inv.status === 'VOIDED') continue;
      totalSalesPaise += inv.totalPaise;
      if (inv.paymentMode === 'CASH') {
        cashPaise += inv.totalPaise;
        cashCount += 1;
      } else {
        qrPaise += inv.totalPaise;
        qrCount += 1;
      }
      let invCogs = 0;
      for (const it of inv.items) {
        const p = prodMap.get(it.productId);
        const cost = (p?.costPricePaise ?? 0) * it.qty;
        invCogs += cost;
        const prev = topMap.get(it.productId);
        if (prev) {
          prev.qtySold += it.qty;
          prev.revenuePaise += it.lineTotalPaise;
          prev.profitPaise += it.lineTotalPaise - cost;
        } else {
          topMap.set(it.productId, {
            productId: it.productId,
            name: it.name,
            sku: it.sku,
            qtySold: it.qty,
            revenuePaise: it.lineTotalPaise,
            profitPaise: it.lineTotalPaise - cost,
          });
        }
      }
      totalCogs += invCogs;
      const dayKey = inv.createdAt.slice(0, 10);
      const b = trendMap.get(dayKey);
      if (b) {
        b.salesPaise += inv.totalPaise;
        b.profitPaise += inv.totalPaise - invCogs;
        b.orders += 1;
      } else {
        trendMap.set(dayKey, {
          date: dayKey,
          label: dayKey.slice(5),
          salesPaise: inv.totalPaise,
          profitPaise: inv.totalPaise - invCogs,
          orders: 1,
        });
      }
    }

    const lowStockItems = products
      .filter((p) => p.isActive && p.currentStockQty <= p.effectiveLowStockThreshold)
      .map((p) => ({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        categoryName: p.categoryName,
        currentStockQty: p.currentStockQty,
        threshold: p.effectiveLowStockThreshold,
      }));

    const grossProfitPaise = totalSalesPaise - totalCogs;
    const grossMarginPct = totalSalesPaise > 0 ? Number(((grossProfitPaise / totalSalesPaise) * 100).toFixed(2)) : 0;

    setData({
      period: {
        label: filterMode === 'month' ? month : `${fromDate || '...'} to ${toDate || '...'}`,
        from: new Date().toISOString(),
        to: new Date().toISOString(),
      },
      kpis: {
        totalSalesPaise,
        grossProfitPaise,
        grossMarginPct,
        totalOrders: combined.length,
        averageOrderValuePaise: combined.length > 0 ? Math.round(totalSalesPaise / combined.length) : 0,
        lowStockCount: lowStockItems.length,
        salesGrowthPct: null,
      },
      paymentSplit: { cashPaise, qrPaise, cashCount, qrCount },
      salesTrend: Array.from(trendMap.values()),
      mostPurchased: Array.from(topMap.values()),
      peakHours: [],
      lowStockItems,
      deadStock: [],
      recentInvoices: combined.slice(0, 8).map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        paymentMode: inv.paymentMode,
        status: inv.status,
        totalPaise: inv.totalPaise,
        customerName: inv.customerName,
        terminalCode: inv.terminalCode,
        itemCount: inv.items.length,
        createdAt: inv.createdAt,
      })),
    });
  }, [filterMode, fromDate, month, store?.id, toDate]);

  const fetchAnalytics = useCallback(async () => {
    if (!store?.id) return;
    setLoading(true);
    try {
      if (isStandalone || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await loadOfflineAnalytics();
        return;
      }
      const res = await analyticsApi.overview(
        filterMode === 'custom' && fromDate && toDate
          ? { from: fromDate, to: toDate }
          : { month },
      );
      setData(res);
    } catch {
      await loadOfflineAnalytics();
    } finally {
      setLoading(false);
    }
  }, [filterMode, fromDate, isStandalone, loadOfflineAnalytics, month, store?.id, toDate]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics, syncTick]);

  const sortedTopProducts = useMemo(() => {
    if (!data) return [];
    const copy = [...data.mostPurchased];
    return leaderboardBy === 'revenue'
      ? copy.sort((a, b) => b.revenuePaise - a.revenuePaise)
      : copy.sort((a, b) => b.qtySold - a.qtySold);
  }, [data, leaderboardBy]);

  const maxLeaderboardVal = useMemo(() => {
    if (sortedTopProducts.length === 0) return 1;
    return Math.max(
      1,
      ...sortedTopProducts.slice(0, 6).map((p) => (leaderboardBy === 'revenue' ? p.revenuePaise : p.qtySold)),
    );
  }, [sortedTopProducts, leaderboardBy]);

  const donutData = useMemo(() => {
    if (!data) return [];
    const cash = data.paymentSplit.cashPaise / 100;
    const qr = data.paymentSplit.qrPaise / 100;
    if (cash === 0 && qr === 0) {
      return [
        { name: 'Cash', value: 1, empty: true },
        { name: 'QR (Online)', value: 0, empty: true },
      ];
    }
    return [
      { name: 'Cash', value: cash, empty: false },
      { name: 'QR (Online)', value: qr, empty: false },
    ];
  }, [data]);

  const trendChartData = useMemo(
    () =>
      (data?.salesTrend ?? []).map((pt) => ({
        ...pt,
        salesRupees: Number((pt.salesPaise / 100).toFixed(2)),
        profitRupees: Number((pt.profitPaise / 100).toFixed(2)),
      })),
    [data],
  );

  function handleExportPdf() {
    if (!data || !store) {
      toast.info('No analytics data ready to export');
      return;
    }
    exportAnalyticsPdf({
      storeName: store.name,
      storeAddress: store.address,
      gstin: store.gstin,
      analytics: data,
    });
    toast.success('Analytics PDF report downloaded');
  }

  const growthPct = data?.kpis.salesGrowthPct ?? null;

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar matching analytics.png */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('dash.title')}</h1>
          <p className="text-sm text-slate-500">{t('dash.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setFilterMode('month')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                filterMode === 'month'
                  ? 'bg-[#222026] text-white'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('custom')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                filterMode === 'custom'
                  ? 'bg-[#222026] text-white'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              Custom Range
            </button>
          </div>

          {filterMode === 'month' ? (
            <div className="relative flex items-center">
              <Calendar className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <Input
                type="month"
                aria-label="Filter month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="h-10 w-44 rounded-xl border-slate-200 bg-white pl-9 text-sm tabular-nums"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-10 rounded-xl border-slate-200 bg-white text-xs"
              />
              <span className="text-xs text-slate-400">to</span>
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-10 rounded-xl border-slate-200 bg-white text-xs"
              />
            </div>
          )}

          <Button
            type="button"
            onClick={handleExportPdf}
            disabled={!data}
            className="h-10 rounded-xl bg-[#344ABF] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#2a3ca6]"
          >
            <Download className="mr-1.5 h-4 w-4" />
            {t('dash.exportPdf')}
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm transition-shadow hover:shadow-md">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t('dash.monthlySales')}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DBD3F5]/70 text-[#344ABF]">
                  <IndianRupee className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {formatINR(data?.kpis.totalSalesPaise ?? 0)}
                </p>
                {growthPct !== null && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                      growthPct >= 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700',
                    )}
                  >
                    {growthPct >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {growthPct >= 0 ? '+' : ''}
                    {growthPct}%
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Period: <span className="font-medium text-slate-700">{data?.period.label}</span>
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-[22px] border-none bg-[#222026] text-white shadow-[0_14px_34px_rgba(34,32,38,0.18)]">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {t('dash.grossProfit')}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                  {data?.kpis.grossMarginPct ?? 0}% Margin
                </span>
              </div>
              <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums">
                {formatINR(data?.kpis.grossProfitPaise ?? 0)}
              </p>
              {(() => {
                const cashP = data?.paymentSplit.cashPaise ?? 0;
                const qrP = data?.paymentSplit.qrPaise ?? 0;
                const tot = cashP + qrP;
                const cashPct = tot > 0 ? Math.round((cashP / tot) * 100) : 50;
                const qrPct = 100 - cashPct;
                return (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex h-3 w-full overflow-hidden rounded-md bg-white/10 p-0.5">
                      <div
                        className="h-full rounded-sm bg-[#877FC1] transition-all duration-300"
                        style={{ width: `${Math.max(8, cashPct)}%` }}
                      />
                      <div
                        className="ml-0.5 h-full rounded-sm bg-[#FCFCFE] transition-all duration-300"
                        style={{ width: `${Math.max(8, qrPct)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-medium tabular-nums text-slate-300">
                      <span>Cash {cashPct}%</span>
                      <span>QR {qrPct}%</span>
                    </div>
                  </div>
                );
              })()}
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm transition-shadow hover:shadow-md">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t('dash.totalOrders')}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  <ShoppingBag className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {data?.kpis.totalOrders ?? 0}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">
                Avg bill:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-700">
                  {formatINR(data?.kpis.averageOrderValuePaise ?? 0)}
                </span>
              </p>
            </CardContent>
          </Card>

          <Link href="/inventory?lowStock=true" className="block">
            <Card className="h-full rounded-2xl border-slate-200/80 bg-white shadow-sm transition-all hover:border-amber-300 hover:shadow-md">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {t('dash.lowStock')}
                  </span>
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {data?.kpis.lowStockCount ?? 0}
                  </p>
                  <span className="inline-flex items-center text-xs font-semibold text-[#344ABF]">
                    View items <ArrowUpRight className="ml-0.5 h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Click to review &amp; restock</p>
              </CardContent>
            </Card>
          </Link>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="billix-card lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">Sales Analytics</CardTitle>
              <p className="text-xs text-slate-500">Daily revenue &amp; gross profit (INR)</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 text-[11px] font-medium text-slate-500 sm:inline-flex">
                <span className="h-2.5 w-2.5 rounded-full bg-[#877FC1]" /> Sales
                <span className="ml-1.5 h-2.5 w-2.5 rounded-full bg-[#344ABF]" /> Profit
              </span>
              <Badge variant="secondary" className="rounded-full bg-[#DBD3F5]/70 font-mono text-[#344ABF]">
                {data?.period.label || month}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="h-72 pt-2">
            {trendChartData.length === 0 ? (
              <EmptyState
                icon={IndianRupee}
                title="No sales recorded in this period"
                description="Complete a Cash or UPI QR checkout in Billing to populate daily sales & gross profit charts."
                actionLabel="Open Billing Counter"
                actionHref="/billing"
                className="h-full border-none bg-[#F5F6FA]/60 py-6"
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendChartData}>
                  <defs>
                    <linearGradient id="billixSalesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#877FC1" stopOpacity={1} />
                      <stop offset="100%" stopColor="#DBD3F5" stopOpacity={0.85} />
                    </linearGradient>
                    <linearGradient id="billixProfitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#344ABF" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#344ABF" stopOpacity={0.35} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: '#F5F6FA' }}
                    contentStyle={{
                      backgroundColor: '#222026',
                      border: 'none',
                      borderRadius: '14px',
                      color: '#fff',
                      fontSize: '12px',
                      boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
                    }}
                    formatter={(val: number, name: string) => [
                      `₹${val.toLocaleString('en-IN')}`,
                      name,
                    ]}
                  />
                  <Bar dataKey="salesRupees" name="Sales" fill="url(#billixSalesGrad)" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="profitRupees" name="Profit" fill="url(#billixProfitGrad)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm lg:col-span-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold text-slate-900">Cash vs QR Split</CardTitle>
            <p className="text-xs text-slate-500">Two-mode tender breakdown</p>
          </CardHeader>
          <CardContent className="flex flex-col items-center">
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={76}
                    paddingAngle={4}
                  >
                    <Cell fill="#222026" />
                    <Cell fill="#877FC1" />
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#222026',
                      border: 'none',
                      borderRadius: '12px',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                    formatter={(val: number) => `₹${val.toLocaleString('en-IN')}`}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 grid w-full grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
              <div className="rounded-xl bg-[#F5F6FA] p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#222026]" />
                  Cash ({data?.paymentSplit.cashCount ?? 0})
                </div>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                  {formatINR(data?.paymentSplit.cashPaise ?? 0)}
                </p>
              </div>
              <div className="rounded-xl bg-[#F5F6FA] p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#877FC1]" />
                  QR ({data?.paymentSplit.qrCount ?? 0})
                </div>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                  {formatINR(data?.paymentSplit.qrPaise ?? 0)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Leaderboard, Peak Hours & Dead Stock */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Most Purchased Products
              </CardTitle>
              <p className="text-xs text-slate-500">Top movers by quantity or revenue</p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setLeaderboardBy('qty')}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                  leaderboardBy === 'qty' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500',
                )}
              >
                Qty
              </button>
              <button
                type="button"
                onClick={() => setLeaderboardBy('revenue')}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                  leaderboardBy === 'revenue'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500',
                )}
              >
                Revenue
              </button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {sortedTopProducts.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="No product sales yet"
                description="Top selling SKUs with gross profit and unit volume appear here after checkout."
                actionLabel="Go to Billing"
                actionHref="/billing"
                className="py-6"
              />
            ) : (
              sortedTopProducts.slice(0, 6).map((item, idx) => {
                const val = leaderboardBy === 'revenue' ? item.revenuePaise : item.qtySold;
                const pct = Math.max(6, Math.round((val / maxLeaderboardVal) * 100));
                return (
                  <div
                    key={item.productId}
                    className="rounded-xl bg-[#F5F6FA] px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#222026] font-mono text-xs font-bold text-white">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">{item.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">SKU: {item.sku}</p>
                        </div>
                      </div>
                      <div className="shrink-0 pl-3 text-right">
                        <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                          {formatINR(item.revenuePaise)}
                        </p>
                        <p className="text-[11px] tabular-nums text-slate-500">{item.qtySold} sold</p>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#344ABF] to-[#877FC1]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm lg:col-span-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold text-slate-900">
              Peak Hours &amp; Dead Stock
            </CardTitle>
            <p className="text-xs text-slate-500">
              Active rush hours &amp; slow-moving inventory (30d+)
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(data?.peakHours ?? []).filter((h) => h.hour >= 7 && h.hour <= 22)}
                >
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: number) => [`${val} order(s)`, 'Orders']}
                    contentStyle={{
                      backgroundColor: '#222026',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="orders" fill="#344ABF" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <PackageX className="h-3.5 w-3.5 text-amber-600" />
                Dead Stock ({data?.deadStock.length ?? 0})
              </p>
              {(data?.deadStock.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-400">
                  No stagnant stock items detected in the last 30 days.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {data?.deadStock.slice(0, 4).map((d) => (
                    <div
                      key={d.productId}
                      className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">{d.name}</span>
                      <span className="ml-2 shrink-0 font-mono font-semibold tabular-nums text-amber-900">
                        {d.currentStockQty} left
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity Card matching analytics.png / analytics2.png */}
      <Card className="rounded-2xl border-slate-200/80 bg-white shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ReceiptText className="h-4 w-4 text-[#344ABF]" />
              Recent Bills
            </CardTitle>
            <p className="text-xs text-slate-500">Latest counter activity for this period</p>
          </div>
          <Button asChild variant="outline" size="sm" className="rounded-xl text-xs font-semibold">
            <Link href="/transactions">View All</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {!data || data.recentInvoices.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="No bills yet for this date window"
              description="New Cash and UPI QR receipts will appear here instantaneously once finalized."
              actionLabel="Start Billing"
              actionHref="/billing"
            />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {data.recentInvoices.slice(0, 6).map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#F5F6FA] px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{inv.invoiceNumber}</span>
                      <Badge
                        className={cn(
                          'rounded-full text-[10px]',
                          inv.paymentMode === 'CASH'
                            ? 'bg-slate-200 text-slate-800 hover:bg-slate-200'
                            : 'bg-[#DBD3F5] text-[#344ABF] hover:bg-[#DBD3F5]',
                        )}
                      >
                        {inv.paymentMode === 'CASH' ? 'CASH' : 'QR'}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      {inv.customerName} • {inv.itemCount} item(s)
                    </p>
                  </div>
                  <div className="shrink-0 pl-3 text-right">
                    <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {formatINR(inv.totalPaise)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {new Date(inv.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
