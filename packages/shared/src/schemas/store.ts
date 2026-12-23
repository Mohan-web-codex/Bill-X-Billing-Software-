import { z } from 'zod';
import { gstinSchema, indianPhoneSchema, upiVpaSchema, uuidSchema } from './common';

export const taxModeSchema = z.enum(['INCLUSIVE', 'EXCLUSIVE']);
export const terminalTypeSchema = z.enum(['WEB', 'MOBILE']);

export const storeOnboardingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(300),
  phone: indianPhoneSchema,
  gstin: gstinSchema.nullable().optional(),
  upiVpa: upiVpaSchema,
  logoUrl: z.string().trim().max(500).nullable().optional(),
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
