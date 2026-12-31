import { Router } from 'express';
import { Prisma, StockReason, UserRole } from '@prisma/client';
import {
  idParamSchema,
  productCreateSchema,
  productFilterQuerySchema,
  productUpdateSchema,
} from '@billix/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeOptionalText, sanitizeText } from '../utils/sanitize';

const createProductWithOpeningSchema = productCreateSchema.extend({
  openingStockQty: z.union([z.number().min(0), z.string().trim().regex(/^\d+(\.\d{1,3})?$/)]).optional(),
});

export const productsRouter = Router();

productsRouter.use(requireAuth, requireStore);

export async function getStoreStockMap(
  storeId: string,
  productIds?: string[],
): Promise<Map<string, number>> {
  if (productIds && productIds.length === 0) {
    return new Map();
  }
  const sums = await prisma.stockLedger.groupBy({
    by: ['productId'],
    where: {
      storeId,
      ...(productIds ? { productId: { in: productIds } } : {}),
    },
    _sum: { deltaQty: true },
  });
  const map = new Map<string, number>();
  for (const row of sums) {
    map.set(row.productId, Number(row._sum.deltaQty ?? 0));
  }
  return map;
}

export function computeEffectiveLowStockThreshold(
  productOverride: number | null,
  categoryThreshold: number | null,
): number {
  return productOverride ?? categoryThreshold ?? 10;
}

