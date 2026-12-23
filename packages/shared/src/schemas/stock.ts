import { z } from 'zod';
import { signedDecimalQtySchema, uuidSchema } from './common';

export const stockReasonSchema = z.enum([
  'OPENING',
  'PURCHASE',
  'SALE',
  'RETURN',
  'VOID_REVERSAL',
  'ADJUSTMENT',
]);

export const stockLedgerEntrySchema = z.object({
  storeId: uuidSchema,
  productId: uuidSchema,
  terminalId: uuidSchema.nullable().optional(),
  deltaQty: signedDecimalQtySchema,
  reason: stockReasonSchema,
  refInvoiceId: uuidSchema.nullable().optional(),
  note: z.string().trim().max(250).default(''),
});
