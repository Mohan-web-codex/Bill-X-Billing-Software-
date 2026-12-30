import { Router } from 'express';
import {
  AppLanguage,
  BillPaperWidth,
  PrinterConnectionType,
  Prisma,
  ReceiptLanguage,
  StockReason,
  TaxMode,
  UserRole,
  type StoreSettings,
} from '@prisma/client';
import { storeBackupPayloadSchema, storeSettingsUpdateSchema } from '@billix/shared';
import { invalidateStoreCache } from '../lib/cache';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { validateRequest } from '../middleware/validate';
import { sanitizeOptionalText, sanitizeText } from '../utils/sanitize';
import { formatPrinterDevice } from './printers';
import { formatReceiptTemplate } from './templates';

export const settingsRouter = Router();

export function formatStoreSettings(settings: StoreSettings) {
  return {
    storeId: settings.storeId,
    billPaperWidth: settings.billPaperWidth === BillPaperWidth.W58MM ? ('58mm' as const) : ('80mm' as const),
    billHeaderText: settings.billHeaderText,
    billFooterText: settings.billFooterText,
    showLogo: settings.showLogo,
    showGstin: settings.showGstin,
    showSku: settings.showSku,
    appLanguage: settings.appLanguage === 'ta' ? ('ta' as const) : ('en' as const),
    billLanguage: settings.billLanguage === 'ta' ? ('ta' as const) : ('en' as const),
    syncEnabled: settings.syncEnabled,
    updatedAt: settings.updatedAt.toISOString(),
  };
}

settingsRouter.use(requireAuth, requireStore);

settingsRouter.get('/', async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const settings = await prisma.storeSettings.upsert({
      where: { storeId },
      update: {},
      create: { storeId },
    });
    res.status(200).json({ settings: formatStoreSettings(settings) });
  } catch (err) {
    next(err);
  }
});

settingsRouter.patch(
  '/',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: storeSettingsUpdateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as {
        billPaperWidth: '58mm' | '80mm';
        billHeaderText: string;
        billFooterText: string;
        showLogo: boolean;
        showGstin: boolean;
        showSku: boolean;
        appLanguage: AppLanguage;
        billLanguage: AppLanguage;
        syncEnabled: boolean;
      };

      const saved = await prisma.storeSettings.upsert({
        where: { storeId },
        update: {
          billPaperWidth:
            body.billPaperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
          billHeaderText: sanitizeText(body.billHeaderText, 250),
          billFooterText: sanitizeText(body.billFooterText, 250),
          showLogo: body.showLogo,
          showGstin: body.showGstin,
          showSku: body.showSku,
          appLanguage: body.appLanguage,
          billLanguage: body.billLanguage,
          syncEnabled: body.syncEnabled,
        },
        create: {
          storeId,
          billPaperWidth:
            body.billPaperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
          billHeaderText: sanitizeText(body.billHeaderText, 250),
          billFooterText: sanitizeText(body.billFooterText, 250),
          showLogo: body.showLogo,
          showGstin: body.showGstin,
          showSku: body.showSku,
          appLanguage: body.appLanguage,
          billLanguage: body.billLanguage,
          syncEnabled: body.syncEnabled,
        },
      });

      invalidateStoreCache(storeId);
      void recordSecurityAudit({
        storeId,
        actorProfileId: req.auth!.userProfile.id,
        action: 'SETTINGS_UPDATED',
        resourceType: 'StoreSettings',
        resourceId: storeId,
        req,
        metadata: {
          billPaperWidth: body.billPaperWidth,
          appLanguage: body.appLanguage,
          billLanguage: body.billLanguage,
        },
      });
      res.status(200).json({ settings: formatStoreSettings(saved) });
    } catch (err) {
      next(err);
    }
  },
);

