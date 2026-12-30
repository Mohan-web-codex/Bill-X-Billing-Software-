import { z } from 'zod';
import { emptyToUndefined, uuidSchema } from './common';
import { billPaperWidthSchema } from './settings';

export const printerConnectionTypeSchema = z.enum([
  'USB',
  'WIRED_LAN',
  'BLUETOOTH',
  'WIFI',
  'SYSTEM_PRINT',
]);

export const receiptLanguageSchema = z.enum(['en', 'ta']);

const printerAddressSchema = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(2, 'Printer address is too short').max(160, 'Printer address too long').optional(),
);

export const printerDeviceCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Enter a printer name (e.g. Counter Epson 80mm)')
      .max(80, 'Printer name must be at most 80 characters'),
    connectionType: printerConnectionTypeSchema,
    paperWidth: billPaperWidthSchema.default('80mm'),
    address: printerAddressSchema,
    port: z.coerce.number().int().min(1).max(65535).default(9100),
    autoCut: z.boolean().default(true),
    openCashDrawer: z.boolean().default(false),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (
      (val.connectionType === 'WIRED_LAN' || val.connectionType === 'WIFI') &&
      (!val.address || !/^[a-zA-Z0-9.:-]+$/.test(val.address))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['address'],
        message: 'Enter the printer IP address or hostname (e.g. 192.168.1.50)',
      });
    }
  });

export const printerDeviceUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    connectionType: printerConnectionTypeSchema.optional(),
    paperWidth: billPaperWidthSchema.optional(),
    address: printerAddressSchema.nullable(),
    port: z.coerce.number().int().min(1).max(65535).optional(),
    autoCut: z.boolean().optional(),
    openCashDrawer: z.boolean().optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (
      (val.connectionType === 'WIRED_LAN' || val.connectionType === 'WIFI') &&
      val.address !== undefined &&
      (!val.address || !/^[a-zA-Z0-9.:-]+$/.test(val.address))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['address'],
        message: 'Enter a valid IP address or hostname (e.g. 192.168.1.50)',
      });
    }
  });

export const receiptTemplateCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Template name is required (e.g. Main Counter 80mm)')
    .max(80, 'Template name must be at most 80 characters'),
  language: receiptLanguageSchema.default('en'),
  paperWidth: billPaperWidthSchema.default('80mm'),
  headerTitle: z.string().trim().max(200).default(''),
  subHeader: z.string().trim().max(200).default(''),
  showLogo: z.boolean().default(true),
  showGstin: z.boolean().default(true),
  showHsn: z.boolean().default(false),
  showTaxBreakup: z.boolean().default(true),
  showUpiQr: z.boolean().default(true),
  footerText: z
    .string()
    .trim()
    .max(250, 'Footer text must be at most 250 characters')
    .default('Thank you for shopping with us!'),
  isDefault: z.boolean().default(false),
});

export const receiptTemplateUpdateSchema = receiptTemplateCreateSchema.partial();

export const printerDispatchSchema = z.object({
  templateId: uuidSchema.optional(),
  language: receiptLanguageSchema.optional(),
  escPosBase64: z.string().min(4).max(200_000).optional(),
  invoice: z
    .object({
      invoiceNumber: z.string().trim().min(1).max(64),
      createdAt: z.string(),
      paymentMode: z.enum(['CASH', 'QR_ONLINE']),
      subtotalPaise: z.number().int().min(0),
      taxPaise: z.number().int().min(0),
      discountPaise: z.number().int().min(0),
      totalPaise: z.number().int().min(0),
      customerName: z.string().nullable().optional(),
      items: z
        .array(
          z.object({
            itemNameSnapshot: z.string(),
            skuSnapshot: z.string().optional(),
            hsnCode: z.string().optional(),
            quantity: z.union([z.number(), z.string()]),
            unitPricePaiseSnapshot: z.number().int().min(0),
            taxRateBpsSnapshot: z.number().int().min(0).optional(),
            lineTotalPaise: z.number().int().min(0),
          }),
        )
        .min(1),
    })
    .optional(),
});
