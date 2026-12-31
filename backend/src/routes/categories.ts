import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { categoryCreateSchema, categoryUpdateSchema, idParamSchema } from '@billix/shared';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';

export const categoriesRouter = Router();

categoriesRouter.use(requireAuth, requireStore);

categoriesRouter.get('/', async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const dbStart = performance.now();
    const categories = await prisma.category.findMany({
      where: { storeId },
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
    res.locals.dbDurMs = Number((performance.now() - dbStart).toFixed(2));
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    res.vary('Authorization');

    res.status(200).json({
      categories: categories.map((c) => ({
        id: c.id,
        storeId: c.storeId,
        name: c.name,
        lowStockThreshold: c.lowStockThreshold,
        productCount: c._count.products,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

categoriesRouter.post(
  '/',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: categoryCreateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as { name: string; lowStockThreshold?: number | null };
      const cleanName = sanitizeText(body.name, 80);

      const existing = await prisma.category.findUnique({
        where: { storeId_name: { storeId, name: cleanName } },
      });
      if (existing) {
        throw new AppError(409, 'CATEGORY_EXISTS', 'Category with this name already exists');
      }

      const category = await prisma.category.create({
        data: {
          storeId,
          name: cleanName,
          lowStockThreshold: body.lowStockThreshold ?? null,
        },
      });
      res.status(201).json({ category });
    } catch (err) {
      next(err);
    }
  },
);

categoriesRouter.patch(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema, body: categoryUpdateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as { name?: string; lowStockThreshold?: number | null };

      const existing = await prisma.category.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
      }

      const category = await prisma.category.update({
        where: { id: existing.id },
        data: {
          ...(body.name !== undefined ? { name: sanitizeText(body.name, 80) } : {}),
          ...(body.lowStockThreshold !== undefined
            ? { lowStockThreshold: body.lowStockThreshold }
            : {}),
        },
      });
      res.status(200).json({ category });
    } catch (err) {
      next(err);
    }
  },
);

categoriesRouter.delete(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };

      const existing = await prisma.category.findFirst({
        where: { id, storeId },
        include: { _count: { select: { products: true } } },
      });
      if (!existing) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
      }
      if (existing._count.products > 0) {
        throw new AppError(409, 'CATEGORY_IN_USE', 'Cannot delete category with active products');
      }

      await prisma.category.delete({ where: { id: existing.id } });
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);
