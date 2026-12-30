import { Router } from 'express';
import { Prisma, StockReason, UnitType, UserRole } from '@prisma/client';
import { formatINR, stockLedgerEntrySchema, uuidSchema } from '@billix/shared';
import { z } from 'zod';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore, verifyManagerPin } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeCsvCell, sanitizeCsvImportText, sanitizeOptionalText, sanitizeText } from '../utils/sanitize';
import { computeEffectiveLowStockThreshold, getStoreStockMap } from './products';

export const inventoryRouter = Router();

const ledgerCreateBodySchema = stockLedgerEntrySchema.extend({
  managerPin: z.string().trim().regex(/^\d{4,6}$/).optional(),
});

const csvImportBodySchema = z.object({
  csvText: z.string().min(10).max(2_000_000),
});
const MAX_CSV_IMPORT_ROWS = 2000;

const productIdParamSchema = z.object({
  productId: uuidSchema,
});

inventoryRouter.use(requireAuth, requireStore);

inventoryRouter.post(
  '/ledger',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: ledgerCreateBodySchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as z.infer<typeof ledgerCreateBodySchema>;

      if (body.reason === 'SALE' || body.reason === 'VOID_REVERSAL' || body.reason === 'RETURN') {
        throw new AppError(
          400,
          'INVALID_LEDGER_REASON',
          'SALE, RETURN, and VOID_REVERSAL ledger entries must be created via billing endpoints',
        );
      }

      if (body.reason === 'PURCHASE' && Number(body.deltaQty) <= 0) {
        throw new AppError(400, 'INVALID_DELTA', 'PURCHASE deltaQty must be positive');
      }

      let approvedById = actor.id;
      if (body.reason === 'ADJUSTMENT') {
        if (!body.managerPin) {
          throw new AppError(403, 'MANAGER_PIN_REQUIRED', 'Manager PIN is required for stock adjustments');
        }
        const manager = await verifyManagerPin(storeId, body.managerPin, actor);
        approvedById = manager.id;
      }

      const [product, terminal, refInvoice] = await Promise.all([
        prisma.product.findFirst({ where: { id: body.productId, storeId } }),
        body.terminalId
          ? prisma.terminal.findFirst({ where: { id: body.terminalId, storeId } })
          : Promise.resolve(null),
        body.refInvoiceId
          ? prisma.invoice.findFirst({ where: { id: body.refInvoiceId, storeId } })
          : Promise.resolve(null),
      ]);
      if (!product) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found in this store');
      }
      if (body.terminalId && !terminal) {
        throw new AppError(404, 'TERMINAL_NOT_FOUND', 'Terminal not found in this store');
      }
      if (body.refInvoiceId && !refInvoice) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Referenced invoice not found in this store');
      }

      const entry = await prisma.$transaction(async (tx) => {
        const created = await tx.stockLedger.create({
          data: {
            storeId,
            productId: product.id,
            terminalId: body.terminalId ?? null,
            deltaQty: new Prisma.Decimal(body.deltaQty),
            reason: body.reason as StockReason,
            refInvoiceId: body.refInvoiceId ?? null,
            note: sanitizeText(body.note, 250),
            createdBy: approvedById,
          },
        });
        const agg = await tx.stockLedger.aggregate({
          where: { storeId, productId: product.id },
          _sum: { deltaQty: true },
        });
        return {
          created,
          currentStockQty: Number(agg._sum.deltaQty ?? 0),
        };
      });

      if (body.reason === 'ADJUSTMENT' || Number(body.deltaQty) < 0) {
        void recordSecurityAudit({
          storeId,
          actorProfileId: approvedById,
          action: 'STOCK_ADJUSTED',
          resourceType: 'StockLedger',
          resourceId: entry.created.id,
          req,
          metadata: {
            productId: product.id,
            sku: product.sku,
            reason: body.reason,
            deltaQty: Number(body.deltaQty),
          },
        });
      }

      res.status(201).json({
        entry: {
          ...entry.created,
          deltaQty: Number(entry.created.deltaQty),
        },
        currentStockQty: entry.currentStockQty,
      });
    } catch (err) {
      next(err);
    }
  },
);

