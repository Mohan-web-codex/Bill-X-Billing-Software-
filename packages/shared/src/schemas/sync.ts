import { z } from 'zod';
import { decimalQtySchema, nonNegativePaiseSchema, uuidSchema } from './common';
import { paymentModeSchema } from './invoice';
import { printerDeviceCreateSchema, receiptTemplateCreateSchema } from './printers';
import { storeSettingsUpdateSchema } from './settings';
import { unitTypeSchema } from './product';

export const syncPullQuerySchema = z.object({
  since: z.string().datetime().optional(),
});

export const offlineInvoicePushItemSchema = z.object({
  storeId: uuidSchema,
  terminalId: uuidSchema,
  idempotencyKey: z.string().trim().min(8).max(128),
  paymentMode: paymentModeSchema,
  customerId: uuidSchema.nullable().optional(),
  cartDiscountPaise: nonNegativePaiseSchema.default(0),
  items: z
    .array(
      z.object({
        productId: uuidSchema,
        quantity: decimalQtySchema,
        lineDiscountPaise: nonNegativePaiseSchema.default(0),
      }),
    )
    .min(1),
  createdAt: z.string().datetime(),
});

export const syncPushSchema = z.object({
  terminalId: uuidSchema,
  invoices: z.array(offlineInvoicePushItemSchema).max(100).default([]),
  heldCarts: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        label: z.string().trim().min(1).max(80),
        items: z.array(z.record(z.unknown())).min(1),
      }),
    )
    .max(50)
    .default([]),
});

export const storeBackupPayloadSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  store: z.object({
    name: z.string().trim().min(2).max(120),
    address: z.string().trim().min(5).max(300),
    phone: z.string().trim().min(10).max(20),
    gstin: z.string().nullable().optional(),
    upiVpa: z.string().trim().min(3).max(120),
    taxMode: z.enum(['INCLUSIVE', 'EXCLUSIVE']),
  }),
  settings: storeSettingsUpdateSchema.optional(),
  categories: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        name: z.string().trim().min(1).max(80),
        lowStockThreshold: z.number().int().min(0).nullable().optional(),
      }),
    )
    .max(250, 'Backup cannot exceed 250 categories'),
  products: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        categoryName: z.string().trim().min(1).max(80),
        sku: z.string().trim().min(1).max(64),
        barcode: z.string().nullable().optional(),
        name: z.string().trim().min(1).max(150),
        unitType: unitTypeSchema,
        allowDecimalQty: z.boolean(),
        boxToUnitFactor: z.number().positive().nullable().optional(),
        costPricePaise: nonNegativePaiseSchema,
        sellingPricePaise: nonNegativePaiseSchema,
        mrpPaise: nonNegativePaiseSchema,
        taxRateBps: z.number().int().min(0).max(10000),
        hsnCode: z.string().trim().min(4).max(8),
        batchNo: z.string().nullable().optional(),
        expiryDate: z.string().nullable().optional(),
        lowStockThresholdOverride: z.number().int().min(0).nullable().optional(),
        isActive: z.boolean().default(true),
        currentStockQty: z.number().min(0).max(1_000_000).optional(),
      }),
    )
    .max(5000, 'Backup cannot exceed 5,000 products'),
  customers: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(10).max(20),
        creditBalancePaise: z.number().int().default(0),
      }),
    )
    .max(5000, 'Backup cannot exceed 5,000 customers')
    .default([]),
  printers: z.array(printerDeviceCreateSchema).max(50).default([]),
  receiptTemplates: z.array(receiptTemplateCreateSchema).max(50).default([]),
});
