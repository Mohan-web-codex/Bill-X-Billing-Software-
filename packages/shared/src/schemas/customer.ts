import { z } from 'zod';
import { indianPhoneSchema, positivePaiseSchema, uuidSchema } from './common';

export const khataEntryTypeSchema = z.enum(['DEBIT', 'PAYMENT']);

export const customerCreateSchema = z.object({
  storeId: uuidSchema,
  name: z.string().trim().min(2).max(120),
  phone: indianPhoneSchema,
});

export const customerUpdateSchema = customerCreateSchema.omit({ storeId: true }).partial();

export const khataEntryCreateSchema = z.object({
  storeId: uuidSchema,
  customerId: uuidSchema,
  amountPaise: positivePaiseSchema,
  type: khataEntryTypeSchema,
  invoiceId: uuidSchema.nullable().optional(),
  note: z.string().trim().max(250).default(''),
});
