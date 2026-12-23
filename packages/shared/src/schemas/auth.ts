import { z } from 'zod';
import { uuidSchema } from './common';

export const userRoleSchema = z.enum(['OWNER', 'MANAGER', 'CASHIER']);

export const managerPinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, 'Manager PIN must be 4 to 6 digits');

export const bootstrapProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  role: userRoleSchema.default('OWNER'),
  storeId: uuidSchema.nullable().optional(),
});

export const staffProfileCreateSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(2).max(100),
  role: z.enum(['MANAGER', 'CASHIER']),
  storeId: uuidSchema,
  managerPin: managerPinSchema.optional(),
});

export const setManagerPinSchema = z.object({
  pin: managerPinSchema,
});

export const verifyManagerPinSchema = z.object({
  pin: managerPinSchema,
  storeId: uuidSchema,
});

export const verifyRecoveryCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(8)
    .max(32),
});
