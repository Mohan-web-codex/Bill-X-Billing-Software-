import { z } from 'zod';

export const billPaperWidthSchema = z.enum(['58mm', '80mm']);
export const supportedLanguageSchema = z.enum(['en', 'ta', 'hi']);

export const storeSettingsUpdateSchema = z.object({
  billPaperWidth: billPaperWidthSchema.default('80mm'),
  billHeaderText: z
    .string()
    .trim()
    .max(250, 'Bill header text must be at most 250 characters')
    .default(''),
  billFooterText: z
    .string()
    .trim()
    .max(250, 'Bill footer text must be at most 250 characters')
    .default('Thank you for shopping with us!'),
  showLogo: z.boolean().default(true),
  showGstin: z.boolean().default(true),
  showSku: z.boolean().default(false),
  appLanguage: supportedLanguageSchema.default('en'),
  billLanguage: supportedLanguageSchema.default('en'),
  syncEnabled: z.boolean().default(true),
});
