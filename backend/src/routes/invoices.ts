import { Router } from 'express';
import { InvoiceStatus, Prisma, StockReason } from '@prisma/client';
import {
  createInvoiceSchema,
  creditNoteCreateSchema,
  idParamSchema,
  invoiceFilterQuerySchema,
  voidInvoiceSchema,
  buildUpiUri,
} from '@billix/shared';
import { z } from 'zod';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { requireAuth, requireStore, verifyManagerPin } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { createInvoiceTransaction } from '../services/invoiceService';
import { sanitizeText } from '../utils/sanitize';

export const invoicesRouter = Router();

invoicesRouter.use(requireAuth, requireStore);

invoicesRouter.post(
  '/',
  validateRequest({ body: createInvoiceSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const body = req.body as z.infer<typeof createInvoiceSchema>;
      const result = await createInvoiceTransaction({
        storeId: actor.storeId!,
        terminalId: body.terminalId,
        cashierId: actor.id,
        idempotencyKey: body.idempotencyKey,
        paymentMode: body.paymentMode,
        customerId: body.customerId ?? null,
        cartDiscountPaise: body.cartDiscountPaise,
        items: body.items,
        createdAt: body.createdAt,
      });

      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

invoicesRouter.get(
  '/',
  validateRequest({ query: invoiceFilterQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const query = req.query as unknown as z.infer<typeof invoiceFilterQuerySchema>;

      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (query.from) {
        const fromDate = new Date(query.from);
        if (!Number.isNaN(fromDate.getTime())) createdAtFilter.gte = fromDate;
      }
      if (query.to) {
        const toDate = new Date(query.to);
        if (!Number.isNaN(toDate.getTime())) createdAtFilter.lte = toDate;
      }

      const where: Prisma.InvoiceWhereInput = {
        storeId,
        ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
        ...(query.paymentMode ? { paymentMode: query.paymentMode } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.customerId ? { customerId: query.customerId } : {}),
        ...(query.search
          ? {
              OR: [
                { invoiceNumber: { contains: query.search, mode: 'insensitive' } },
                { customer: { name: { contains: query.search, mode: 'insensitive' } } },
                { customer: { phone: { contains: query.search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      };

      const skip = (query.page - 1) * query.limit;
      const [total, invoices] = await Promise.all([
        prisma.invoice.count({ where }),
        prisma.invoice.findMany({
          where,
          include: {
            items: true,
            terminal: { select: { id: true, code: true, type: true } },
            customer: { select: { id: true, name: true, phone: true } },
            cashier: { select: { id: true, name: true, role: true } },
            creditNotes: {
              orderBy: { createdAt: 'desc' },
              include: { approvedByManager: { select: { id: true, name: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
        }),
      ]);

      res.status(200).json({
        invoices: invoices.map((inv) => ({
          ...inv,
          items: inv.items.map((it) => ({
            ...it,
            quantity: Number(it.quantity),
          })),
        })),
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

invoicesRouter.get(
  '/:id',
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };

      const invoice = await prisma.invoice.findFirst({
        where: { id, storeId },
        include: {
          items: true,
          terminal: { select: { id: true, code: true, type: true } },
          customer: { select: { id: true, name: true, phone: true } },
          cashier: { select: { id: true, name: true, role: true } },
          creditNotes: {
            orderBy: { createdAt: 'desc' },
            include: { approvedByManager: { select: { id: true, name: true, role: true } } },
          },
          store: {
            select: {
              id: true,
              name: true,
              address: true,
              phone: true,
              gstin: true,
              upiVpa: true,
              logoUrl: true,
              taxMode: true,
            },
          },
        },
      });

      if (!invoice) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
      }

      const upiUri =
        invoice.paymentMode === 'QR_ONLINE' && invoice.totalPaise > 0
          ? buildUpiUri({
              vpa: invoice.store.upiVpa,
              payeeName: invoice.store.name,
              amountPaise: invoice.totalPaise,
              invoiceNumber: invoice.invoiceNumber,
            })
          : null;

      res.status(200).json({
        invoice: {
          ...invoice,
          items: invoice.items.map((it) => ({
            ...it,
            quantity: Number(it.quantity),
          })),
        },
        upiUri,
      });
    } catch (err) {
      next(err);
    }
  },
);

invoicesRouter.post(
  '/:id/void',
  validateRequest({ params: idParamSchema, body: voidInvoiceSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };
      const { reason, managerPin } = req.body as z.infer<typeof voidInvoiceSchema>;

      const manager = await verifyManagerPin(storeId, managerPin, actor);
      const cleanReason = sanitizeText(reason, 250);

      const updated = await prisma.$transaction(async (tx) => {
        const invoice = await tx.invoice.findFirst({
          where: { id, storeId },
          include: { items: true },
        });
        if (!invoice) {
          throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
        }
        if (invoice.status === InvoiceStatus.VOIDED) {
          throw new AppError(409, 'ALREADY_VOIDED', 'Invoice is already voided');
        }

        const [voided, creditNote] = await Promise.all([
          tx.invoice.update({
            where: { id: invoice.id },
            data: { status: InvoiceStatus.VOIDED },
            include: { items: true },
          }),
          tx.creditNote.create({
            data: {
              storeId,
              originalInvoiceId: invoice.id,
              reason: cleanReason,
              refundAmountPaise: invoice.totalPaise,
              approvedByManagerId: manager.id,
            },
          }),
          invoice.items.length > 0
            ? tx.stockLedger.createMany({
                data: invoice.items.map((item) => ({
                  storeId,
                  productId: item.productId,
                  terminalId: invoice.terminalId,
                  deltaQty: item.quantity,
                  reason: StockReason.VOID_REVERSAL,
                  refInvoiceId: invoice.id,
                  note: `Void ${invoice.invoiceNumber}: ${cleanReason}`,
                  createdBy: manager.id,
                })),
              })
            : Promise.resolve({ count: 0 }),
        ]);

        return { invoice: voided, creditNote };
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: manager.id,
        action: 'INVOICE_VOIDED',
        resourceType: 'Invoice',
        resourceId: updated.invoice.id,
        req,
        metadata: {
          invoiceNumber: updated.invoice.invoiceNumber,
          reason: cleanReason,
          refundAmountPaise: updated.creditNote.refundAmountPaise,
        },
      });
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

invoicesRouter.post(
  '/:id/return',
  validateRequest({
    params: idParamSchema,
    body: creditNoteCreateSchema.omit({ storeId: true, originalInvoiceId: true }),
  }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as {
        reason: string;
        refundAmountPaise: number;
        managerPin: string;
        items?: Array<{ productId: string; quantity: string }>;
      };

      const manager = await verifyManagerPin(storeId, body.managerPin, actor);
      const cleanReason = sanitizeText(body.reason, 250);

      const result = await prisma.$transaction(async (tx) => {
        const invoice = await tx.invoice.findFirst({
          where: { id, storeId },
          include: { items: true, creditNotes: true },
        });
        if (!invoice) {
          throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
        }
        if (invoice.status === InvoiceStatus.VOIDED) {
          throw new AppError(409, 'INVOICE_VOIDED', 'Cannot create return on a voided invoice');
        }

        const priorRefunded = invoice.creditNotes.reduce((acc, cn) => acc + cn.refundAmountPaise, 0);
        if (priorRefunded + body.refundAmountPaise > invoice.totalPaise) {
          throw new AppError(
            400,
            'REFUND_EXCEEDS_TOTAL',
            'Refund amount exceeds remaining invoice total',
          );
        }

        const returnLedgerRows: Array<{
          storeId: string;
          productId: string;
          terminalId: string;
          deltaQty: Prisma.Decimal;
          reason: StockReason;
          refInvoiceId: string;
          note: string;
          createdBy: string;
        }> = [];

        if (body.items && body.items.length > 0) {
          const soldQtyByProduct = new Map<string, number>();
          for (const it of invoice.items) {
            soldQtyByProduct.set(
              it.productId,
              (soldQtyByProduct.get(it.productId) ?? 0) + Number(it.quantity),
            );
          }

          const requestedReturnQty = new Map<string, number>();
          for (const ret of body.items) {
            const retQty = Number(ret.quantity);
            if (!Number.isFinite(retQty) || retQty <= 0) {
              throw new AppError(400, 'INVALID_RETURN_QTY', 'Returned quantity must be positive');
            }
            const soldQty = soldQtyByProduct.get(ret.productId);
            if (soldQty === undefined) {
              throw new AppError(
                400,
                'PRODUCT_NOT_ON_INVOICE',
                'Returned product does not belong to this invoice',
              );
            }
            const nextCumulative = (requestedReturnQty.get(ret.productId) ?? 0) + retQty;
            if (nextCumulative > soldQty) {
              throw new AppError(
                400,
                'RETURN_EXCEEDS_SOLD_QTY',
                'Returned quantity exceeds sold quantity on invoice',
              );
            }
            requestedReturnQty.set(ret.productId, nextCumulative);
            returnLedgerRows.push({
              storeId,
              productId: ret.productId,
              terminalId: invoice.terminalId,
              deltaQty: new Prisma.Decimal(ret.quantity),
              reason: StockReason.RETURN,
              refInvoiceId: invoice.id,
              note: `Return ${invoice.invoiceNumber}: ${cleanReason}`,
              createdBy: manager.id,
            });
          }
        }

        const [updatedInvoice, creditNote] = await Promise.all([
          tx.invoice.update({
            where: { id: invoice.id },
            data: { status: InvoiceStatus.PARTIAL_RETURN },
            include: { items: true },
          }),
          tx.creditNote.create({
            data: {
              storeId,
              originalInvoiceId: invoice.id,
              reason: cleanReason,
              refundAmountPaise: body.refundAmountPaise,
              approvedByManagerId: manager.id,
            },
          }),
          returnLedgerRows.length > 0
            ? tx.stockLedger.createMany({ data: returnLedgerRows })
            : Promise.resolve({ count: 0 }),
        ]);

        return { invoice: updatedInvoice, creditNote };
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: manager.id,
        action: 'INVOICE_RETURNED',
        resourceType: 'CreditNote',
        resourceId: result.creditNote.id,
        req,
        metadata: {
          invoiceId: result.invoice.id,
          refundAmountPaise: body.refundAmountPaise,
          reason: cleanReason,
        },
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);