inventoryRouter.get(
  '/ledger/:productId',
  validateRequest({ params: productIdParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { productId } = req.params as { productId: string };

      const product = await prisma.product.findFirst({
        where: { id: productId, storeId },
        include: { category: { select: { name: true, lowStockThreshold: true } } },
      });
      if (!product) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      }

      const [entries, agg] = await Promise.all([
        prisma.stockLedger.findMany({
          where: { storeId, productId },
          include: {
            creator: { select: { id: true, name: true, role: true } },
            refInvoice: { select: { id: true, invoiceNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        prisma.stockLedger.aggregate({
          where: { storeId, productId },
          _sum: { deltaQty: true },
        }),
      ]);

      res.status(200).json({
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku,
          unitType: product.unitType,
        },
        currentStockQty: Number(agg._sum.deltaQty ?? 0),
        entries: entries.map((e) => ({
          id: e.id,
          deltaQty: Number(e.deltaQty),
          reason: e.reason,
          note: e.note,
          createdAt: e.createdAt.toISOString(),
          creator: e.creator,
          refInvoice: e.refInvoice,
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

inventoryRouter.get('/low-stock', async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const [products, stockMap] = await Promise.all([
      prisma.product.findMany({
        where: { storeId, isActive: true },
        include: { category: { select: { id: true, name: true, lowStockThreshold: true } } },
        orderBy: { name: 'asc' },
      }),
      getStoreStockMap(storeId),
    ]);

    const lowStockItems = products
      .map((p) => {
        const currentStockQty = Number((stockMap.get(p.id) ?? 0).toFixed(3));
        const threshold = computeEffectiveLowStockThreshold(
          p.lowStockThresholdOverride,
          p.category.lowStockThreshold,
        );
        return {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          categoryId: p.categoryId,
          categoryName: p.category.name,
          unitType: p.unitType,
          currentStockQty,
          threshold,
          thresholdSource: p.lowStockThresholdOverride !== null ? 'product_override' : 'category',
        };
      })
      .filter((item) => item.currentStockQty <= item.threshold);

    res.status(200).json({ items: lowStockItems, count: lowStockItems.length });
  } catch (err) {
    next(err);
  }
});

inventoryRouter.get(
  '/export-csv',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const [products, stockMap] = await Promise.all([
        prisma.product.findMany({
          where: { storeId },
          include: { category: { select: { name: true } } },
          orderBy: { name: 'asc' },
        }),
        getStoreStockMap(storeId),
      ]);

      const headers = [
        'sku',
        'barcode',
        'name',
        'category',
        'unitType',
        'allowDecimalQty',
        'costPricePaise',
        'sellingPricePaise',
        'mrpPaise',
        'taxRateBps',
        'hsnCode',
        'currentStockQty',
        'lowStockThresholdOverride',
      ];
      const lines = [headers.join(',')];

      for (const p of products) {
        const row = [
          p.sku,
          p.barcode ?? '',
          p.name,
          p.category.name,
          p.unitType,
          p.allowDecimalQty ? 'true' : 'false',
          p.costPricePaise,
          p.sellingPricePaise,
          p.mrpPaise,
          p.taxRateBps,
          p.hsnCode,
          stockMap.get(p.id) ?? 0,
          p.lowStockThresholdOverride ?? '',
        ].map(sanitizeCsvCell);
        lines.push(row.join(','));
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="billix-inventory.csv"');
      res.status(200).send(lines.join('\n'));
    } catch (err) {
      next(err);
    }
  },
);

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

inventoryRouter.post(
  '/import-csv',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: csvImportBodySchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { csvText } = req.body as { csvText: string };
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        throw new AppError(400, 'INVALID_CSV', 'CSV must include header row and at least one product');
      }
      if (lines.length - 1 > MAX_CSV_IMPORT_ROWS) {
        throw new AppError(
          400,
          'CSV_ROW_LIMIT_EXCEEDED',
          `CSV import supports at most ${MAX_CSV_IMPORT_ROWS} product rows per upload`,
        );
      }

      const headers = parseCsvLine(lines[0]!).map((h) => h.toLowerCase());
      const col = (name: string) => headers.indexOf(name.toLowerCase());
      const requiredCols = ['sku', 'name', 'category', 'sellingpricepaise', 'costpricepaise', 'hsncode'];
      for (const reqCol of requiredCols) {
        if (col(reqCol) === -1) {
          throw new AppError(400, 'MISSING_CSV_COLUMN', `Missing required CSV column: ${reqCol}`);
        }
      }

      let importedCount = 0;
      await prisma.$transaction(async (tx) => {
        for (let i = 1; i < lines.length; i++) {
          const cells = parseCsvLine(lines[i]!);
          const get = (name: string) => {
            const idx = col(name);
            return idx >= 0 ? (cells[idx] ?? '').trim() : '';
          };

          const sku = sanitizeCsvImportText(get('sku'), 64).toUpperCase();
          const name = sanitizeCsvImportText(get('name'), 150);
          const catName = sanitizeCsvImportText(get('category') || 'General', 80);
          if (!sku || !name) continue;

          const category = await tx.category.upsert({
            where: { storeId_name: { storeId, name: catName } },
            update: {},
            create: { storeId, name: catName },
          });

          const rawUnit = get('unittype') || 'pcs';
          const unitType: UnitType =
            rawUnit === 'kg' || rawUnit === 'L' || rawUnit === 'm' ? rawUnit : 'pcs';

          const costPricePaise = Math.max(0, Number.parseInt(get('costpricepaise') || '0', 10) || 0);
          const sellingPricePaise = Math.max(
            0,
            Number.parseInt(get('sellingpricepaise') || '0', 10) || 0,
          );
          const mrpPaise = Math.max(
            sellingPricePaise,
            Number.parseInt(get('mrppaise') || String(sellingPricePaise), 10) || sellingPricePaise,
          );
          const taxRateBps = Math.min(
            10000,
            Math.max(0, Number.parseInt(get('taxratebps') || '500', 10) || 0),
          );
          const hsnCode = /^\d{4}(\d{2})?(\d{2})?$/.test(get('hsncode')) ? get('hsncode') : '1006';
          const thresholdStr = get('lowstockthresholdoverride');
          const lowStockThresholdOverride = thresholdStr
            ? Math.max(0, Number.parseInt(thresholdStr, 10) || 0)
            : null;

          const existing = await tx.product.findUnique({
            where: { storeId_sku: { storeId, sku } },
          });

          const product = await tx.product.upsert({
            where: { storeId_sku: { storeId, sku } },
            update: {
              categoryId: category.id,
              barcode: sanitizeOptionalText(get('barcode'), 64),
              name,
              unitType,
              allowDecimalQty: get('allowdecimalqty').toLowerCase() === 'true',
              costPricePaise,
              sellingPricePaise,
              mrpPaise,
              taxRateBps,
              hsnCode,
              lowStockThresholdOverride,
              isActive: true,
            },
            create: {
              storeId,
              categoryId: category.id,
              sku,
              barcode: sanitizeOptionalText(get('barcode'), 64),
              name,
              unitType,
              allowDecimalQty: get('allowdecimalqty').toLowerCase() === 'true',
              costPricePaise,
              sellingPricePaise,
              mrpPaise,
              taxRateBps,
              hsnCode,
              lowStockThresholdOverride,
              isActive: true,
            },
          });

          const qtyRaw = Number.parseFloat(get('currentstockqty') || get('openingstockqty') || '0');
          if (!existing && Number.isFinite(qtyRaw) && qtyRaw > 0) {
            await tx.stockLedger.create({
              data: {
                storeId,
                productId: product.id,
                deltaQty: new Prisma.Decimal(qtyRaw.toFixed(3)),
                reason: StockReason.OPENING,
                note: 'Imported via CSV',
                createdBy: actor.id,
              },
            });
          }

          importedCount += 1;
        }
      });

      res.status(200).json({ ok: true, importedCount });
    } catch (err) {
      next(err);
    }
  },
);

inventoryRouter.get(
  '/barcode/:productId',
  validateRequest({ params: productIdParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { productId } = req.params as { productId: string };

      const [product, store] = await Promise.all([
        prisma.product.findFirst({ where: { id: productId, storeId } }),
        prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } }),
      ]);
      if (!product) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      }

      const code = product.barcode || product.sku;
      const format = /^\d{13}$/.test(code) ? 'EAN13' : 'CODE128';

      res.status(200).json({
        sticker: {
          productId: product.id,
          storeName: store.name,
          name: product.name,
          sku: product.sku,
          code,
          format,
          sellingPricePaise: product.sellingPricePaise,
          mrpPaise: product.mrpPaise,
          priceFormatted: formatINR(product.sellingPricePaise),
          mrpFormatted: formatINR(product.mrpPaise),
          unitType: product.unitType,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
