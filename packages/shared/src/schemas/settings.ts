import { z } from 'zod';

export const billPaperWidthSchema = z.enum(['58mm', '80mm']);
export const supportedLanguageSchema = z.enum(['en', 'ta', 'hi']);

export const storeSettingsUpdateSchema = z.object({
  billPaperWidth: billPaperWidthSchema.default('80mm'),
  billHeaderText: z.string().trim().max(250).default(''),
  billFooterText: z.string().trim().max(250).default('Thank you for shopping with us!'),
  showLogo: z.boolean().default(true),
  showGstin: z.boolean().default(true),
  showSku: z.boolean().default(false),
  appLanguage: supportedLanguageSchema.default('en'),
  billLanguage: supportedLanguageSchema.default('en'),
  syncEnabled: z.boolean().default(true),
});
