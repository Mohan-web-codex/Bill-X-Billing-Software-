import { z } from 'zod';
import {
  emptyToUndefined,
  hsnCodeSchema,
  nonNegativePaiseSchema,
  nullableBlankable,
  uuidSchema,
} from './common';

export const unitTypeSchema = z.enum(['pcs', 'kg', 'L', 'm']);

export const categoryCreateSchema = z.object({
  storeId: uuidSchema,
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(80, 'Category name must be at most 80 characters'),
  lowStockThreshold: z
    .number()
    .int('Low-stock threshold must be a whole number')
    .min(0, 'Low-stock threshold cannot be negative')
    .max(100000)
    .nullable()
    .optional(),
});

export const categoryUpdateSchema = categoryCreateSchema.omit({ storeId: true }).partial();

export const productCreateSchema = z.object({
  storeId: uuidSchema,
  categoryId: uuidSchema,
  sku: z
    .string()
    .trim()
    .min(1, 'SKU is required')
    .max(64, 'SKU must be at most 64 characters'),
  barcode: nullableBlankable(
    z.string().trim().min(1).max(64, 'Barcode must be at most 64 characters'),
  ),
  name: z
    .string()
    .trim()
    .min(1, 'Product name is required')
    .max(150, 'Product name must be at most 150 characters'),
  unitType: unitTypeSchema.default('pcs'),
  allowDecimalQty: z.boolean().default(false),
  boxToUnitFactor: z
    .number()
    .positive('Box-to-unit factor must be greater than zero')
    .max(10000)
    .nullable()
    .optional(),
  costPricePaise: nonNegativePaiseSchema,
  sellingPricePaise: nonNegativePaiseSchema,
  mrpPaise: nonNegativePaiseSchema,
  taxRateBps: z.number().int().min(0, 'Tax rate cannot be negative').max(10000),
  hsnCode: z.preprocess(emptyToUndefined, hsnCodeSchema.optional().default('1006')),
  batchNo: nullableBlankable(z.string().trim().max(64, 'Batch number is too long')),
  expiryDate: nullableBlankable(
    z.string().datetime('Expiry date must be a valid ISO date-time'),
  ),
  lowStockThresholdOverride: z
    .number()
    .int('Threshold must be a whole number')
    .min(0, 'Threshold cannot be negative')
    .max(100000)
    .nullable()
    .optional(),
  isActive: z.boolean().default(true),
});

export const productUpdateSchema = productCreateSchema
  .omit({ storeId: true })
  .extend({
    hsnCode: z.preprocess(emptyToUndefined, hsnCodeSchema.optional()),
  })
  .partial();
