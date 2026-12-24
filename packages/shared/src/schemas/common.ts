import { z } from 'zod';

export const uuidSchema = z.string().uuid();

export const nonNegativePaiseSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const positivePaiseSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** Decimal string or number with up to 3 decimal places (for kg/L/m quantities). */
export const decimalQtySchema = z
  .union([z.number().positive(), z.string().trim().regex(/^\d+(\.\d{1,3})?$/)])
  .transform((val) => (typeof val === 'number' ? val.toFixed(3).replace(/\.?0+$/, '') : val))
  .refine((val) => Number(val) > 0, { message: 'Quantity must be greater than zero' });

export const signedDecimalQtySchema = z
  .union([z.number(), z.string().trim().regex(/^-?\d+(\.\d{1,3})?$/)])
  .transform((val) => (typeof val === 'number' ? val.toFixed(3).replace(/\.?0+$/, '') : val))
  .refine((val) => Number(val) !== 0, { message: 'Quantity delta cannot be zero' });

export const hsnCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{4}(\d{2})?(\d{2})?$/, 'HSN/SAC code must be 4, 6, or 8 digits');

export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
    'Invalid 15-character Indian GSTIN',
  );

export const upiVpaSchema = z
  .string()
  .trim()
  .regex(/^[\w.\-_]{2,}@[a-zA-Z0-9.\-_]{2,}$/, 'Invalid UPI VPA (e.g. store@upi)');

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Invalid Indian mobile number');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().max(120).optional(),
});

export const idParamSchema = z.object({
  id: uuidSchema,
});
