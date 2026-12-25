import { z } from 'zod';
import {
  gstinSchema,
  indianPhoneSchema,
  nullableBlankable,
  upiVpaSchema,
  uuidSchema,
} from './common';

export const taxModeSchema = z.enum(['INCLUSIVE', 'EXCLUSIVE']);
export const terminalTypeSchema = z.enum(['WEB', 'MOBILE']);

export const storeOnboardingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Store name must be at least 2 characters')
    .max(120, 'Store name must be at most 120 characters'),
  address: z
    .string()
    .trim()
    .min(3, 'Store address must be at least 3 characters')
    .max(300, 'Store address must be at most 300 characters'),
  phone: indianPhoneSchema,
  gstin: nullableBlankable(gstinSchema),
  upiVpa: upiVpaSchema,
  logoUrl: nullableBlankable(z.string().trim().max(500, 'Logo URL must be at most 500 characters')),
  currency: z.literal('INR').default('INR'),
  taxMode: taxModeSchema.default('INCLUSIVE'),
  defaultTerminalPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{1,3}$/, 'Terminal prefix must be 1 to 3 uppercase letters')
    .default('W'),
});

export const storeUpdateSchema = storeOnboardingSchema.partial();

export const terminalRegisterSchema = z.object({
  storeId: uuidSchema,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][0-9]{1,3}$/, 'Terminal code must match pattern like W1 or M1'),
  type: terminalTypeSchema,
});
