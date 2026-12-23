import { z } from 'zod';
import { nonNegativePaiseSchema, positivePaiseSchema, uuidSchema } from './common';

export const shiftStatusSchema = z.enum(['OPEN', 'CLOSED']);

export const openShiftSchema = z.object({
  storeId: uuidSchema,
  terminalId: uuidSchema,
  openingCashPaise: nonNegativePaiseSchema,
});

export const pettyCashCreateSchema = z.object({
  shiftId: uuidSchema,
  amountPaise: positivePaiseSchema,
  note: z.string().trim().min(2).max(200),
});

export const closeShiftSchema = z.object({
  countedCashPaise: nonNegativePaiseSchema,
});
