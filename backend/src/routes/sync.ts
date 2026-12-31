import { Router } from 'express';
import { syncPullQuerySchema, syncPushSchema } from '@billix/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { createInvoiceTransaction } from '../services/invoiceService';
import { sanitizeText } from '../utils/sanitize';
import { formatPrinterDevice } from './printers';
import { computeEffectiveLowStockThreshold, getStoreStockMap } from './products';
import { formatStoreSettings } from './settings';
import { formatReceiptTemplate } from './templates';

export const syncRouter = Router();

syncRouter.use(requireAuth, requireStore);

syncRouter.get(
  '/pull',
  validateRequest({ query: syncPullQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { since } = req.query as { since?: string };
      const sinceDate = since ? new Date(since) : null;
      const serverTime = new Date().toISOString();
      const dbStart = performance.now();

      const [
        store,
        settings,
        categories,
        products,
        stockMap,
        customers,
        heldCarts,
        invoices,
        printers,
        receiptTemplates,
      ] = await Promise.all([
        prisma.store.findUniqueOrThrow({ where: { id: storeId } }),
        prisma.storeSettings.findUnique({ where: { storeId } }),
        prisma.category.findMany({
          where: { storeId, ...(sinceDate ? { updatedAt: { gte: sinceDate } } : {}) },
          orderBy: { name: 'asc' },
        }),
        prisma.product.findMany({
          where: { storeId },
          include: { category: { select: { name: true, lowStockThreshold: true } } },
          orderBy: { name: 'asc' },
        }),
        getStoreStockMap(storeId),
        prisma.customer.findMany({
          where: { storeId, ...(sinceDate ? { updatedAt: { gte: sinceDate } } : {}) },
          orderBy: { name: 'asc' },
        }),
        prisma.heldCart.findMany({
          where: { storeId },
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.invoice.findMany({
          where: { storeId, ...(sinceDate ? { createdAt: { gte: sinceDate } } : {}) },
          include: {
            items: true,
            terminal: { select: { id: true, code: true } },
            customer: { select: { id: true, name: true, phone: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        prisma.printerDevice.findMany({
          where: { storeId },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        }),
        prisma.receiptTemplate.findMany({
          where: { storeId },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        }),
      ]);

      res.locals.dbDurMs = Number((performance.now() - dbStart).toFixed(2));
      res.setHeader('Cache-Control', 'private, no-store');
      res.vary('Authorization');
      res.status(200).json({
        serverTime,
        incremental: Boolean(sinceDate),
        store,
        settings: settings ? formatStoreSettings(settings) : null,
        printers: printers.map(formatPrinterDevice),
        receiptTemplates: receiptTemplates.map(formatReceiptTemplate),
        categories,
        products: products.map((p) => ({
          id: p.id,
          storeId: p.storeId,
          categoryId: p.categoryId,
          categoryName: p.category.name,
          sku: p.sku,
          barcode: p.barcode,
          name: p.name,
          unitType: p.unitType,
          allowDecimalQty: p.allowDecimalQty,
          boxToUnitFactor: p.boxToUnitFactor ? Number(p.boxToUnitFactor) : null,
          costPricePaise: p.costPricePaise,
          sellingPricePaise: p.sellingPricePaise,
          mrpPaise: p.mrpPaise,
          taxRateBps: p.taxRateBps,
          hsnCode: p.hsnCode,
          batchNo: p.batchNo,
          expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
          lowStockThresholdOverride: p.lowStockThresholdOverride,
          effectiveLowStockThreshold: computeEffectiveLowStockThreshold(
            p.lowStockThresholdOverride,
            p.category.lowStockThreshold,
          ),
          currentStockQty: Number((stockMap.get(p.id) ?? 0).toFixed(3)),
          isActive: p.isActive,
          updatedAt: p.updatedAt.toISOString(),
        })),
        customers,
        heldCarts,
        invoices: invoices.map((inv) => ({
          ...inv,
          items: inv.items.map((it) => ({
            ...it,
            quantity: Number(it.quantity),
          })),
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

syncRouter.post(
  '/push',
  validateRequest({ body: syncPushSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as z.infer<typeof syncPushSchema>;

      const terminal = await prisma.terminal.findFirst({
        where: { id: body.terminalId, storeId },
      });
      if (!terminal) {
        throw new AppError(404, 'TERMINAL_NOT_FOUND', 'Terminal not found in this store');
      }

      const invoiceResults: Array<{
        idempotencyKey: string;
        status: 'synced' | 'duplicate' | 'failed';
        invoiceNumber?: string;
        invoiceId?: string;
        error?: string;
      }> = [];

      for (const invInput of body.invoices) {
        if (invInput.storeId !== storeId) {
          invoiceResults.push({
            idempotencyKey: invInput.idempotencyKey,
            status: 'failed',
            error: 'Store mismatch',
          });
          continue;
        }
        try {
          const outcome = await createInvoiceTransaction({
            storeId,
            terminalId: invInput.terminalId,
            cashierId: actor.id,
            idempotencyKey: invInput.idempotencyKey,
            paymentMode: invInput.paymentMode,
            customerId: invInput.customerId ?? null,
            cartDiscountPaise: invInput.cartDiscountPaise,
            items: invInput.items,
            createdAt: invInput.createdAt,
          });
          invoiceResults.push({
            idempotencyKey: invInput.idempotencyKey,
            status: outcome.duplicate ? 'duplicate' : 'synced',
            invoiceNumber: outcome.invoice.invoiceNumber,
            invoiceId: outcome.invoice.id,
          });
        } catch (err) {
          invoiceResults.push({
            idempotencyKey: invInput.idempotencyKey,
            status: 'failed',
            error: err instanceof Error ? err.message : 'Sync failed',
          });
        }
      }

      let syncedHeldCarts = 0;
      for (const hc of body.heldCarts) {
        const cleanLabel = sanitizeText(hc.label, 80);
        if (hc.id) {
          const existing = await prisma.heldCart.findFirst({ where: { id: hc.id } });
          if (existing && existing.storeId !== storeId) {
            continue;
          }
          if (existing) {
            await prisma.heldCart.update({
              where: { id: existing.id },
              data: { label: cleanLabel, itemsJson: hc.items as object[] },
            });
            syncedHeldCarts += 1;
            continue;
          }
        }
        await prisma.heldCart.create({
          data: {
            storeId,
            terminalId: terminal.id,
            label: cleanLabel,
            itemsJson: hc.items as object[],
          },
        });
        syncedHeldCarts += 1;
      }

      await prisma.terminal.update({
        where: { id: terminal.id },
        data: { lastSyncedAt: new Date() },
      });

      res.setHeader('Cache-Control', 'private, no-store');
      res.status(200).json({
        serverTime: new Date().toISOString(),
        invoices: invoiceResults,
        syncedHeldCarts,
      });
    } catch (err) {
      next(err);
    }
  },
);