settingsRouter.get(
  '/backup/export',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const [store, settings, categories, products, ledgerSums, customers, printers, templates] =
        await Promise.all([
          prisma.store.findUniqueOrThrow({ where: { id: storeId } }),
          prisma.storeSettings.findUnique({ where: { storeId } }),
          prisma.category.findMany({ where: { storeId }, orderBy: { name: 'asc' } }),
          prisma.product.findMany({
            where: { storeId },
            include: { category: { select: { name: true } } },
            orderBy: { name: 'asc' },
          }),
          prisma.stockLedger.groupBy({
            by: ['productId'],
            where: { storeId },
            _sum: { deltaQty: true },
          }),
          prisma.customer.findMany({ where: { storeId }, orderBy: { name: 'asc' } }),
          prisma.printerDevice.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' } }),
          prisma.receiptTemplate.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' } }),
        ]);

      const stockMap = new Map<string, number>();
      for (const row of ledgerSums) {
        stockMap.set(row.productId, Number(row._sum.deltaQty ?? 0));
      }

      const payload = {
        version: 1 as const,
        exportedAt: new Date().toISOString(),
        store: {
          name: store.name,
          address: store.address,
          phone: store.phone,
          gstin: store.gstin,
          upiVpa: store.upiVpa,
          taxMode: store.taxMode,
        },
        settings: settings ? formatStoreSettings(settings) : undefined,
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          lowStockThreshold: c.lowStockThreshold,
        })),
        products: products.map((p) => ({
          id: p.id,
          categoryName: p.category.name,
          sku: p.sku,
          barcode: p.barcode,
          name: p.name,
          unitType: p.unitType,
          allowDecimalQty: p.allowDecimalQty,
          boxToUnitFactor: p.boxToUnitFactor ? Number(p.boxToUnitFactor) : null,
          costPricePaise: p.costPricePaise,
          sellingPricePaise: p.sellingPricePaise,
          mrpPaise: p.mrpPaise,
          taxRateBps: p.taxRateBps,
          hsnCode: p.hsnCode,
          batchNo: p.batchNo,
          expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
          lowStockThresholdOverride: p.lowStockThresholdOverride,
          isActive: p.isActive,
          currentStockQty: stockMap.get(p.id) ?? 0,
        })),
        customers: customers.map((c) => ({
          name: c.name,
          phone: c.phone,
          creditBalancePaise: c.creditBalancePaise,
        })),
        printers: printers.map((p) => {
          const dto = formatPrinterDevice(p);
          return {
            name: dto.name,
            connectionType: dto.connectionType,
            paperWidth: dto.paperWidth,
            address: dto.address ?? undefined,
            port: dto.port,
            autoCut: dto.autoCut,
            openCashDrawer: dto.openCashDrawer,
            isDefault: dto.isDefault,
            isActive: dto.isActive,
          };
        }),
        receiptTemplates: templates.map((tpl) => {
          const dto = formatReceiptTemplate(tpl);
          return {
            name: dto.name,
            language: dto.language,
            paperWidth: dto.paperWidth,
            headerTitle: dto.headerTitle,
            subHeader: dto.subHeader,
            showLogo: dto.showLogo,
            showGstin: dto.showGstin,
            showHsn: dto.showHsn,
            showTaxBreakup: dto.showTaxBreakup,
            showUpiQr: dto.showUpiQr,
            footerText: dto.footerText,
            isDefault: dto.isDefault,
          };
        }),
      };

      void recordSecurityAudit({
        storeId,
        actorProfileId: req.auth!.userProfile.id,
        action: 'BACKUP_EXPORTED',
        resourceType: 'Store',
        resourceId: storeId,
        req,
        metadata: {
          categories: categories.length,
          products: products.length,
          customers: customers.length,
        },
      });
      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  },
);

