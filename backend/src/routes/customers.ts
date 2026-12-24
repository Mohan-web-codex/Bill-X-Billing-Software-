import { Router } from 'express';
import { KhataEntryType } from '@prisma/client';
import {
  customerCreateSchema,
  customerUpdateSchema,
  idParamSchema,
  khataEntryCreateSchema,
  paginationQuerySchema,
} from '@billix/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';

const khataBodySchema = khataEntryCreateSchema.omit({ storeId: true, customerId: true });

export const customersRouter = Router();

customersRouter.use(requireAuth, requireStore);

customersRouter.get(
  '/',
  validateRequest({ query: paginationQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const query = req.query as unknown as z.infer<typeof paginationQuerySchema>;

      const where = {
        storeId,
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' as const } },
                { phone: { contains: query.search, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };

      const skip = (query.page - 1) * query.limit;
      const [total, customers] = await Promise.all([
        prisma.customer.count({ where }),
        prisma.customer.findMany({
          where,
          include: {
            _count: { select: { invoices: true, khataEntries: true } },
            khataEntries: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
          orderBy: { name: 'asc' },
          skip,
          take: query.limit,
        }),
      ]);

      res.status(200).json({
        customers,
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

customersRouter.post(
  '/',
  validateRequest({ body: customerCreateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as z.infer<typeof customerCreateSchema>;
      const cleanPhone = sanitizeText(body.phone, 20);
      const cleanName = sanitizeText(body.name, 120);

      const existing = await prisma.customer.findUnique({
        where: { storeId_phone: { storeId, phone: cleanPhone } },
      });
      if (existing) {
        throw new AppError(409, 'CUSTOMER_EXISTS', 'Customer with this phone number already exists');
      }

      const customer = await prisma.customer.create({
        data: {
          storeId,
          name: cleanName,
          phone: cleanPhone,
        },
      });
      res.status(201).json({ customer });
    } catch (err) {
      next(err);
    }
  },
);

customersRouter.patch(
  '/:id',
  validateRequest({ params: idParamSchema, body: customerUpdateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as z.infer<typeof customerUpdateSchema>;

      const existing = await prisma.customer.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
      }

      const customer = await prisma.customer.update({
        where: { id: existing.id },
        data: {
          ...(body.name !== undefined ? { name: sanitizeText(body.name, 120) } : {}),
          ...(body.phone !== undefined ? { phone: sanitizeText(body.phone, 20) } : {}),
        },
      });
      res.status(200).json({ customer });
    } catch (err) {
      next(err);
    }
  },
);

customersRouter.get(
  '/:id/khata',
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };

      const customer = await prisma.customer.findFirst({
        where: { id, storeId },
        include: {
          khataEntries: {
            orderBy: { createdAt: 'desc' },
            include: { invoice: { select: { id: true, invoiceNumber: true } } },
          },
        },
      });
      if (!customer) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
      }
      res.status(200).json({ customer, entries: customer.khataEntries });
    } catch (err) {
      next(err);
    }
  },
);

customersRouter.post(
  '/:id/khata',
  validateRequest({ params: idParamSchema, body: khataBodySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as z.infer<typeof khataBodySchema>;

      const customer = await prisma.customer.findFirst({ where: { id, storeId } });
      if (!customer) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');
      }

      if (body.invoiceId) {
        const inv = await prisma.invoice.findFirst({
          where: { id: body.invoiceId, storeId },
        });
        if (!inv) {
          throw new AppError(404, 'INVOICE_NOT_FOUND', 'Referenced invoice not found');
        }
      }

      const delta = body.type === KhataEntryType.DEBIT ? body.amountPaise : -body.amountPaise;

      const result = await prisma.$transaction(async (tx) => {
        const entry = await tx.khataEntry.create({
          data: {
            storeId,
            customerId: customer.id,
            amountPaise: body.amountPaise,
            type: body.type as KhataEntryType,
            invoiceId: body.invoiceId ?? null,
            note: sanitizeText(body.note, 250),
          },
        });

        const updatedCustomer = await tx.customer.update({
          where: { id: customer.id },
          data: {
            creditBalancePaise: { increment: delta },
          },
        });

        return { entry, customer: updatedCustomer };
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);
