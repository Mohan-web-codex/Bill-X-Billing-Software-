import { Router } from 'express';
import { InvoiceStatus, PaymentMode } from '@prisma/client';
import { analyticsOverviewQuerySchema } from '@billix/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireStore } from '../middleware/auth';
import { validateRequest } from '../middleware/validate';
import { computeEffectiveLowStockThreshold, getStoreStockMap } from './products';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireStore);

function resolveDateWindow(query: z.infer<typeof analyticsOverviewQuerySchema>) {
  const now = new Date();
  let start: Date;
  let end: Date;
  let label: string;

  if (query.from && query.to) {
    const parsedFrom = new Date(query.from);
    const parsedTo = new Date(query.to);
    start = Number.isNaN(parsedFrom.getTime())
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      : new Date(
          Date.UTC(
            parsedFrom.getUTCFullYear(),
            parsedFrom.getUTCMonth(),
            parsedFrom.getUTCDate(),
            0,
            0,
            0,
            0,
          ),
        );
    end = Number.isNaN(parsedTo.getTime())
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999))
      : new Date(
          Date.UTC(
            parsedTo.getUTCFullYear(),
            parsedTo.getUTCMonth(),
            parsedTo.getUTCDate(),
            23,
            59,
            59,
            999,
          ),
        );
    label = `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`;
  } else {
    const monthStr =
      query.month ?? `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const [yrStr, moStr] = monthStr.split('-');
    const year = Number(yrStr);
    const monthIndex = Number(moStr) - 1;
    start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999));
    label = monthStr;
  }

  const durationMs = Math.max(86_400_000, end.getTime() - start.getTime() + 1);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs + 1);

  return { start, end, prevStart, prevEnd, label };
}

analyticsRouter.get(
  '/overview',
  validateRequest({ query: analyticsOverviewQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const query = req.query as unknown as z.infer<typeof analyticsOverviewQuerySchema>;
      const window = resolveDateWindow(query);
      const deadStockSince = new Date(Date.now() - query.deadStockDays * 86_400_000);

      const dbStart = performance.now();
      const [invoices, prevAggregate, recentInvoicesRaw, products, stockMap, recentSoldProducts] =
        await Promise.all([
          prisma.invoice.findMany({
            where: {
              storeId,
              status: { not: InvoiceStatus.VOIDED },
              createdAt: { gte: window.start, lte: window.end },
            },
            select: {
              id: true,
              paymentMode: true,
              totalPaise: true,
              createdAt: true,
              items: {
                select: {
                  productId: true,
                  itemNameSnapshot: true,
                  skuSnapshot: true,
                  quantity: true,
                  costPricePaiseSnapshot: true,
                  lineTotalPaise: true,
                },
              },
              creditNotes: {
                select: { refundAmountPaise: true },
              },
            },
            orderBy: { createdAt: 'desc' },
          }),
          prisma.invoice.aggregate({
            where: {
              storeId,
              status: { not: InvoiceStatus.VOIDED },
              createdAt: { gte: window.prevStart, lte: window.prevEnd },
            },
            _sum: { totalPaise: true },
          }),
          prisma.invoice.findMany({
            where: {
              storeId,
              status: { not: InvoiceStatus.VOIDED },
              createdAt: { gte: window.start, lte: window.end },
            },
            select: {
              id: true,
              invoiceNumber: true,
              paymentMode: true,
              status: true,
              totalPaise: true,
              createdAt: true,
              customer: { select: { name: true } },
              terminal: { select: { code: true } },
              _count: { select: { items: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 10,
          }),
          prisma.product.findMany({
            where: { storeId, isActive: true },
            select: {
              id: true,
              name: true,
              sku: true,
              costPricePaise: true,
              lowStockThresholdOverride: true,
              category: { select: { name: true, lowStockThreshold: true } },
            },
          }),
          getStoreStockMap(storeId),
          prisma.invoiceItem.findMany({
            where: {
              invoice: {
                storeId,
                status: { not: InvoiceStatus.VOIDED },
                createdAt: { gte: deadStockSince },
              },
            },
            distinct: ['productId'],
            select: { productId: true },
          }),
        ]);
      res.locals.dbDurMs = Number((performance.now() - dbStart).toFixed(2));

      let totalSalesPaise = 0;
      let totalCogsPaise = 0;
      let cashPaise = 0;
      let qrPaise = 0;
      let cashCount = 0;
      let qrCount = 0;

      const trendMap = new Map<
        string,
        { date: string; label: string; salesPaise: number; profitPaise: number; orders: number }
      >();
      const productPerfMap = new Map<
        string,
        {
          productId: string;
          name: string;
          sku: string;
          qtySold: number;
          revenuePaise: number;
          costPaise: number;
        }
      >();
      const peakHours = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        orders: 0,
        salesPaise: 0,
      }));

      for (const inv of invoices) {
        const refundedPaise = inv.creditNotes.reduce((sum, cn) => sum + cn.refundAmountPaise, 0);
        const netTotalPaise = Math.max(0, inv.totalPaise - refundedPaise);
        totalSalesPaise += netTotalPaise;

        if (inv.paymentMode === PaymentMode.CASH) {
          cashPaise += netTotalPaise;
          cashCount += 1;
        } else {
          qrPaise += netTotalPaise;
          qrCount += 1;
        }

        let invCogs = 0;
        for (const item of inv.items) {
          const qty = Number(item.quantity);
          const itemCost = Math.round(item.costPricePaiseSnapshot * qty);
          invCogs += itemCost;

          const existingProd = productPerfMap.get(item.productId);
          if (existingProd) {
            existingProd.qtySold = Number((existingProd.qtySold + qty).toFixed(3));
            existingProd.revenuePaise += item.lineTotalPaise;
            existingProd.costPaise += itemCost;
          } else {
            productPerfMap.set(item.productId, {
              productId: item.productId,
              name: item.itemNameSnapshot,
              sku: item.skuSnapshot,
              qtySold: Number(qty.toFixed(3)),
              revenuePaise: item.lineTotalPaise,
              costPaise: itemCost,
            });
          }
        }
        totalCogsPaise += invCogs;

        const dayKey = inv.createdAt.toISOString().slice(0, 10);
        const dayLabel = inv.createdAt.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          timeZone: 'UTC',
        });
        const bucket = trendMap.get(dayKey);
        const invProfit = netTotalPaise - invCogs;
        if (bucket) {
          bucket.salesPaise += netTotalPaise;
          bucket.profitPaise += invProfit;
          bucket.orders += 1;
        } else {
          trendMap.set(dayKey, {
            date: dayKey,
            label: dayLabel,
            salesPaise: netTotalPaise,
            profitPaise: invProfit,
            orders: 1,
          });
        }

        // Convert UTC to IST (+5:30) for retail Indian peak-hour bucketing
        const istHour = new Date(inv.createdAt.getTime() + 19_800_000).getUTCHours();
        const hourBucket = peakHours[istHour];
        if (hourBucket) {
          hourBucket.orders += 1;
          hourBucket.salesPaise += netTotalPaise;
        }
      }

      const grossProfitPaise = totalSalesPaise - totalCogsPaise;
      const grossMarginPct =
        totalSalesPaise > 0 ? Number(((grossProfitPaise / totalSalesPaise) * 100).toFixed(2)) : 0;
      const totalOrders = invoices.length;
      const averageOrderValuePaise = totalOrders > 0 ? Math.round(totalSalesPaise / totalOrders) : 0;

      const prevSalesPaise = prevAggregate._sum.totalPaise ?? 0;
      const salesGrowthPct =
        prevSalesPaise > 0
          ? Number((((totalSalesPaise - prevSalesPaise) / prevSalesPaise) * 100).toFixed(1))
          : null;

      const lowStockItems = products
        .map((p) => {
          const currentStockQty = Number((stockMap.get(p.id) ?? 0).toFixed(3));
          const threshold = computeEffectiveLowStockThreshold(
            p.lowStockThresholdOverride,
            p.category.lowStockThreshold,
          );
          return {
            productId: p.id,
            name: p.name,
            sku: p.sku,
            categoryName: p.category.name,
            currentStockQty,
            threshold,
          };
        })
        .filter((item) => item.currentStockQty <= item.threshold);

      const activeSoldIds = new Set(recentSoldProducts.map((i) => i.productId));
      const deadStock = products
        .map((p) => ({
          productId: p.id,
          name: p.name,
          sku: p.sku,
          categoryName: p.category.name,
          currentStockQty: Number((stockMap.get(p.id) ?? 0).toFixed(3)),
          stockValuePaise: Math.round((stockMap.get(p.id) ?? 0) * p.costPricePaise),
        }))
        .filter((p) => p.currentStockQty > 0 && !activeSoldIds.has(p.productId))
        .slice(0, 20);

      const mostPurchased = Array.from(productPerfMap.values())
        .map((p) => ({
          ...p,
          profitPaise: p.revenuePaise - p.costPaise,
        }))
        .sort((a, b) => b.qtySold - a.qtySold)
        .slice(0, 15);

      const salesTrend = Array.from(trendMap.values()).sort((a, b) =>
        a.date.localeCompare(b.date),
      );

      res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
      res.status(200).json({
        period: {
          label: window.label,
          from: window.start.toISOString(),
          to: window.end.toISOString(),
        },
        kpis: {
          totalSalesPaise,
          grossProfitPaise,
          grossMarginPct,
          totalOrders,
          averageOrderValuePaise,
          lowStockCount: lowStockItems.length,
          salesGrowthPct,
        },
        paymentSplit: {
          cashPaise,
          qrPaise,
          cashCount,
          qrCount,
        },
        salesTrend,
        mostPurchased,
        peakHours,
        lowStockItems,
        deadStock,
        recentInvoices: recentInvoicesRaw.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          paymentMode: inv.paymentMode,
          status: inv.status,
          totalPaise: inv.totalPaise,
          customerName: inv.customer?.name ?? 'Walk-in Customer',
          terminalCode: inv.terminal.code,
          itemCount: inv._count.items,
          createdAt: inv.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);
