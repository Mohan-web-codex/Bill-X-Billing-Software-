import { z } from 'zod';
import { hsnCodeSchema, nonNegativePaiseSchema, uuidSchema } from './common';

export const unitTypeSchema = z.enum(['pcs', 'kg', 'L', 'm']);

export const categoryCreateSchema = z.object({
  storeId: uuidSchema,
  name: z.string().trim().min(1).max(80),
  lowStockThreshold: z.number().int().min(0).max(100000).nullable().optional(),
});

export const categoryUpdateSchema = categoryCreateSchema.omit({ storeId: true }).partial();

export const productCreateSchema = z.object({
  storeId: uuidSchema,
  categoryId: uuidSchema,
  sku: z.string().trim().min(1).max(64),
  barcode: z.string().trim().min(1).max(64).nullable().optional(),
  name: z.string().trim().min(1).max(150),
  unitType: unitTypeSchema.default('pcs'),
  allowDecimalQty: z.boolean().default(false),
  boxToUnitFactor: z.number().positive().max(10000).nullable().optional(),
  costPricePaise: nonNegativePaiseSchema,
  sellingPricePaise: nonNegativePaiseSchema,
  mrpPaise: nonNegativePaiseSchema,
  taxRateBps: z.number().int().min(0).max(10000),
  hsnCode: hsnCodeSchema,
  batchNo: z.string().trim().max(64).nullable().optional(),
  expiryDate: z.string().datetime().nullable().optional(),
  lowStockThresholdOverride: z.number().int().min(0).max(100000).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const productUpdateSchema = productCreateSchema.omit({ storeId: true }).partial();
