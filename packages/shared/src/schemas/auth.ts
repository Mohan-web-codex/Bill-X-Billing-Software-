import { z } from 'zod';
import { nullableBlankable, optionalBlankable, optionalEmailSchema, uuidSchema } from './common';

export const userRoleSchema = z.enum(['OWNER', 'MANAGER', 'CASHIER']);

export const managerPinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, 'Manager PIN must be 4 to 6 digits');

export const emailPasswordSignupSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(180),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must be at most 100 characters'),
});

export const emailPasswordLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(180),
  password: z.string().min(1, 'Password is required').max(128),
});

export const refreshTokenSchema = z.object({
  refreshToken: optionalBlankable(z.string().trim().min(10).max(2048)),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(180),
  redirectTo: optionalBlankable(z.string().url('Enter a valid redirect URL')),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(6, 'Reset token must be at least 6 characters').max(512),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128),
});

export const bootstrapProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address'),
  role: userRoleSchema.default('OWNER'),
  storeId: nullableBlankable(uuidSchema),
});

export const staffProfileCreateSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(180),
  name: z.string().trim().min(2, 'Staff name must be at least 2 characters').max(100),
  role: z.enum(['MANAGER', 'CASHIER']),
  managerPin: optionalBlankable(managerPinSchema),
});

export const staffProfileUpdateSchema = z.object({
  name: optionalBlankable(z.string().trim().min(2, 'Staff name must be at least 2 characters').max(100)),
  role: z.enum(['MANAGER', 'CASHIER']).optional(),
  managerPin: nullableBlankable(managerPinSchema),
});

export const setManagerPinSchema = z.object({
  pin: managerPinSchema,
});

export const verifyManagerPinSchema = z.object({
  pin: managerPinSchema,
});

export const verifyRecoveryCodeSchema = z.object({
  email: optionalEmailSchema,
  code: z
    .string()
    .trim()
    .min(6, 'Enter your recovery code (e.g. ABCD-EFGH)')
    .max(32),
});
