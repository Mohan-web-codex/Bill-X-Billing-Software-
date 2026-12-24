import { z } from 'zod';
import { uuidSchema } from './common';

export const userRoleSchema = z.enum(['OWNER', 'MANAGER', 'CASHIER']);

export const managerPinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, 'Manager PIN must be 4 to 6 digits');

export const emailPasswordSignupSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  name: z.string().trim().min(2).max(100),
});

export const emailPasswordLoginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(10).max(2048).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(180),
  redirectTo: z.string().url().optional(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(6).max(512),
  newPassword: z.string().min(8).max(128),
});

export const bootstrapProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  role: userRoleSchema.default('OWNER'),
  storeId: uuidSchema.nullable().optional(),
});

export const staffProfileCreateSchema = z.object({
  email: z.string().trim().email().max(180),
  name: z.string().trim().min(2).max(100),
  role: z.enum(['MANAGER', 'CASHIER']),
  managerPin: managerPinSchema.optional(),
});

export const staffProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(['MANAGER', 'CASHIER']).optional(),
  managerPin: managerPinSchema.nullable().optional(),
});

export const setManagerPinSchema = z.object({
  pin: managerPinSchema,
});

export const verifyManagerPinSchema = z.object({
  pin: managerPinSchema,
});

export const verifyRecoveryCodeSchema = z.object({
  email: z.string().trim().email().max(180).optional(),
  code: z.string().trim().min(6).max(32),
});
