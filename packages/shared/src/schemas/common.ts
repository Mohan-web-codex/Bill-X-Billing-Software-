import { z } from 'zod';

export function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  return value;
}

export function blankToNull(value: unknown): unknown {
  if (value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  return value;
}

export function optionalBlankable<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(emptyToUndefined, schema.optional());
}

export function nullableBlankable<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === 'string' && val.trim() === '') return undefined;
    return typeof val === 'string' ? val.trim() : val;
  }, schema.nullable().optional());
}

export function normalizeIndianPhoneInput(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const compact = raw.trim().replace(/[\s\-()]+/g, '');
  if (/^[6-9]\d{9}$/.test(compact)) {
    return `+91${compact}`;
  }
  if (/^0[6-9]\d{9}$/.test(compact)) {
    return `+91${compact.slice(1)}`;
  }
  if (/^91[6-9]\d{9}$/.test(compact)) {
    return `+${compact}`;
  }
  return compact;
}

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const nonNegativePaiseSchema = z
  .number({ invalid_type_error: 'Amount must be a number' })
  .int('Amount must be an integer in paise')
  .min(0, 'Amount cannot be negative')
  .max(Number.MAX_SAFE_INTEGER);

export const positivePaiseSchema = z
  .number({ invalid_type_error: 'Amount must be a number' })
  .int('Amount must be an integer in paise')
  .min(1, 'Amount must be greater than zero')
  .max(Number.MAX_SAFE_INTEGER);

/** Decimal string or number with up to 3 decimal places (for kg/L/m quantities). */
export const decimalQtySchema = z
  .union([
    z.number().positive('Quantity must be greater than zero'),
    z.string().trim().regex(/^\d+(\.\d{1,3})?$/, 'Enter a valid quantity (up to 3 decimals)'),
  ])
  .transform((val) => (typeof val === 'number' ? val.toFixed(3).replace(/\.?0+$/, '') : val))
  .refine((val) => Number(val) > 0, { message: 'Quantity must be greater than zero' });

export const signedDecimalQtySchema = z
  .union([
    z.number(),
    z.string().trim().regex(/^-?\d+(\.\d{1,3})?$/, 'Enter a valid quantity adjustment'),
  ])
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
    'GSTIN must be 15 characters (e.g. 33AABCU9603R1ZM)',
  );

export const upiVpaSchema = z
  .string()
  .trim()
  .regex(/^[\w.\-_]{2,}@[a-zA-Z0-9.\-_]{2,}$/, 'Enter a valid UPI ID like shop@upi');

export const indianPhoneSchema = z.preprocess(
  normalizeIndianPhoneInput,
  z
    .string()
    .regex(/^\+91[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number starting with 6–9'),
);

export const optionalEmailSchema = optionalBlankable(
  z.string().trim().email('Enter a valid email address').max(180, 'Email is too long'),
);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: optionalBlankable(z.string().trim().max(120)),
});

export const idParamSchema = z.object({
  id: uuidSchema,
});