productsRouter.get(
  '/',
  validateRequest({ query: productFilterQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const query = req.query as unknown as z.infer<typeof productFilterQuerySchema>;

      const where: Prisma.ProductWhereInput = {
        storeId,
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.activeOnly ? { isActive: true } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { sku: { contains: query.search, mode: 'insensitive' } },
                { barcode: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const skip = (query.page - 1) * query.limit;

      let paginatedRaw: Array<
        Prisma.ProductGetPayload<{
          include: { category: { select: { id: true; name: true; lowStockThreshold: true } } };
        }>
      >;
      let stockMap: Map<string, number>;
      let total: number;

      const dbStart = performance.now();
      if (query.lowStockOnly) {
        const [allMatching, fullStockMap] = await Promise.all([
          prisma.product.findMany({
            where,
            include: {
              category: { select: { id: true, name: true, lowStockThreshold: true } },
            },
            orderBy: { name: 'asc' },
          }),
          getStoreStockMap(storeId),
        ]);
        stockMap = fullStockMap;
        const lowOnly = allMatching.filter((p) => {
          const qty = Number((stockMap.get(p.id) ?? 0).toFixed(3));
          const thr = computeEffectiveLowStockThreshold(
            p.lowStockThresholdOverride,
            p.category.lowStockThreshold,
          );
          return p.isActive && qty <= thr;
        });
        total = lowOnly.length;
        paginatedRaw = lowOnly.slice(skip, skip + query.limit);
      } else {
        const [count, pageRows] = await Promise.all([
          prisma.product.count({ where }),
          prisma.product.findMany({
            where,
            include: {
              category: { select: { id: true, name: true, lowStockThreshold: true } },
            },
            orderBy: { name: 'asc' },
            skip,
            take: query.limit,
          }),
        ]);
        total = count;
        paginatedRaw = pageRows;
        stockMap = await getStoreStockMap(
          storeId,
          pageRows.map((p) => p.id),
        );
      }

      const items = paginatedRaw.map((p) => {
        const currentStockQty = Number((stockMap.get(p.id) ?? 0).toFixed(3));
        const effectiveLowStockThreshold = computeEffectiveLowStockThreshold(
          p.lowStockThresholdOverride,
          p.category.lowStockThreshold,
        );
        const isLowStock = p.isActive && currentStockQty <= effectiveLowStockThreshold;
        return {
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
          categoryLowStockThreshold: p.category.lowStockThreshold,
          effectiveLowStockThreshold,
          isLowStock,
          currentStockQty,
          isActive: p.isActive,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        };
      });

      res.locals.dbDurMs = Number((performance.now() - dbStart).toFixed(2));
      res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
      res.vary('Authorization');
      res.status(200).json({
        products: items,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

productsRouter.post(
  '/',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: createProductWithOpeningSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as z.infer<typeof createProductWithOpeningSchema>;

      const category = await prisma.category.findFirst({
        where: { id: body.categoryId, storeId },
      });
      if (!category) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found in this store');
      }

      const cleanSku = sanitizeText(body.sku, 64).toUpperCase();
      const existingSku = await prisma.product.findUnique({
        where: { storeId_sku: { storeId, sku: cleanSku } },
      });
      if (existingSku) {
        throw new AppError(409, 'SKU_EXISTS', 'A product with this SKU already exists');
      }

      const openingQty =
        body.openingStockQty !== undefined ? Number(body.openingStockQty) : 0;

      const created = await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            storeId,
            categoryId: category.id,
            sku: cleanSku,
            barcode: sanitizeOptionalText(body.barcode ?? null, 64),
            name: sanitizeText(body.name, 150),
            unitType: body.unitType,
            allowDecimalQty: body.allowDecimalQty,
            boxToUnitFactor:
              body.boxToUnitFactor != null ? new Prisma.Decimal(body.boxToUnitFactor) : null,
            costPricePaise: body.costPricePaise,
            sellingPricePaise: body.sellingPricePaise,
            mrpPaise: body.mrpPaise,
            taxRateBps: body.taxRateBps,
            hsnCode: sanitizeText(body.hsnCode, 8),
            batchNo: sanitizeOptionalText(body.batchNo ?? null, 64),
            expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
            lowStockThresholdOverride: body.lowStockThresholdOverride ?? null,
            isActive: body.isActive,
          },
          include: { category: { select: { name: true, lowStockThreshold: true } } },
        });

        if (openingQty > 0) {
          await tx.stockLedger.create({
            data: {
              storeId,
              productId: product.id,
              deltaQty: new Prisma.Decimal(openingQty),
              reason: StockReason.OPENING,
              note: 'Opening stock on product creation',
              createdBy: actor.id,
            },
          });
        }

        return product;
      });

      res.status(201).json({
        product: {
          ...created,
          categoryName: created.category.name,
          boxToUnitFactor: created.boxToUnitFactor ? Number(created.boxToUnitFactor) : null,
          currentStockQty: openingQty,
          effectiveLowStockThreshold: computeEffectiveLowStockThreshold(
            created.lowStockThresholdOverride,
            created.category.lowStockThreshold,
          ),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

productsRouter.patch(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema, body: productUpdateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as z.infer<typeof productUpdateSchema>;

      const existing = await prisma.product.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      }

      if (body.categoryId) {
        const cat = await prisma.category.findFirst({ where: { id: body.categoryId, storeId } });
        if (!cat) {
          throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found in this store');
        }
      }

      const updated = await prisma.product.update({
        where: { id: existing.id },
        data: {
          ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
          ...(body.sku !== undefined ? { sku: sanitizeText(body.sku, 64).toUpperCase() } : {}),
          ...(body.barcode !== undefined ? { barcode: sanitizeOptionalText(body.barcode, 64) } : {}),
          ...(body.name !== undefined ? { name: sanitizeText(body.name, 150) } : {}),
          ...(body.unitType !== undefined ? { unitType: body.unitType } : {}),
          ...(body.allowDecimalQty !== undefined
            ? { allowDecimalQty: body.allowDecimalQty }
            : {}),
          ...(body.boxToUnitFactor !== undefined
            ? {
                boxToUnitFactor:
                  body.boxToUnitFactor != null ? new Prisma.Decimal(body.boxToUnitFactor) : null,
              }
            : {}),
          ...(body.costPricePaise !== undefined ? { costPricePaise: body.costPricePaise } : {}),
          ...(body.sellingPricePaise !== undefined
            ? { sellingPricePaise: body.sellingPricePaise }
            : {}),
          ...(body.mrpPaise !== undefined ? { mrpPaise: body.mrpPaise } : {}),
          ...(body.taxRateBps !== undefined ? { taxRateBps: body.taxRateBps } : {}),
          ...(body.hsnCode !== undefined ? { hsnCode: sanitizeText(body.hsnCode, 8) } : {}),
          ...(body.batchNo !== undefined ? { batchNo: sanitizeOptionalText(body.batchNo, 64) } : {}),
          ...(body.expiryDate !== undefined
            ? { expiryDate: body.expiryDate ? new Date(body.expiryDate) : null }
            : {}),
          ...(body.lowStockThresholdOverride !== undefined
            ? { lowStockThresholdOverride: body.lowStockThresholdOverride }
            : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      });

      res.status(200).json({ product: updated });
    } catch (err) {
      next(err);
    }
  },
);

productsRouter.delete(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const existing = await prisma.product.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      }
      const archived = await prisma.product.update({
        where: { id: existing.id },
        data: { isActive: false },
      });
      res.status(200).json({ ok: true, product: archived });
    } catch (err) {
      next(err);
    }
  },
);
