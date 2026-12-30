import { Router } from 'express';
import { heldCartUpsertSchema, idParamSchema, uuidSchema } from '@billix/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';

const heldCartQuerySchema = z.object({
  terminalId: uuidSchema.optional(),
});

const heldCartCreateBodySchema = heldCartUpsertSchema.extend({
  id: uuidSchema.optional(),
});

export const heldCartsRouter = Router();

heldCartsRouter.use(requireAuth, requireStore);

heldCartsRouter.get(
  '/',
  validateRequest({ query: heldCartQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { terminalId } = req.query as { terminalId?: string };

      const heldCarts = await prisma.heldCart.findMany({
        where: {
          storeId,
          ...(terminalId ? { terminalId } : {}),
        },
        include: {
          terminal: { select: { id: true, code: true } },
        },
        orderBy: { updatedAt: 'desc' },
      });

      res.status(200).json({ heldCarts });
    } catch (err) {
      next(err);
    }
  },
);

heldCartsRouter.post(
  '/',
  validateRequest({ body: heldCartCreateBodySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as z.infer<typeof heldCartCreateBodySchema>;

      const terminal = await prisma.terminal.findFirst({
        where: { id: body.terminalId, storeId },
      });
      if (!terminal) {
        throw new AppError(404, 'TERMINAL_NOT_FOUND', 'Terminal not found in this store');
      }

      const cleanLabel = sanitizeText(body.label, 80);

      if (body.id) {
        const existing = await prisma.heldCart.findFirst({ where: { id: body.id } });
        if (existing && existing.storeId !== storeId) {
          throw new AppError(403, 'FORBIDDEN_STORE_ACCESS', 'Held cart belongs to another store');
        }
        if (existing) {
          const updated = await prisma.heldCart.update({
            where: { id: existing.id },
            data: {
              label: cleanLabel,
              itemsJson: body.items,
            },
          });
          res.status(200).json({ heldCart: updated });
          return;
        }
      }

      const heldCart = await prisma.heldCart.create({
        data: {
          storeId,
          terminalId: terminal.id,
          label: cleanLabel,
          itemsJson: body.items,
        },
      });
      res.status(201).json({ heldCart });
    } catch (err) {
      next(err);
    }
  },
);

heldCartsRouter.delete(
  '/:id',
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const existing = await prisma.heldCart.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'HELD_CART_NOT_FOUND', 'Held cart not found');
      }
      await prisma.heldCart.delete({ where: { id: existing.id } });
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);
