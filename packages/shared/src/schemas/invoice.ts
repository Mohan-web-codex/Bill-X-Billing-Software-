import { z } from 'zod';
import {
  decimalQtySchema,
  nonNegativePaiseSchema,
  nullableBlankable,
  positivePaiseSchema,
  uuidSchema,
} from './common';

/** Strictly CASH or QR_ONLINE — no split payments, no change calculator. */
export const paymentModeSchema = z.enum(['CASH', 'QR_ONLINE']);

export const invoiceStatusSchema = z.enum(['COMPLETED', 'VOIDED', 'PARTIAL_RETURN']);

export const invoiceItemInputSchema = z.object({
  productId: uuidSchema,
  quantity: decimalQtySchema,
  lineDiscountPaise: nonNegativePaiseSchema.default(0),
});

export const createInvoiceSchema = z.object({
  storeId: uuidSchema,
  terminalId: uuidSchema,
  idempotencyKey: z.string().trim().min(8, 'Idempotency key is required').max(128),
  paymentMode: paymentModeSchema,
  customerId: nullableBlankable(uuidSchema),
  cartDiscountPaise: nonNegativePaiseSchema.default(0),
  items: z.array(invoiceItemInputSchema).min(1, 'Invoice must have at least one item'),
  createdAt: z.string().datetime().optional(),
});

export const voidInvoiceSchema = z.object({
  reason: z.string().trim().min(3, 'Void reason must be at least 3 characters').max(250),
  managerPin: z.string().trim().regex(/^\d{4,6}$/, 'Manager PIN must be 4 to 6 digits'),
});

export const creditNoteCreateSchema = z.object({
  storeId: uuidSchema,
  originalInvoiceId: uuidSchema,
  reason: z.string().trim().min(3, 'Return reason must be at least 3 characters').max(250),
  refundAmountPaise: positivePaiseSchema,
  managerPin: z.string().trim().regex(/^\d{4,6}$/, 'Manager PIN must be 4 to 6 digits'),
  items: z
    .array(
      z.object({
        productId: uuidSchema,
        quantity: decimalQtySchema,
      }),
    )
    .optional(),
});

export const heldCartItemSchema = z.object({
  productId: uuidSchema,
  sku: z.string().trim().min(1),
  name: z.string().trim().min(1),
  unitPricePaise: nonNegativePaiseSchema,
  taxRateBps: z.number().int().min(0).max(10000),
  quantity: decimalQtySchema,
  lineDiscountPaise: nonNegativePaiseSchema.default(0),
});

export const heldCartUpsertSchema = z.object({
  storeId: uuidSchema,
  terminalId: uuidSchema,
  label: z.string().trim().min(1, 'Hold label is required').max(80),
  items: z.array(heldCartItemSchema).min(1, 'Cannot hold an empty cart'),
});
