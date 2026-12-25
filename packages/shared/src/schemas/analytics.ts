import { z } from 'zod';
import { optionalBlankable, paginationQuerySchema, uuidSchema } from './common';
import { invoiceStatusSchema, paymentModeSchema } from './invoice';

export const invoiceFilterQuerySchema = paginationQuerySchema.extend({
  from: optionalBlankable(z.string().trim()),
  to: optionalBlankable(z.string().trim()),
  paymentMode: optionalBlankable(paymentModeSchema),
  status: optionalBlankable(invoiceStatusSchema),
  customerId: optionalBlankable(uuidSchema),
});

export const analyticsOverviewQuerySchema = z.object({
  month: optionalBlankable(
    z
      .string()
      .trim()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format'),
  ),
  from: optionalBlankable(z.string().trim()),
  to: optionalBlankable(z.string().trim()),
  deadStockDays: z.coerce.number().int().min(7).max(365).default(30),
});

export const productFilterQuerySchema = paginationQuerySchema.extend({
  categoryId: optionalBlankable(uuidSchema),
  activeOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .optional(),
  lowStockOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .optional(),
});
