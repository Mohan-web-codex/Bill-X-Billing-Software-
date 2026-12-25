import { z } from 'zod';
import {
  indianPhoneSchema,
  nullableBlankable,
  positivePaiseSchema,
  uuidSchema,
} from './common';

export const khataEntryTypeSchema = z.enum(['DEBIT', 'PAYMENT']);

export const customerCreateSchema = z.object({
  storeId: uuidSchema,
  name: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters')
    .max(120, 'Customer name must be at most 120 characters'),
  phone: indianPhoneSchema,
});

export const customerUpdateSchema = customerCreateSchema.omit({ storeId: true }).partial();

export const khataEntryCreateSchema = z.object({
  storeId: uuidSchema,
  customerId: uuidSchema,
  amountPaise: positivePaiseSchema,
  type: khataEntryTypeSchema,
  invoiceId: nullableBlankable(uuidSchema),
  note: z.string().trim().max(250, 'Note must be at most 250 characters').default(''),
});
