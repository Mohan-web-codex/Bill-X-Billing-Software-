import { Router, type Request, type Response, type NextFunction } from 'express';
import { InvoiceStatus, PaymentMode, ShiftStatus } from '@prisma/client';
import {
  closeShiftSchema,
  idParamSchema,
  openShiftSchema,
  pettyCashCreateSchema,
  uuidSchema,
} from '@billix/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';

const currentShiftQuerySchema = z.object({
  terminalId: uuidSchema.optional(),
});

const closeShiftBodySchema = closeShiftSchema.extend({
  shiftId: uuidSchema.optional(),
});

export const shiftsRouter = Router();

shiftsRouter.use(requireAuth, requireStore);

async function buildShiftZReport(shiftId: string, storeId: string) {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, storeId },
    include: {
      terminal: { select: { id: true, code: true } },
      openedBy: { select: { id: true, name: true, role: true } },
      pettyCash: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, amountPaise: true, note: true, createdAt: true },
      },
    },
  });
  if (!shift) return null;
  return computeShiftZReportFromRow(shift, storeId);
}

async function computeShiftZReportFromRow(
  shift: {
    id: string;
    terminalId: string;
    openingCashPaise: number;
    countedCashPaise: number | null;
    openedAt: Date;
    closedAt: Date | null;
    pettyCash: Array<{ id: string; amountPaise: number; note: string; createdAt: Date }>;
    [key: string]: unknown;
  },
  storeId: string,
) {
  const endBound = shift.closedAt ?? new Date();
  const grouped = await prisma.invoice.groupBy({
    by: ['paymentMode'],
    where: {
      storeId,
      terminalId: shift.terminalId,
      createdAt: { gte: shift.openedAt, lte: endBound },
      status: { not: InvoiceStatus.VOIDED },
    },
    _sum: { totalPaise: true },
    _count: { id: true },
  });

  let cashSalesPaise = 0;
  let qrSalesPaise = 0;
  let invoiceCount = 0;
  for (const row of grouped) {
    const sum = row._sum.totalPaise ?? 0;
    const cnt = row._count.id ?? 0;
    invoiceCount += cnt;
    if (row.paymentMode === PaymentMode.CASH) cashSalesPaise += sum;
    else if (row.paymentMode === PaymentMode.QR_ONLINE) qrSalesPaise += sum;
  }

  const pettyCashTotalPaise = shift.pettyCash.reduce((acc, p) => acc + p.amountPaise, 0);
  const expectedCashPaise = Math.max(
    0,
    shift.openingCashPaise + cashSalesPaise - pettyCashTotalPaise,
  );
  const variancePaise =
    shift.countedCashPaise !== null ? shift.countedCashPaise - expectedCashPaise : null;

  return {
    ...shift,
    cashSalesPaise,
    qrSalesPaise,
    totalSalesPaise: cashSalesPaise + qrSalesPaise,
    invoiceCount,
    pettyCashTotalPaise,
    expectedCashPaise,
    variancePaise,
  };
}

shiftsRouter.get(
  '/current',
  validateRequest({ query: currentShiftQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { terminalId } = req.query as { terminalId?: string };

      const [openShift, history] = await Promise.all([
        prisma.shift.findFirst({
          where: {
            storeId,
            status: ShiftStatus.OPEN,
            ...(terminalId ? { terminalId } : {}),
          },
          include: {
            terminal: { select: { id: true, code: true } },
            openedBy: { select: { id: true, name: true, role: true } },
            pettyCash: {
              orderBy: { createdAt: 'desc' },
              select: { id: true, amountPaise: true, note: true, createdAt: true },
            },
          },
          orderBy: { openedAt: 'desc' },
        }),
        prisma.shift.findMany({
          where: {
            storeId,
            status: ShiftStatus.CLOSED,
            ...(terminalId ? { terminalId } : {}),
          },
          select: {
            id: true,
            storeId: true,
            terminalId: true,
            openedById: true,
            openingCashPaise: true,
            expectedCashPaise: true,
            countedCashPaise: true,
            status: true,
            openedAt: true,
            closedAt: true,
            terminal: { select: { id: true, code: true } },
            openedBy: { select: { id: true, name: true } },
            pettyCash: {
              select: { id: true, amountPaise: true, note: true, createdAt: true },
            },
          },
          orderBy: { closedAt: 'desc' },
          take: 15,
        }),
      ]);

      const currentReport = openShift ? await computeShiftZReportFromRow(openShift, storeId) : null;
      res.status(200).json({
        currentShift: currentReport,
        history,
      });
    } catch (err) {
      next(err);
    }
  },
);

