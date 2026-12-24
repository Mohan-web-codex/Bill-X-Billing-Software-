import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from './common';
import { invoiceStatusSchema, paymentModeSchema } from './invoice';

export const invoiceFilterQuerySchema = paginationQuerySchema.extend({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  paymentMode: paymentModeSchema.optional(),
  status: invoiceStatusSchema.optional(),
  customerId: uuidSchema.optional(),
});

export const analyticsOverviewQuerySchema = z.object({
  month: z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be in YYYY-MM format')
    .optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  deadStockDays: z.coerce.number().int().min(7).max(365).default(30),
});

export const productFilterQuerySchema = paginationQuerySchema.extend({
  categoryId: uuidSchema.optional(),
  activeOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .optional(),
  lowStockOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .optional(),
});