settingsRouter.post(
  '/backup/import',
  requireRole(UserRole.OWNER),
  validateRequest({ body: storeBackupPayloadSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const payload = req.body as ReturnType<typeof storeBackupPayloadSchema.parse>;

      const summary = await prisma.$transaction(async (tx) => {
        await tx.store.update({
          where: { id: storeId },
          data: {
            name: sanitizeText(payload.store.name, 120),
            address: sanitizeText(payload.store.address, 300),
            phone: sanitizeText(payload.store.phone, 20),
            gstin: sanitizeOptionalText(payload.store.gstin ?? null, 15),
            upiVpa: sanitizeText(payload.store.upiVpa, 120),
            taxMode: payload.store.taxMode as TaxMode,
          },
        });

        if (payload.settings) {
          await tx.storeSettings.upsert({
            where: { storeId },
            update: {
              billPaperWidth:
                payload.settings.billPaperWidth === '58mm'
                  ? BillPaperWidth.W58MM
                  : BillPaperWidth.W80MM,
              billHeaderText: sanitizeText(payload.settings.billHeaderText, 250),
              billFooterText: sanitizeText(payload.settings.billFooterText, 250),
              showLogo: payload.settings.showLogo,
              showGstin: payload.settings.showGstin,
              showSku: payload.settings.showSku,
              appLanguage: payload.settings.appLanguage as AppLanguage,
              billLanguage: payload.settings.billLanguage as AppLanguage,
              syncEnabled: payload.settings.syncEnabled,
            },
            create: {
              storeId,
              billPaperWidth:
                payload.settings.billPaperWidth === '58mm'
                  ? BillPaperWidth.W58MM
                  : BillPaperWidth.W80MM,
              billHeaderText: sanitizeText(payload.settings.billHeaderText, 250),
              billFooterText: sanitizeText(payload.settings.billFooterText, 250),
              showLogo: payload.settings.showLogo,
              showGstin: payload.settings.showGstin,
              showSku: payload.settings.showSku,
              appLanguage: payload.settings.appLanguage as AppLanguage,
              billLanguage: payload.settings.billLanguage as AppLanguage,
              syncEnabled: payload.settings.syncEnabled,
            },
          });
        }

        const categoryMap = new Map<string, string>();
        for (const cat of payload.categories) {
          const cleanCatName = sanitizeText(cat.name, 80);
          const savedCat = await tx.category.upsert({
            where: { storeId_name: { storeId, name: cleanCatName } },
            update: { lowStockThreshold: cat.lowStockThreshold ?? null },
            create: {
              storeId,
              name: cleanCatName,
              lowStockThreshold: cat.lowStockThreshold ?? null,
            },
          });
          categoryMap.set(cleanCatName, savedCat.id);
        }

        let productsUpserted = 0;
        for (const prod of payload.products) {
          const cleanCatName = sanitizeText(prod.categoryName, 80);
          let categoryId = categoryMap.get(cleanCatName);
          if (!categoryId) {
            const cat = await tx.category.upsert({
              where: { storeId_name: { storeId, name: cleanCatName } },
              update: {},
              create: { storeId, name: cleanCatName },
            });
            categoryId = cat.id;
            categoryMap.set(cleanCatName, categoryId);
          }

          const savedProd = await tx.product.upsert({
            where: { storeId_sku: { storeId, sku: sanitizeText(prod.sku, 64) } },
            update: {
              categoryId,
              barcode: sanitizeOptionalText(prod.barcode ?? null, 64),
              name: sanitizeText(prod.name, 150),
              unitType: prod.unitType,
              allowDecimalQty: prod.allowDecimalQty,
              boxToUnitFactor:
                prod.boxToUnitFactor != null ? new Prisma.Decimal(prod.boxToUnitFactor) : null,
              costPricePaise: prod.costPricePaise,
              sellingPricePaise: prod.sellingPricePaise,
              mrpPaise: prod.mrpPaise,
              taxRateBps: prod.taxRateBps,
              hsnCode: sanitizeText(prod.hsnCode, 8),
              batchNo: sanitizeOptionalText(prod.batchNo ?? null, 64),
              expiryDate: prod.expiryDate ? new Date(prod.expiryDate) : null,
              lowStockThresholdOverride: prod.lowStockThresholdOverride ?? null,
              isActive: prod.isActive,
            },
            create: {
              storeId,
              categoryId,
              sku: sanitizeText(prod.sku, 64),
              barcode: sanitizeOptionalText(prod.barcode ?? null, 64),
              name: sanitizeText(prod.name, 150),
              unitType: prod.unitType,
              allowDecimalQty: prod.allowDecimalQty,
              boxToUnitFactor:
                prod.boxToUnitFactor != null ? new Prisma.Decimal(prod.boxToUnitFactor) : null,
              costPricePaise: prod.costPricePaise,
              sellingPricePaise: prod.sellingPricePaise,
              mrpPaise: prod.mrpPaise,
              taxRateBps: prod.taxRateBps,
              hsnCode: sanitizeText(prod.hsnCode, 8),
              batchNo: sanitizeOptionalText(prod.batchNo ?? null, 64),
              expiryDate: prod.expiryDate ? new Date(prod.expiryDate) : null,
              lowStockThresholdOverride: prod.lowStockThresholdOverride ?? null,
              isActive: prod.isActive,
            },
          });
          productsUpserted += 1;

          if (typeof prod.currentStockQty === 'number') {
            const currentAgg = await tx.stockLedger.aggregate({
              where: { storeId, productId: savedProd.id },
              _sum: { deltaQty: true },
            });
            const currentQty = Number(currentAgg._sum.deltaQty ?? 0);
            const diff = Number((prod.currentStockQty - currentQty).toFixed(3));
            if (diff !== 0) {
              await tx.stockLedger.create({
                data: {
                  storeId,
                  productId: savedProd.id,
                  deltaQty: new Prisma.Decimal(diff),
                  reason: StockReason.ADJUSTMENT,
                  note: 'JSON backup restore stock reconciliation',
                  createdBy: actor.id,
                },
              });
            }
          }
        }

        let customersUpserted = 0;
        for (const cust of payload.customers) {
          await tx.customer.upsert({
            where: { storeId_phone: { storeId, phone: sanitizeText(cust.phone, 20) } },
            update: { name: sanitizeText(cust.name, 120) },
            create: {
              storeId,
              name: sanitizeText(cust.name, 120),
              phone: sanitizeText(cust.phone, 20),
              creditBalancePaise: cust.creditBalancePaise,
            },
          });
          customersUpserted += 1;
        }

        let printersRestored = 0;
        for (const p of payload.printers ?? []) {
          const existingPrinter = await tx.printerDevice.findFirst({
            where: { storeId, name: sanitizeText(p.name, 80) },
          });
          if (!existingPrinter) {
            await tx.printerDevice.create({
              data: {
                storeId,
                name: sanitizeText(p.name, 80),
                connectionType: p.connectionType as PrinterConnectionType,
                paperWidth: p.paperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
                address: sanitizeOptionalText(p.address ?? null, 160),
                port: p.port ?? 9100,
                autoCut: p.autoCut ?? true,
                openCashDrawer: p.openCashDrawer ?? false,
                isDefault: p.isDefault ?? false,
                isActive: p.isActive ?? true,
              },
            });
            printersRestored += 1;
          }
        }

        let templatesRestored = 0;
        for (const tpl of payload.receiptTemplates ?? []) {
          const existingTpl = await tx.receiptTemplate.findFirst({
            where: { storeId, name: sanitizeText(tpl.name, 80) },
          });
          if (!existingTpl) {
            await tx.receiptTemplate.create({
              data: {
                storeId,
                name: sanitizeText(tpl.name, 80),
                language: tpl.language as ReceiptLanguage,
                paperWidth: tpl.paperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
                headerTitle: sanitizeText(tpl.headerTitle ?? '', 200),
                subHeader: sanitizeText(tpl.subHeader ?? '', 200),
                showLogo: tpl.showLogo ?? true,
                showGstin: tpl.showGstin ?? true,
                showHsn: tpl.showHsn ?? false,
                showTaxBreakup: tpl.showTaxBreakup ?? true,
                showUpiQr: tpl.showUpiQr ?? true,
                footerText: sanitizeText(tpl.footerText ?? 'Thank you for shopping with us!', 250),
                isDefault: tpl.isDefault ?? false,
              },
            });
            templatesRestored += 1;
          }
        }

        return {
          categories: categoryMap.size,
          products: productsUpserted,
          customers: customersUpserted,
          printers: printersRestored,
          receiptTemplates: templatesRestored,
        };
      });

      invalidateStoreCache(storeId);
      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'BACKUP_IMPORTED',
        resourceType: 'Store',
        resourceId: storeId,
        req,
        metadata: summary,
      });
      res.status(200).json({ ok: true, restored: summary });
    } catch (err) {
      next(err);
    }
  },
);

settingsRouter.get(
  '/audit-logs',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const logs = await prisma.securityAuditLog.findMany({
        where: { storeId },
        include: {
          actorProfile: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      res.status(200).json({
        logs: logs.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);