shiftsRouter.post(
  '/open',
  validateRequest({ body: openShiftSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as z.infer<typeof openShiftSchema>;

      const terminal = await prisma.terminal.findFirst({
        where: { id: body.terminalId, storeId },
      });
      if (!terminal) {
        throw new AppError(404, 'TERMINAL_NOT_FOUND', 'Terminal not found in this store');
      }

      const existingOpen = await prisma.shift.findFirst({
        where: { storeId, terminalId: terminal.id, status: ShiftStatus.OPEN },
      });
      if (existingOpen) {
        throw new AppError(409, 'SHIFT_ALREADY_OPEN', 'A shift is already open for this terminal');
      }

      const shift = await prisma.shift.create({
        data: {
          storeId,
          terminalId: terminal.id,
          openedById: actor.id,
          openingCashPaise: body.openingCashPaise,
          expectedCashPaise: body.openingCashPaise,
          status: ShiftStatus.OPEN,
        },
      });

      const report = await buildShiftZReport(shift.id, storeId);
      res.status(201).json({ shift: report });
    } catch (err) {
      next(err);
    }
  },
);

shiftsRouter.post(
  '/petty-cash',
  validateRequest({ body: pettyCashCreateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as z.infer<typeof pettyCashCreateSchema>;

      const shift = await prisma.shift.findFirst({
        where: { id: body.shiftId, storeId },
      });
      if (!shift) {
        throw new AppError(404, 'SHIFT_NOT_FOUND', 'Shift not found');
      }
      if (shift.status !== ShiftStatus.OPEN) {
        throw new AppError(409, 'SHIFT_CLOSED', 'Cannot add petty cash to a closed shift');
      }

      const pettyCash = await prisma.$transaction(async (tx) => {
        const entry = await tx.pettyCash.create({
          data: {
            shiftId: shift.id,
            amountPaise: body.amountPaise,
            note: sanitizeText(body.note, 200),
          },
        });
        await tx.shift.update({
          where: { id: shift.id },
          data: {
            expectedCashPaise: Math.max(0, shift.expectedCashPaise - body.amountPaise),
          },
        });
        return entry;
      });

      const report = await buildShiftZReport(shift.id, storeId);
      res.status(201).json({ pettyCash, shift: report });
    } catch (err) {
      next(err);
    }
  },
);

async function handleCloseShift(req: Request, res: Response, next: NextFunction) {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const paramId = typeof req.params?.id === 'string' ? req.params.id : undefined;
    const body = req.body as z.infer<typeof closeShiftBodySchema>;
    const targetShiftId = paramId ?? body.shiftId;

    const shift = targetShiftId
      ? await prisma.shift.findFirst({ where: { id: targetShiftId, storeId } })
      : await prisma.shift.findFirst({
          where: { storeId, status: ShiftStatus.OPEN },
          orderBy: { openedAt: 'desc' },
        });

    if (!shift) {
      throw new AppError(404, 'SHIFT_NOT_FOUND', 'No matching shift found to close');
    }
    if (shift.status === ShiftStatus.CLOSED) {
      throw new AppError(409, 'SHIFT_ALREADY_CLOSED', 'Shift is already closed');
    }

    const reportBeforeClose = await buildShiftZReport(shift.id, storeId);
    const expectedCashPaise = reportBeforeClose?.expectedCashPaise ?? shift.openingCashPaise;

    await prisma.shift.update({
      where: { id: shift.id },
      data: {
        expectedCashPaise,
        countedCashPaise: body.countedCashPaise,
        status: ShiftStatus.CLOSED,
        closedAt: new Date(),
      },
    });

    const zReport = await buildShiftZReport(shift.id, storeId);
    res.status(200).json({ zReport });
  } catch (err) {
    next(err);
  }
}

shiftsRouter.post(
  '/close',
  validateRequest({ body: closeShiftBodySchema }),
  handleCloseShift,
);

shiftsRouter.post(
  '/:id/close',
  validateRequest({ params: idParamSchema, body: closeShiftSchema }),
  handleCloseShift,
);
